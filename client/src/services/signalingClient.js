import { debugLogger } from '../utils/debugLogger.js';

/**
 * SignalingClient manages the WebSocket connection and protocol message handling
 * with the QuickDrop signaling server.
 */
export class SignalingClient {
  constructor() {
    /** @type {WebSocket | null} */
    this.ws = null;
    /** @type {Map<string, Set<Function>>} */
    this.listeners = new Map();
    this.isConnected = false;
    this.serverUrl = null;
    this.reconnectAttempts = 0;
    this.maxReconnectAttempts = 3;
    this.reconnectTimer = null;
    this.explicitClose = false;
    this.isEnding = false;
    this.connectPromise = null;
    this.activeSession = null;

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
          this.checkAndResumeConnection();
        }
      });
      window.addEventListener('online', () => {
        this.checkAndResumeConnection();
      });
    }
  }

  /**
   * Set active room session to enable seamless rejoin on reconnect.
   * @param {{ roomId: string, peerId: string, peerSecret: string, deviceName?: string }} session
   */
  setActiveSession(session) {
    this.activeSession = session;
  }

  /**
   * Clear stored room session on room close, leave or expiry.
   */
  clearActiveSession() {
    this.activeSession = null;
  }

  /**
   * Check connection status and resume immediately upon wake/online.
   */
  checkAndResumeConnection() {
    if (this.explicitClose) return;

    if (!this.isConnected || !this.ws || this.ws.readyState !== 1 /* OPEN */) {
      if (this.serverUrl) {
        if (this.reconnectTimer) {
          clearTimeout(this.reconnectTimer);
          this.reconnectTimer = null;
        }
        this.connect(this.serverUrl).catch(() => {});
      }
    } else {
      this.sendKeepalive();
    }
  }

  /**
   * Send application-level room keepalive to prevent proxy idle drops
   * and extend connected room TTL.
   */
  sendKeepalive() {
    if (this.isConnected && this.ws && this.ws.readyState === 1 /* OPEN */) {
      try {
        this.ws.send(JSON.stringify({
          type: 'room:keepalive',
          version: 1
        }));
      } catch {
        // ignore
      }
    }
  }

  /**
   * Send request to extend active room session by +15m.
   */
  extendRoom() {
    if (this.isConnected && this.ws && this.ws.readyState === 1 /* OPEN */) {
      try {
        this.ws.send(JSON.stringify({
          type: 'room:extend',
          version: 1
        }));
      } catch {
        // ignore
      }
    }
  }

  /**
   * Send request to renew invitation token and reset guest slot.
   */
  renewInvite() {
    if (this.isConnected && this.ws && this.ws.readyState === 1 /* OPEN */) {
      try {
        this.ws.send(JSON.stringify({
          type: 'room:renew-invite',
          version: 1
        }));
      } catch {
        // ignore
      }
    }
  }

  /**
   * Subscribe to signaling events.
   * @param {string} event
   * @param {Function} handler
   */
  on(event, handler) {
    if (!this.listeners.has(event)) {
      this.listeners.set(event, new Set());
    }
    this.listeners.get(event).add(handler);
  }

  /**
   * Unsubscribe from signaling events.
   * @param {string} event
   * @param {Function} handler
   */
  off(event, handler) {
    const handlers = this.listeners.get(event);
    if (handlers) {
      handlers.delete(handler);
    }
  }

  /**
   * Internal event emitter.
   * @param {string} event
   * @param {any} [data]
   */
  emit(event, data) {
    const handlers = this.listeners.get(event);
    if (handlers) {
      for (const handler of handlers) {
        try {
          handler(data);
        } catch (err) {
          console.error(`Error in event handler for ${event}:`, err);
        }
      }
    }
  }

  /**
   * Establish WebSocket connection.
   * Resolves only when the connection is fully open.
   * @param {string} url
   * @returns {Promise<void>}
   */
  connect(url) {
    this.serverUrl = url;
    this.explicitClose = false;

    // 1. If already OPEN, resolve immediately
    if (this.isConnected && this.ws && this.ws.readyState === 1 /* OPEN */) {
      return Promise.resolve();
    }

    // 2. If a connection is already in progress, return the existing Promise (no chained listeners)
    if (this.connectPromise) {
      return this.connectPromise;
    }

    this.connectPromise = new Promise((resolve, reject) => {
      const WsClass = typeof WebSocket !== 'undefined' ? WebSocket : globalThis.WebSocket;
      if (!WsClass) {
        this.connectPromise = null;
        return reject(new Error('WebSocket is not supported in this environment'));
      }

      let settled = false;
      let connectionTimer = null;

      const finish = (err = null) => {
        if (settled) return;
        settled = true;
        if (connectionTimer) {
          clearTimeout(connectionTimer);
          connectionTimer = null;
        }
        this.connectPromise = null;
        if (err) {
          reject(err);
        } else {
          resolve();
        }
      };

      try {
        this.ws = new WsClass(url);
      } catch (err) {
        return finish(err);
      }

      connectionTimer = setTimeout(() => {
        try {
          this.ws?.close();
        } catch {
          // ignore
        }
        finish(new Error('Signaling server connection timed out'));
      }, 10000);

      this.ws.onopen = () => {
        this.isConnected = true;
        this.reconnectAttempts = 0;
        try {
          this.ws.binaryType = 'arraybuffer';
        } catch {
          // ignore
        }
        if (this.reconnectTimer) {
          clearTimeout(this.reconnectTimer);
          this.reconnectTimer = null;
        }
        debugLogger.logStateChange('WS', 'OPEN', null, null, this);
        this.emit('connected');

        if (this.activeSession && this.activeSession.roomId && this.activeSession.peerSecret) {
          try {
            this.rejoinRoom(
              this.activeSession.roomId,
              this.activeSession.peerId,
              this.activeSession.peerSecret,
              this.activeSession.deviceName
            );
          } catch (err) {
            console.warn('Failed to send rejoin on socket open:', err);
          }
        }

        finish();
      };

      this.ws.onclose = (event) => {
        this.isConnected = false;
        if (!settled) {
          finish(new Error(`WebSocket closed before connecting (code: ${event.code})`));
          return;
        }

        debugLogger.logStateChange('WS', 'CLOSED', { code: event.code, reason: event.reason || 'none' }, null, this);
        if (!this.isEnding && !this.explicitClose) {
          const isIdleTimeout = event.code === 1008;
          if (isIdleTimeout) {
            this.emit('idleTimeout', { code: event.code, reason: event.reason });
          }
          this.emit('disconnected', { code: event.code, reason: event.reason, isIdleTimeout });
          // If closed due to idle timeout (code 1008), do not immediately start a reconnection loop.
          // Reconnect lazily on demand when the user initiates room creation or join.
          if (!isIdleTimeout && this.reconnectAttempts < this.maxReconnectAttempts) {
            this.scheduleReconnect();
          }
        }
      };

      this.ws.onerror = (err) => {
        debugLogger.logStateChange('WS', 'ERROR', err?.message || 'WebSocket error', null, this);
        this.emit('error', err);
        if (!settled) {
          finish(new Error(err?.message || 'WebSocket connection error'));
        }
      };

      this.ws.onmessage = (event) => {
        this.handleMessage(event.data);
      };
    });

    return this.connectPromise;
  }

  /**
   * Schedule a safe reconnect attempt with exponential backoff (1s, 2s, 4s).
   */
  scheduleReconnect() {
    if (this.reconnectTimer || this.explicitClose || !this.serverUrl) return;

    this.reconnectAttempts++;
    const delay = Math.min(10000, Math.pow(2, this.reconnectAttempts - 1) * 1000);

    debugLogger.logStateChange('WS', 'RECONNECTING', { attempt: this.reconnectAttempts, max: this.maxReconnectAttempts, delay }, null, this);
    this.emit('reconnecting', { attempt: this.reconnectAttempts, max: this.maxReconnectAttempts, delay });

    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (!this.explicitClose && this.serverUrl) {
        this.connect(this.serverUrl).catch(() => {});
      }
    }, delay);
  }

  /**
   * Parse and dispatch incoming message from server.
   * @param {string} rawData
   */
  handleMessage(rawData) {
    if (rawData instanceof ArrayBuffer) {
      debugLogger.logIncoming('file:chunk', 'websocket', null, this, { size: rawData.byteLength });
      this.emit('fileChunk', rawData);
      return;
    }
    if (typeof Blob !== 'undefined' && rawData instanceof Blob) {
      rawData.arrayBuffer().then((buf) => {
        debugLogger.logIncoming('file:chunk', 'websocket', null, this, { size: buf.byteLength });
        this.emit('fileChunk', buf);
      }).catch(() => {});
      return;
    }

    let message;
    try {
      message = JSON.parse(rawData);
    } catch {
      console.warn('Received malformed JSON message from signaling server');
      return;
    }

    if (!message || typeof message.type !== 'string') return;
    debugLogger.logIncoming(message.type, 'websocket', null, this, message);

    switch (message.type) {
      case 'file:start':
      case 'file:ready':
      case 'file:complete':
      case 'file:cancel':
      case 'file:ack':
        this.emit('controlMessage', message);
        this.emit(message.type, message);
        break;
      case 'room:created':
      case 'room':
        if (message.joinToken) {
          this.emit('roomCreated', message);
        } else if (message.peerId) {
          this.emit('roomJoined', message);
        }
        break;

      case 'room:join-pending':
        this.emit('roomJoinPending', message);
        break;

      case 'peer:join-request':
        this.emit('peerJoinRequest', message);
        break;

      case 'peer:join-canceled':
        this.emit('peerJoinCanceled', message);
        break;

      case 'peer:join-timed-out':
        this.emit('peerJoinTimedOut', message);
        break;

      case 'room:joined':
        this.emit('roomJoined', message);
        break;

      case 'room:rejoined':
        this.emit('roomRejoined', message);
        break;

      case 'peer:joined':
      case 'peer':
        this.emit('peerJoined', message);
        break;

      case 'peer:disconnected':
        this.emit('peerDisconnected', message);
        break;

      case 'peer:reconnected':
        this.emit('peerReconnected', message);
        break;

      case 'peer:left':
        this.emit('peerLeft', message);
        break;

      case 'text':
        this.emit('textMessage', message);
        break;

      case 'text:ack':
        this.emit('textAck', message);
        break;

      case 'rtc:offer':
        this.emit('rtc:offer', message);
        break;

      case 'rtc:answer':
        this.emit('rtc:answer', message);
        break;

      case 'rtc:ice-candidate':
        this.emit('rtc:ice-candidate', message);
        break;

      case 'room:closed':
        this.emit('roomClosed', message);
        break;

      case 'room:keepalive-ack':
        this.emit('keepaliveAck', message);
        break;

      case 'room:expiry-warning':
        this.emit('expiryWarning', message);
        break;

      case 'room:extended':
        this.emit('roomExtended', message);
        break;

      case 'room:invite-renewed':
        this.emit('inviteRenewed', message);
        break;

      case 'room:expired':
        this.emit('roomExpired', message);
        break;

      case 'room:error':
        if (['INVALID_ROOM', 'INVALID_TOKEN', 'INVALID_REJOIN', 'ROOM_EXPIRED', 'ROOM_FULL', 'TOKEN_USED', 'SESSION_MOVED_ON'].includes(message.code)) {
          this.clearActiveSession();
        }
        this.emit('roomError', message);
        break;

      case 'pong':
        this.emit('pong');
        break;

      default:
        console.warn('Unhandled message type:', message.type);
    }
  }

  /**
   * Send JSON message over WebSocket.
   * @param {object} payload
   */
  send(payload) {
    if (!this.ws || this.ws.readyState !== 1 /* OPEN */) {
      throw new Error('WebSocket is not connected');
    }
    debugLogger.logOutgoing(payload?.type || 'unknown', 'websocket', null, this, payload);
    this.ws.send(JSON.stringify(payload));
  }

  /**
   * Send room creation request.
   * @param {string} deviceName
   * @param {boolean} [requirePin=false]
   * @param {string} [pin=null]
   */
  createRoom(deviceName, requirePin = false, pin = null) {
    const payload = {
      type: 'room:create',
      version: 1,
      deviceName
    };
    if (requirePin) {
      payload.requirePin = true;
      if (pin) payload.pin = pin;
    }
    this.send(payload);
  }

  /**
   * Send room join request.
   * @param {string} roomId
   * @param {string} joinToken
   * @param {string} deviceName
   * @param {string} [pin=null]
   */
  joinRoom(roomId, joinToken, deviceName, pin = null) {
    const payload = {
      type: 'room:join',
      version: 1,
      roomId,
      joinToken,
      deviceName
    };
    if (pin) {
      payload.pin = pin;
    }
    this.send(payload);
  }

  /**
   * Send host approval for pending join request.
   * @param {string} requestId
   * @param {boolean} [autoApprove=false]
   */
  approveJoin(requestId, autoApprove = false) {
    this.send({
      type: 'peer:join-approve',
      version: 1,
      requestId,
      autoApprove: Boolean(autoApprove)
    });
  }

  /**
   * Send host denial for pending join request.
   * @param {string} requestId
   */
  denyJoin(requestId) {
    this.send({
      type: 'peer:join-deny',
      version: 1,
      requestId
    });
  }

  /**
   * Cancel pending join request (joiner action).
   * @param {string} roomId
   * @param {string} requestId
   */
  cancelJoin(roomId, requestId) {
    this.send({
      type: 'room:cancel-join',
      version: 1,
      roomId,
      requestId
    });
  }

  /**
   * Send room rejoin request with persistent peer secret.
   * Never logs peer secret.
   * @param {string} roomId
   * @param {string} peerId
   * @param {string} peerSecret
   * @param {string} [deviceName]
   */
  rejoinRoom(roomId, peerId, peerSecret, deviceName) {
    this.send({
      type: 'room:rejoin',
      version: 1,
      roomId,
      peerId,
      peerSecret,
      deviceName
    });
  }

  /**
   * Send text message to the other peer in the room.
   * @param {string} text
   * @param {string} clientMessageId
   */
  sendTextMessage(text, clientMessageId) {
    this.send({
      type: 'text',
      version: 1,
      clientMessageId,
      text
    });
  }

  /**
   * Explicitly close the room (owner action).
   */
  closeRoom() {
    this.send({
      type: 'room:close',
      version: 1
    });
  }

  /**
   * Explicitly leave the room (guest action).
   */
  leaveRoom() {
    this.send({
      type: 'room:leave',
      version: 1
    });
  }

  /**
   * End session idempotently: cancels timers, clears session, sends room:close or room:leave if open,
   * detaches all socket listeners, and closes socket without triggering reconnect or cascading events.
   * Guarded by isEnding flag to ensure idempotency and non-reentrancy.
   * @param {string} [reason='user_ended']
   * @returns {Promise<void>}
   */
  async endSession(reason = 'user_ended') {
    if (this.isEnding) return;
    this.isEnding = true;
    this.explicitClose = true;

    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.reconnectAttempts = 0;
    this.clearActiveSession();

    if (this.ws) {
      const socket = this.ws;
      this.ws = null;
      try {
        if (socket.readyState === 1 /* OPEN */) {
          try {
            const type = this.activeSession?.isOwner ? 'room:close' : 'room:leave';
            socket.send(JSON.stringify({ type, version: 1, reason }));
          } catch {
            // ignore send failure during teardown
          }
        }
        socket.onopen = null;
        socket.onclose = null;
        socket.onerror = null;
        socket.onmessage = null;
        socket.close();
      } catch {
        // ignore
      }
    }

    this.connectPromise = null;
    this.isConnected = false;
    this.isEnding = false;
  }

  /**
   * Start a fresh session: strictly sequential teardown of any previous session first,
   * opens a fresh WebSocket, waits for onopen, and sends room:create once.
   * @param {string} [deviceName]
   * @param {string} [url]
   * @param {boolean} [requirePin=false]
   * @param {string} [pin=null]
   * @returns {Promise<void>}
   */
  async startFreshSession(deviceName, url = null, requirePin = false, pin = null) {
    // 1. Strictly teardown any active session first and wait for completion
    await this.endSession('start_fresh_session');

    this.explicitClose = false;
    const targetUrl = url || this.serverUrl;
    if (!targetUrl) {
      throw new Error('Signaling server URL is not configured');
    }

    // 2. Connect fresh socket and WAIT for onopen
    await this.connect(targetUrl);

    // 3. Send room:create once on the fresh open socket
    this.createRoom(deviceName, requirePin, pin);
  }

  /**
   * Cleanly disconnect the WebSocket and clear reconnect state.
   * Does NOT wipe event subscribers so UI hooks remain registered.
   */
  disconnect() {
    this.endSession('disconnect');
  }
}
