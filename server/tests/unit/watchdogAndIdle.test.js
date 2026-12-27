import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { RoomManager } from '../../src/rooms/roomManager.js';
import { SignalingClient } from '../../../client/src/services/signalingClient.js';

describe('Watchdog & Idle Landing Connection', () => {
  it('unauthenticated watchdog does not terminate pending joiner or PIN entrant', async () => {
    const roomManager = new RoomManager();

    // Mock host socket and create room
    const hostWs = { readyState: 1, send: () => {} };
    const { roomId, rawJoinToken } = await roomManager.createRoom(hostWs, 'Host', { requirePin: true, pin: '4821' });

    // Joiner socket 1: entering PIN
    const pinWs = {
      readyState: 1,
      isEnteringPin: true,
      close: () => {
        pinWs.wasClosed = true;
      }
    };

    // Joiner socket 2: pending host approval
    const pendingWs = {
      readyState: 1,
      close: () => {
        pendingWs.wasClosed = true;
      }
    };
    const room = roomManager.getRoom(roomId);
    room.pendingJoin = { ws: pendingWs, deviceName: 'Guest' };

    // Unbound idle socket: should be closed
    const idleWs = {
      readyState: 1,
      close: (code, reason) => {
        idleWs.closeCode = code;
        idleWs.closeReason = reason;
      }
    };

    // Simulate watchdog evaluation logic
    const evaluateWatchdog = (ws) => {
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
        if (!isPending) {
          ws.close(1008, 'Unauthenticated timeout');
        }
      }
    };

    evaluateWatchdog(pinWs);
    assert.equal(pinWs.wasClosed, undefined, 'Joiner entering PIN must NOT be terminated by watchdog');

    evaluateWatchdog(pendingWs);
    assert.equal(pendingWs.wasClosed, undefined, 'Joiner pending host approval must NOT be terminated by watchdog');

    evaluateWatchdog(idleWs);
    assert.equal(idleWs.closeCode, 1008, 'Idle unbound socket must be closed with code 1008');

    roomManager.dispose();
  });

  it('client treats close code 1008 as idle timeout and does not schedule aggressive reconnect loop', async () => {
    const originalWs = globalThis.WebSocket;
    let lastMockWs = null;

    class MockWebSocket {
      constructor(url) {
        this.url = url;
        this.readyState = 1;
        this.binaryType = 'arraybuffer';
        this.onopen = null;
        this.onclose = null;
        this.onerror = null;
        this.onmessage = null;
        lastMockWs = this;
        queueMicrotask(() => {
          this.onopen?.();
        });
      }
      send() {}
      close(code = 1000, reason = '') {
        this.readyState = 3;
        this.onclose?.({ code, reason });
      }
    }

    globalThis.WebSocket = MockWebSocket;
    try {
      const client = new SignalingClient();
      let idleTimeoutEmitted = false;
      let disconnectedEmitted = false;

      client.on('idleTimeout', (data) => {
        idleTimeoutEmitted = true;
        assert.equal(data.code, 1008);
      });

      client.on('disconnected', (data) => {
        disconnectedEmitted = true;
        assert.equal(data.code, 1008);
        assert.equal(data.isIdleTimeout, true);
      });

      await client.connect('ws://127.0.0.1:5000/ws');
      assert.equal(client.isConnected, true);

      // Server closes idle unbound socket with code 1008
      lastMockWs.close(1008, 'Unauthenticated timeout');

      assert.equal(client.isConnected, false);
      assert.equal(idleTimeoutEmitted, true, 'Must emit idleTimeout');
      assert.equal(disconnectedEmitted, true, 'Must emit disconnected with isIdleTimeout=true');
      assert.equal(client.reconnectTimer, null, 'Must NOT schedule immediate reconnect timer for code 1008');
    } finally {
      globalThis.WebSocket = originalWs;
    }
  });
});
