import { useState, useEffect, useRef, useCallback } from 'react';
import { SignalingClient } from '../services/signalingClient.js';
import {
  getWebSocketUrl,
  getDeviceDefaultName,
  saveRoomSession,
  getRoomSession,
  clearRoomSession
} from '../utils/roomUtils.js';
import { generateRoomKey } from '../utils/relayCrypto.js';

export function useSignaling() {
  const [connectionStatus, setConnectionStatus] = useState('disconnected'); // disconnected, connecting, connected
  const [roomStatus, setRoomStatus] = useState('idle'); // idle, waiting, connecting, pending_approval, waiting_pin, connected, denied, closed, expired, error
  const [isPeerReconnecting, setIsPeerReconnecting] = useState(false);
  const [peerGraceDeadline, setPeerGraceDeadline] = useState(null);
  const [roomId, setRoomId] = useState(null);
  const [joinToken, setJoinToken] = useState(null);
  const [peerId, setPeerId] = useState(null);
  const [isOwner, setIsOwner] = useState(false);
  const [myDeviceName, setMyDeviceName] = useState(() => getDeviceDefaultName());
  const [peerDeviceName, setPeerDeviceName] = useState(null);
  const [expiresAt, setExpiresAt] = useState(null);
  const [messages, setMessages] = useState([]);
  const [errorMessage, setErrorMessage] = useState(null);
  const [errorCode, setErrorCode] = useState(null);
  const [iceServers, setIceServers] = useState(null);
  const [roomKey, setRoomKey] = useState(null);

  // Host approval state
  const [pendingJoinRequest, setPendingJoinRequest] = useState(null); // { requestId, deviceName, userAgent }

  // Joiner approval & PIN state
  const [isJoinPending, setIsJoinPending] = useState(false);
  const [pendingRequestId, setPendingRequestId] = useState(null);
  const [requirePin, setRequirePin] = useState(false);
  const [roomPin, setRoomPin] = useState(null);
  const [pinRequired, setPinRequired] = useState(false);
  const [pinError, setPinError] = useState(null);
  const [pinAttemptsRemaining, setPinAttemptsRemaining] = useState(null);
  const [joinDenied, setJoinDenied] = useState(false);
  const [expiryWarning, setExpiryWarning] = useState(null); // { expiresInMs: number, expiresAt: number } | null

  const clientRef = useRef(null);
  const roomKeyRef = useRef(null);
  const isEndingRef = useRef(false);

  // Initialize client singleton
  if (!clientRef.current) {
    clientRef.current = new SignalingClient();
  }

  const client = clientRef.current;

  // Set up event listeners
  useEffect(() => {
    const handleConnected = () => {
      setConnectionStatus('connected');
    };

    const handleDisconnected = () => {
      setConnectionStatus('disconnected');
    };

    const handleReconnecting = () => {
      setConnectionStatus('connecting');
    };

    const handleRoomCreated = (msg) => {
      setRoomStatus('waiting');
      setRoomId(msg.roomId);
      setJoinToken(msg.joinToken);
      setPeerId(msg.peerId);
      setIsOwner(true);
      setExpiresAt(msg.expiresAt);
      setIceServers(msg.iceServers || null);
      setErrorMessage(null);
      setIsPeerReconnecting(false);
      setRequirePin(Boolean(msg.requirePin));
      setRoomPin(msg.pin || null);

      if (msg.peerSecret) {
        const session = {
          roomId: msg.roomId,
          peerId: msg.peerId,
          peerSecret: msg.peerSecret,
          isOwner: true,
          deviceName: myDeviceName,
          roomKey: roomKeyRef.current
        };
        client.setActiveSession(session);
        saveRoomSession(msg.roomId, session);
      }
    };

    const handleRoomJoined = (msg) => {
      setRoomStatus('connected');
      setRoomId(msg.roomId);
      setPeerId(msg.peerId);
      setIsOwner(false);
      setPeerDeviceName(msg.ownerDeviceName || 'Host Device');
      setIceServers(msg.iceServers || null);
      setErrorMessage(null);
      setIsPeerReconnecting(false);
      setIsJoinPending(false);
      setPendingRequestId(null);
      setPinRequired(false);
      setPinError(null);
      setPinAttemptsRemaining(null);
      setJoinDenied(false);

      if (msg.peerSecret) {
        const session = {
          roomId: msg.roomId,
          peerId: msg.peerId,
          peerSecret: msg.peerSecret,
          isOwner: false,
          deviceName: myDeviceName,
          roomKey: roomKeyRef.current
        };
        client.setActiveSession(session);
        saveRoomSession(msg.roomId, session);
      }
    };

    const handleRoomRejoined = (msg) => {
      setRoomStatus(msg.status || 'connected');
      setRoomId(msg.roomId);
      setPeerId(msg.peerId);
      setPeerDeviceName(msg.peerDeviceName || 'Remote Peer');
      setIceServers(msg.iceServers || null);
      setErrorMessage(null);
      setIsPeerReconnecting(false);
      setIsJoinPending(false);
      setPendingRequestId(null);
      const stored = getRoomSession(msg.roomId);
      if (stored?.roomKey) {
        roomKeyRef.current = stored.roomKey;
        setRoomKey(stored.roomKey);
      }
    };

    const handlePeerJoined = (msg) => {
      setRoomStatus('connected');
      setPeerDeviceName(msg.deviceName || 'Guest Device');
      setIsPeerReconnecting(false);
      setPendingJoinRequest(null);
    };

    const handleRoomJoinPending = (msg) => {
      setIsJoinPending(true);
      setPendingRequestId(msg.requestId || null);
      setPinRequired(false);
      setPinError(null);
      setRoomStatus('pending_approval');
    };

    const handlePeerJoinRequest = (msg) => {
      setPendingJoinRequest({
        requestId: msg.requestId,
        deviceName: msg.deviceName || 'Unknown device',
        userAgent: msg.userAgent || 'Web browser'
      });
    };

    const handlePeerJoinCanceled = () => {
      setPendingJoinRequest(null);
    };

    const handlePeerJoinTimedOut = () => {
      setPendingJoinRequest(null);
    };

    const handlePeerDisconnected = (msg) => {
      // Peer temporarily disconnected -> enter grace period without error
      setIsPeerReconnecting(true);
      const deadline = msg?.graceExpiresAt || (Date.now() + (msg?.gracePeriodMs || 300000));
      setPeerGraceDeadline(deadline);
    };

    const handlePeerReconnected = (msg) => {
      setIsPeerReconnecting(false);
      setPeerGraceDeadline(null);
      if (msg?.deviceName) {
        setPeerDeviceName(msg.deviceName);
      }
    };

    const handleInviteRenewed = (msg) => {
      setJoinToken(msg.joinToken);
      if (msg.expiresAt) {
        setExpiresAt(msg.expiresAt);
      }
      setIsPeerReconnecting(false);
      setPeerGraceDeadline(null);
      setRoomStatus('waiting');
      setPeerDeviceName(null);
    };

    const handlePeerLeft = () => {
      if (isEndingRef.current) return;
      setIsPeerReconnecting(false);
      setRoomStatus('closed');
      setErrorMessage('The other device has left the room. The room has been closed.');
      if (roomId) clearRoomSession(roomId);
      client.clearActiveSession();
    };

    const handleTextMessage = (msg) => {
      setMessages((prev) => [
        ...prev,
        {
          id: msg.clientMessageId || `${Date.now()}-${Math.random()}`,
          text: msg.text,
          senderPeerId: msg.senderPeerId,
          deviceName: msg.deviceName,
          sentAt: msg.sentAt || Date.now(),
          isMine: false
        }
      ]);
    };

    const handleRoomClosed = (msg) => {
      if (isEndingRef.current) return;
      setIsPeerReconnecting(false);
      setRoomStatus('closed');
      const reasonText = msg.reason === 'closed_by_owner' 
        ? 'The room owner closed this room.' 
        : msg.reason === 'guest_left'
        ? 'The other device has left the room.'
        : msg.reason === 'peer_timeout'
        ? 'The other device disconnected and did not reconnect within the grace period.'
        : 'The room has been closed.';
      setErrorMessage(reasonText);
      if (roomId) clearRoomSession(roomId);
      client.clearActiveSession();
    };

    const handleRoomExpired = () => {
      if (isEndingRef.current) return;
      setIsPeerReconnecting(false);
      setRoomStatus('expired');
      setExpiryWarning(null);
      setErrorMessage('This temporary room has expired.');
      if (roomId) clearRoomSession(roomId);
      client.clearActiveSession();
    };

    const handleKeepaliveAck = (msg) => {
      if (msg?.expiresAt) {
        setExpiresAt(msg.expiresAt);
      }
    };

    const handleExpiryWarning = (msg) => {
      setExpiryWarning({
        expiresInMs: msg.expiresInMs || 120000,
        expiresAt: msg.expiresAt || (Date.now() + 120000)
      });
    };

    const handleRoomExtended = (msg) => {
      if (msg?.expiresAt) {
        setExpiresAt(msg.expiresAt);
      }
      setExpiryWarning(null);
    };

    const handleRoomError = (msg) => {
      // PEER_SLOW is an internal relay backpressure signal, not a room-level error
      if (msg?.code === 'PEER_SLOW') {
        return;
      }
      if (msg?.code === 'PIN_REQUIRED') {
        setPinRequired(true);
        setPinError(null);
        setRoomStatus('waiting_pin');
        return;
      }
      if (msg?.code === 'INVALID_PIN') {
        setPinRequired(true);
        setPinError(msg.message || 'Incorrect PIN');
        setPinAttemptsRemaining(msg.attemptsRemaining ?? null);
        setRoomStatus('waiting_pin');
        return;
      }
      if (msg?.code === 'JOIN_DENIED') {
        setIsJoinPending(false);
        setPendingRequestId(null);
        setJoinDenied(true);
        setRoomStatus('denied');
        setErrorMessage(msg.message || 'Join request was declined by the host.');
        return;
      }
      if (msg?.code === 'TOO_MANY_ATTEMPTS') {
        setIsJoinPending(false);
        setPendingRequestId(null);
        setPinRequired(false);
        setRoomStatus('closed');
        setErrorMessage(msg.message || 'Too many attempts. Room has been closed for security.');
        const targetSessionRoomId = client.activeSession?.roomId || roomId;
        clearRoomSession(targetSessionRoomId);
        client.clearActiveSession();
        return;
      }
      if (msg?.code === 'TOKEN_USED') {
        setIsJoinPending(false);
        setPendingRequestId(null);
        setRoomStatus('error');
        setErrorCode('TOKEN_USED');
        setErrorMessage("This link has already been used. Ask the host to tap 'Invite another device' for a fresh QR.");
        const targetSessionRoomId = client.activeSession?.roomId || roomId;
        clearRoomSession(targetSessionRoomId);
        client.clearActiveSession();
        return;
      }
      if (msg?.code === 'ROOM_FULL') {
        setIsJoinPending(false);
        setPendingRequestId(null);
        setRoomStatus('error');
        setErrorCode('ROOM_FULL');
        setErrorMessage("This room is currently in use.");
        const targetSessionRoomId = client.activeSession?.roomId || roomId;
        clearRoomSession(targetSessionRoomId);
        client.clearActiveSession();
        return;
      }
      if (msg?.code === 'ROOM_EXPIRED') {
        setIsJoinPending(false);
        setPendingRequestId(null);
        setRoomStatus('expired');
        setErrorCode('ROOM_EXPIRED');
        setErrorMessage("This session expired.");
        const targetSessionRoomId = client.activeSession?.roomId || roomId;
        clearRoomSession(targetSessionRoomId);
        client.clearActiveSession();
        return;
      }
      if (msg?.code === 'INVALID_ROOM') {
        setIsJoinPending(false);
        setPendingRequestId(null);
        setRoomStatus('error');
        setErrorCode('INVALID_ROOM');
        setErrorMessage("Room not found. Check the link or start a new room.");
        const targetSessionRoomId = client.activeSession?.roomId || roomId;
        clearRoomSession(targetSessionRoomId);
        client.clearActiveSession();
        return;
      }
      if (msg?.code === 'SESSION_MOVED_ON') {
        setIsJoinPending(false);
        setPendingRequestId(null);
        setRoomStatus('closed');
        setErrorCode('SESSION_MOVED_ON');
        setErrorMessage("This session has moved on. The host may have invited another device.");
        const targetSessionRoomId = client.activeSession?.roomId || roomId;
        clearRoomSession(targetSessionRoomId);
        client.clearActiveSession();
        return;
      }
      if (msg?.code === 'INVALID_REJOIN') {
        setIsJoinPending(false);
        setPendingRequestId(null);
        setRoomStatus('closed');
        setErrorCode('INVALID_REJOIN');
        setErrorMessage("Session timed out while you were away.");
        const targetSessionRoomId = client.activeSession?.roomId || roomId;
        clearRoomSession(targetSessionRoomId);
        client.clearActiveSession();
        return;
      }
      setErrorCode(msg.code);
      setErrorMessage(msg.message || 'An error occurred.');
      if (['INVALID_ROOM', 'INVALID_TOKEN', 'INVALID_REJOIN', 'ROOM_EXPIRED', 'ROOM_FULL', 'TOKEN_USED'].includes(msg.code)) {
        setRoomStatus('error');
        const targetSessionRoomId = client.activeSession?.roomId || roomId;
        clearRoomSession(targetSessionRoomId);
        client.clearActiveSession();
      }
    };

    client.on('connected', handleConnected);
    client.on('disconnected', handleDisconnected);
    client.on('reconnecting', handleReconnecting);
    client.on('roomCreated', handleRoomCreated);
    client.on('roomJoined', handleRoomJoined);
    client.on('roomRejoined', handleRoomRejoined);
    client.on('peerJoined', handlePeerJoined);
    client.on('peerDisconnected', handlePeerDisconnected);
    client.on('peerReconnected', handlePeerReconnected);
    client.on('peerLeft', handlePeerLeft);
    client.on('roomJoinPending', handleRoomJoinPending);
    client.on('peerJoinRequest', handlePeerJoinRequest);
    client.on('peerJoinCanceled', handlePeerJoinCanceled);
    client.on('peerJoinTimedOut', handlePeerJoinTimedOut);
    client.on('textMessage', handleTextMessage);
    client.on('roomClosed', handleRoomClosed);
    client.on('roomExpired', handleRoomExpired);
    client.on('roomError', handleRoomError);
    client.on('keepaliveAck', handleKeepaliveAck);
    client.on('expiryWarning', handleExpiryWarning);
    client.on('roomExtended', handleRoomExtended);
    client.on('inviteRenewed', handleInviteRenewed);

    return () => {
      client.off('connected', handleConnected);
      client.off('disconnected', handleDisconnected);
      client.off('reconnecting', handleReconnecting);
      client.off('roomCreated', handleRoomCreated);
      client.off('roomJoined', handleRoomJoined);
      client.off('roomRejoined', handleRoomRejoined);
      client.off('peerJoined', handlePeerJoined);
      client.off('peerDisconnected', handlePeerDisconnected);
      client.off('peerReconnected', handlePeerReconnected);
      client.off('peerLeft', handlePeerLeft);
      client.off('roomJoinPending', handleRoomJoinPending);
      client.off('peerJoinRequest', handlePeerJoinRequest);
      client.off('peerJoinCanceled', handlePeerJoinCanceled);
      client.off('peerJoinTimedOut', handlePeerJoinTimedOut);
      client.off('textMessage', handleTextMessage);
      client.off('roomClosed', handleRoomClosed);
      client.off('roomExpired', handleRoomExpired);
      client.off('roomError', handleRoomError);
      client.off('keepaliveAck', handleKeepaliveAck);
      client.off('expiryWarning', handleExpiryWarning);
      client.off('roomExtended', handleRoomExtended);
      client.off('inviteRenewed', handleInviteRenewed);
      client.disconnect();
    };
  }, [client]);

  // Application-level room keepalive (every 30s) while in an active room session
  useEffect(() => {
    if (roomStatus !== 'connected' && roomStatus !== 'waiting') return;
    const interval = setInterval(() => {
      client.sendKeepalive();
    }, 30000);
    return () => clearInterval(interval);
  }, [client, roomStatus]);

  // Periodic local countdown check for 2-minute session expiry warning
  useEffect(() => {
    if (!expiresAt || roomStatus !== 'connected') {
      setExpiryWarning(null);
      return;
    }

    const checkWarning = () => {
      const remaining = expiresAt - Date.now();
      if (remaining <= 120000 && remaining > 0) {
        setExpiryWarning((prev) => prev || { expiresInMs: remaining, expiresAt });
      } else if (remaining > 120000) {
        setExpiryWarning(null);
      }
    };

    checkWarning();
    const interval = setInterval(checkWarning, 5000);
    return () => clearInterval(interval);
  }, [expiresAt, roomStatus]);

  /** Ensure WebSocket is connected before sending action */
  const ensureConnected = useCallback(async () => {
    if (client.isConnected) return;
    setConnectionStatus('connecting');
    const wsUrl = getWebSocketUrl();
    await client.connect(wsUrl);
  }, [client]);

  /** Start a fresh room session: resets state, ensures healthy open WebSocket, and sends room:create */
  const startFreshSession = useCallback(async (deviceName, requirePin = false, pin = null) => {
    const name = typeof deviceName === 'string' && deviceName.trim() ? deviceName.trim() : myDeviceName;
    const validPinReq = typeof requirePin === 'boolean' ? requirePin : false;
    const validPin = typeof pin === 'string' && /^\d{4}$/.test(pin.trim()) ? pin.trim() : null;
    setMyDeviceName(name);
    setErrorMessage(null);
    setErrorCode(null);

    // Set Host role and connecting state upfront so UI never renders as Guest
    setIsOwner(true);
    setRoomStatus('connecting');
    setRoomId(null);
    setJoinToken(null);
    setPeerId(null);
    setPeerDeviceName(null);
    setExpiresAt(null);
    setIceServers(null);
    setMessages([]);
    setIsPeerReconnecting(false);
    setPendingJoinRequest(null);
    setIsJoinPending(false);
    setPendingRequestId(null);
    setRequirePin(Boolean(requirePin));
    setRoomPin(pin || null);
    setPinRequired(false);
    setPinError(null);
    setPinAttemptsRemaining(null);
    setJoinDenied(false);

    // Clear stored sessions
    clearRoomSession();

    // Generate fresh 256-bit room key for owner client-side
    const newRoomKey = generateRoomKey();
    roomKeyRef.current = newRoomKey;
    setRoomKey(newRoomKey);

    try {
      const wsUrl = getWebSocketUrl();
      await client.startFreshSession(name, wsUrl, requirePin, pin);
    } catch (err) {
      console.error('Signaling session error:', err);
      setRoomStatus('error');
      const rawMsg = err?.message || '';
      const isKnownFriendly = [
        'Room not found',
        'This session expired',
        'This room is currently in use',
        'This link has already been used',
        'Session timed out'
      ].some((k) => rawMsg.includes(k));

      setErrorMessage(
        isKnownFriendly
          ? rawMsg
          : 'Something went wrong while starting a new session.'
      );
    }
  }, [client, myDeviceName]);

  /** Create a new room */
  const createRoom = useCallback(async (deviceName, requirePin = false, pin = null) => {
    return startFreshSession(deviceName, requirePin, pin);
  }, [startFreshSession]);

  /** Join an existing room */
  const joinRoom = useCallback(async (targetRoomId, targetJoinToken, deviceName, targetRoomKey = null, pin = null) => {
    try {
      const name = deviceName || myDeviceName;
      setMyDeviceName(name);
      setRoomId(targetRoomId);
      setJoinToken(targetJoinToken);
      setErrorMessage(null);
      setErrorCode(null);
      setRoomStatus('connecting');
      setJoinDenied(false);
      roomKeyRef.current = targetRoomKey || null;
      setRoomKey(targetRoomKey || null);
      await ensureConnected();
      client.joinRoom(targetRoomId, targetJoinToken, name, pin);
    } catch (err) {
      setRoomStatus('error');
      setErrorMessage(err.message || 'Failed to connect to signaling server');
    }
  }, [client, myDeviceName, ensureConnected]);

  /** Rejoin an existing room using stored session credentials */
  const rejoinRoom = useCallback(async (targetRoomId, targetPeerId, targetSecret, deviceName) => {
    try {
      const name = deviceName || myDeviceName;
      setMyDeviceName(name);
      setErrorMessage(null);
      setErrorCode(null);
      setRoomStatus('connecting');
      const stored = getRoomSession(targetRoomId);
      if (stored?.roomKey) {
        roomKeyRef.current = stored.roomKey;
        setRoomKey(stored.roomKey);
      }
      const session = {
        roomId: targetRoomId,
        peerId: targetPeerId,
        peerSecret: targetSecret,
        deviceName: name,
        roomKey: stored?.roomKey || roomKeyRef.current || null
      };
      client.setActiveSession(session);
      await ensureConnected();
      client.rejoinRoom(targetRoomId, targetPeerId, targetSecret, name);
    } catch (err) {
      setRoomStatus('error');
      setErrorMessage(err.message || 'Failed to reconnect to room');
    }
  }, [client, myDeviceName, ensureConnected]);

  /** Host approves pending join request */
  const approveJoinRequest = useCallback((requestId, autoApprove = false) => {
    client.approveJoin(requestId, autoApprove);
    setPendingJoinRequest(null);
  }, [client]);

  /** Host denies pending join request */
  const denyJoinRequest = useCallback((requestId) => {
    client.denyJoin(requestId);
    setPendingJoinRequest(null);
  }, [client]);

  /** Joiner cancels their pending join request */
  const cancelJoinRequest = useCallback(() => {
    if (roomId && pendingRequestId) {
      client.cancelJoin(roomId, pendingRequestId);
    }
    setIsJoinPending(false);
    setPendingRequestId(null);
    setRoomStatus('idle');
  }, [client, roomId, pendingRequestId]);

  /** Joiner submits PIN */
  const submitPin = useCallback(async (candidatePin) => {
    if (!roomId || !joinToken) return;
    try {
      setErrorMessage(null);
      setErrorCode(null);
      setPinError(null);
      setRoomStatus('connecting');
      await ensureConnected();
      client.joinRoom(roomId, joinToken, myDeviceName, candidatePin);
    } catch (err) {
      setErrorMessage(err.message || 'Failed to submit PIN');
    }
  }, [client, roomId, joinToken, myDeviceName, ensureConnected]);

  /** Joiner retries after denial if attempts remain */
  const retryJoin = useCallback(async () => {
    if (!roomId || !joinToken) return;
    try {
      setErrorMessage(null);
      setErrorCode(null);
      setJoinDenied(false);
      setRoomStatus('connecting');
      await ensureConnected();
      client.joinRoom(roomId, joinToken, myDeviceName);
    } catch (err) {
      setErrorMessage(err.message || 'Failed to retry join');
    }
  }, [client, roomId, joinToken, myDeviceName, ensureConnected]);

  /** Send a text message */
  const sendMessage = useCallback((text) => {
    if (!text || !text.trim()) return;
    const clientMessageId = `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;

    try {
      client.sendTextMessage(text, clientMessageId);
      // Optimistically append to sender's session view
      setMessages((prev) => [
        ...prev,
        {
          id: clientMessageId,
          text,
          senderPeerId: peerId,
          deviceName: myDeviceName,
          sentAt: Date.now(),
          isMine: true
        }
      ]);
    } catch (err) {
      setErrorMessage('Failed to send text message: ' + err.message);
    }
  }, [client, peerId, myDeviceName]);

  /** Close the room (owner action) */
  const closeRoom = useCallback(() => {
    if (roomId) {
      clearRoomSession(roomId);
    }
    roomKeyRef.current = null;
    setRoomKey(null);
    client.clearActiveSession();
    try {
      client.closeRoom();
    } catch {
      // ignore
    }
    setRoomStatus('closed');
  }, [client, roomId]);

  /** Leave the room cleanly (guest action) */
  const leaveRoom = useCallback(() => {
    if (roomId) {
      clearRoomSession(roomId);
    }
    roomKeyRef.current = null;
    setRoomKey(null);
    client.clearActiveSession();
    try {
      client.leaveRoom();
    } catch {
      // ignore
    }
    setRoomStatus('closed');
  }, [client, roomId]);

  /**
   * Idempotent, non-reentrant session teardown.
   * Guarantees that socket events during teardown do not trigger cascading resets.
   */
  const endSession = useCallback(async (reason = 'user_ended') => {
    if (isEndingRef.current) return;
    isEndingRef.current = true;

    try {
      const currentRoomId = roomId || client.activeSession?.roomId;
      if (currentRoomId) {
        clearRoomSession(currentRoomId);
      }
      roomKeyRef.current = null;
      setRoomKey(null);

      // Cleanly teardown socket on client without triggering events
      await client.endSession(reason);

      // Reset state machine to idle
      setRoomStatus('idle');
      setRoomId(null);
      setJoinToken(null);
      setPeerId(null);
      setIsOwner(false);
      setPeerDeviceName(null);
      setExpiresAt(null);
      setIceServers(null);
      setMessages([]);
      setErrorMessage(null);
      setErrorCode(null);
      setIsPeerReconnecting(false);
      setPendingJoinRequest(null);
      setIsJoinPending(false);
      setPendingRequestId(null);
      setRequirePin(false);
      setRoomPin(null);
      setPinRequired(false);
      setPinError(null);
      setPinAttemptsRemaining(null);
      setJoinDenied(false);
      setExpiryWarning(null);
      setPeerGraceDeadline(null);
    } finally {
      isEndingRef.current = false;
    }
  }, [client, roomId]);

  /** Reset all room state */
  const reset = useCallback(() => {
    endSession('reset');
  }, [endSession]);

  const extendSession = useCallback(() => {
    client.extendRoom();
  }, [client]);

  const renewInvite = useCallback(() => {
    client.renewInvite();
  }, [client]);

  return {
    signalingClient: client,
    connectionStatus,
    roomStatus,
    isPeerReconnecting,
    peerGraceDeadline,
    roomId,
    joinToken,
    peerId,
    isOwner,
    myDeviceName,
    peerDeviceName,
    expiresAt,
    iceServers,
    roomKey,
    messages,
    errorMessage,
    errorCode,
    // Approval & PIN state
    pendingJoinRequest,
    isJoinPending,
    pendingRequestId,
    requirePin,
    roomPin,
    pinRequired,
    pinError,
    pinAttemptsRemaining,
    joinDenied,
    expiryWarning,
    // Actions
    createRoom,
    joinRoom,
    rejoinRoom,
    sendMessage,
    closeRoom,
    leaveRoom,
    endSession,
    reset,
    startFreshSession,
    setMyDeviceName,
    approveJoinRequest,
    denyJoinRequest,
    cancelJoinRequest,
    submitPin,
    retryJoin,
    extendSession,
    renewInvite
  };
}
