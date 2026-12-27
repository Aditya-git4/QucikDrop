import { WebSocketServer } from 'ws';
import { config } from '../config/config.js';
import { isOriginAllowed } from '../security/originValidation.js';
import { getClientIp, maskIp, getIpSubnetKey } from '../security/ipUtils.js';
import { sanitizeUserAgent } from '../security/tokenUtils.js';
import { defaultRateLimiter } from '../security/rateLimiter.js';
import { handleIncomingMessage, sendJson } from './messageHandler.js';

// Re-export getClientIp for backward compatibility
export { getClientIp };

/**
 * Initialize WebSocket signaling server attached to an HTTP server.
 * @param {import('http').Server} httpServer
 * @param {import('../rooms/roomManager.js').RoomManager} roomManager
 * @returns {WebSocketServer}
 */
export function createSignalingServer(httpServer, roomManager) {
  const wss = new WebSocketServer({
    server: httpServer,
    path: '/ws',
    maxPayload: config.maxWsBinaryBytes,
    // Validate origin and rate limits before accepting WebSocket upgrade
    verifyClient: (info, callback) => {
      const origin = info.origin || info.req.headers.origin;
      const host = info.req.headers.host;
      const allowed = isOriginAllowed(origin, undefined, undefined, host);
      if (!allowed) {
        callback(false, 403, 'Forbidden Origin');
        return;
      }

      const clientIp = getClientIp(info.req);
      const clientSubnetKey = getIpSubnetKey(clientIp);
      if (!defaultRateLimiter.isAllowed(clientSubnetKey, 'ws_connect', 120, 60000)) {
        callback(false, 429, 'Too Many Connection Attempts');
        return;
      }

      // Max concurrent connections per IPv4 or IPv6 /64 prefix check (slowloris defense)
      let ipCount = 0;
      for (const client of wss.clients) {
        if (client.clientSubnetKey === clientSubnetKey && client.readyState === 1) {
          ipCount++;
        }
      }
      if (ipCount >= 25) {
        callback(false, 429, 'Too Many Concurrent Connections');
        return;
      }

      callback(true);
    }
  });

  // Keep-alive heartbeat interval (every 25s; terminates on 2 consecutive missed pings to tolerate phone sleep)
  const heartbeatInterval = setInterval(() => {
    wss.clients.forEach(ws => {
      if (ws.isAlive === false) {
        ws.missedPings = (ws.missedPings || 0) + 1;
        if (ws.missedPings >= 2) {
          return ws.terminate();
        }
      } else {
        ws.missedPings = 0;
      }
      ws.isAlive = false;
      try {
        ws.ping();
      } catch {
        ws.terminate();
      }
    });
  }, 25000);

  if (heartbeatInterval.unref) {
    heartbeatInterval.unref();
  }

  wss.on('connection', (ws, req) => {
    ws.isAlive = true;
    ws.missedPings = 0;
    ws.userAgent = req.headers['user-agent'] || '';
    const clientIp = getClientIp(req);
    ws.clientIp = clientIp;
    ws.clientSubnetKey = getIpSubnetKey(clientIp);
    ws.socketId = 'sock_' + Math.random().toString(36).slice(2, 10);

    // Diagnostic connection log with masked IP
    const masked = maskIp(clientIp);
    const uaSummary = sanitizeUserAgent(ws.userAgent);
    console.log(`[WS-CONN] clientIp=${masked} userAgent="${uaSummary}"`);

    // Unauthenticated connection timeout: close sockets that remain unbound after 60 seconds.
    // Must NOT terminate joiners whose room:join is pending host approval or who are entering a PIN.
    let unauthTimer = null;
    const resetUnauthTimer = () => {
      if (unauthTimer) clearTimeout(unauthTimer);
      unauthTimer = setTimeout(() => {
        if (ws.readyState === 1 && !roomManager.getSocketBinding(ws)) {
          let isPending = Boolean(ws.isEnteringPin);
          if (!isPending) {
            for (const r of roomManager.rooms.values()) {
              if (r.pendingJoin && r.pendingJoin.ws === ws) {
                isPending = true;
                break;
              }
            }
          }
          if (isPending) {
            // Keep pending joiners and PIN entrants alive for another cycle
            resetUnauthTimer();
            return;
          }
          try {
            ws.close(1008, 'Unauthenticated timeout');
          } catch {}
        }
      }, 60000);
      if (unauthTimer.unref) unauthTimer.unref();
    };
    ws._refreshUnauthTimer = resetUnauthTimer;
    resetUnauthTimer();

    ws.on('pong', () => {
      ws.isAlive = true;
      ws.missedPings = 0;
    });

    // Enforce strict FIFO message processing per socket using a promise queue.
    // Rapidly arriving messages on the same socket will execute sequentially,
    // preventing async race conditions.
    ws._msgQueue = Promise.resolve();
    ws.on('message', (rawData, isBinary) => {
      ws.isAlive = true;
      ws.missedPings = 0;
      ws._msgQueue = ws._msgQueue
        .then(() => handleIncomingMessage(roomManager, ws, rawData, isBinary, clientIp))
        .catch((err) => {
          console.error('Error in websocket message pipeline:', err.message);
        });
    });

    ws.on('close', (code, reason) => {
      clearTimeout(unauthTimer);
      const binding = roomManager.getSocketBinding(ws);
      const reasonStr = reason ? reason.toString() : 'none';
      console.log(`[SocketClose] socket=${binding?.peerId || 'unbound'} room=${binding?.roomId || 'none'} code=${code || 1000} reason=${reasonStr}`);

      const result = roomManager.handleSocketDisconnect(ws);
      if (result && result.status === 'grace_period' && result.remainingPeer && result.remainingPeer.ws) {
        // Notify other peer that peer disconnected without tearing down the room
        sendJson(result.remainingPeer.ws, {
          type: 'peer:disconnected',
          version: 1,
          peerId: result.disconnectedPeerId,
          gracePeriodMs: result.gracePeriodMs,
          graceExpiresAt: result.graceExpiresAt
        });
      } else if (result && result.status === 'pending_canceled' && result.ownerWs) {
        sendJson(result.ownerWs, {
          type: 'peer:join-canceled',
          version: 1,
          requestId: result.requestId
        });
      }
    });

    ws.on('error', (err) => {
      // Avoid unhandled socket errors crashing server
      console.error('WebSocket connection error:', err.message);
    });
  });

  wss.on('close', () => {
    clearInterval(heartbeatInterval);
  });

  return wss;
}
