import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { RoomManager } from '../../src/rooms/roomManager.js';

describe('Reconnect Experience (Phase 2)', () => {
  let roomManager;

  beforeEach(() => {
    roomManager = new RoomManager({
      roomTtlMs: 600000,
      connectedRoomTtlMs: 1800000,
      roomReconnectGraceMs: 60000,
      connectedRoomReconnectGraceMs: 300000,
      maxRoomLifetimeMs: 7200000
    });
  });

  afterEach(() => {
    roomManager.dispose();
  });

  it('calculates 5-minute grace period and returns graceExpiresAt when connected peer disconnects', async () => {
    const ownerWs = { id: 'ws-owner', readyState: 1, send: () => {}, close: () => {} };
    const guestWs = { id: 'ws-guest', readyState: 1, send: () => {}, close: () => {} };

    const { roomId, rawJoinToken } = await roomManager.createRoom(ownerWs, 'Host', { autoApprove: true });
    const { joinerPeerId } = await roomManager.joinRoom(roomId, rawJoinToken, guestWs, 'Guest');

    const room = roomManager.getRoom(roomId);
    assert.equal(room.status, 'connected');

    const beforeDisconnect = Date.now();
    const disconnectInfo = roomManager.handleSocketDisconnect(guestWs);

    assert.ok(disconnectInfo, 'Should return disconnect info');
    assert.equal(disconnectInfo.status, 'grace_period');
    assert.equal(disconnectInfo.roomId, roomId);
    assert.equal(disconnectInfo.disconnectedPeerId, joinerPeerId);
    assert.equal(disconnectInfo.gracePeriodMs, 300000);
    assert.ok(disconnectInfo.graceExpiresAt >= beforeDisconnect + 299000);
    assert.ok(disconnectInfo.graceExpiresAt <= Date.now() + 301000);

    const guestMember = room.members.get(joinerPeerId);
    assert.equal(guestMember.ws, null);
    assert.ok(guestMember.graceTimer !== null);
  });

  it('allows owner to renew invite, generating fresh token and resetting guest slot', async () => {
    const ownerWs = { id: 'ws-owner', readyState: 1, send: () => {}, close: () => {} };
    const guestWs = { id: 'ws-guest', readyState: 1, send: () => {}, close: () => {} };

    const { roomId, rawJoinToken: initialToken, ownerPeerId } = await roomManager.createRoom(ownerWs, 'Host', { autoApprove: true });
    const { joinerPeerId } = await roomManager.joinRoom(roomId, initialToken, guestWs, 'Guest');

    // Guest disconnects
    roomManager.handleSocketDisconnect(guestWs);
    const room = roomManager.getRoom(roomId);
    assert.equal(room.members.get(joinerPeerId).ws, null);

    // Host calls renewInvite
    const renewResult = roomManager.renewInvite(roomId, ownerPeerId);
    assert.ok(renewResult.rawJoinToken, 'Must generate a fresh token');
    assert.notEqual(renewResult.rawJoinToken, initialToken, 'New token must differ from old token');
    assert.ok(renewResult.expiresAt);

    // Verify room state reset
    assert.equal(room.status, 'waiting');
    assert.equal(room.joinTokenUsed, false);
    assert.equal(room.members.size, 1);
    assert.ok(room.members.has(ownerPeerId));
    assert.ok(!room.members.has(joinerPeerId));
  });

  it('allows a brand new guest to join using the renewed token without TOKEN_USED or ROOM_FULL', async () => {
    const ownerWs = { id: 'ws-owner', readyState: 1, send: () => {}, close: () => {} };
    const guest1Ws = { id: 'ws-guest1', readyState: 1, send: () => {}, close: () => {} };
    const guest2Ws = { id: 'ws-guest2', readyState: 1, send: () => {}, close: () => {} };

    const { roomId, rawJoinToken: token1, ownerPeerId } = await roomManager.createRoom(ownerWs, 'Host', { autoApprove: true });
    await roomManager.joinRoom(roomId, token1, guest1Ws, 'Guest 1');

    // Guest 1 disconnects
    roomManager.handleSocketDisconnect(guest1Ws);

    // Host renews invite
    const { rawJoinToken: token2 } = roomManager.renewInvite(roomId, ownerPeerId);

    // Guest 2 joins with fresh token
    const join2 = await roomManager.joinRoom(roomId, token2, guest2Ws, 'Guest 2');
    assert.ok(join2.joinerPeerId, 'Guest 2 should join successfully');

    const room = roomManager.getRoom(roomId);
    assert.equal(room.status, 'connected');
    assert.equal(room.members.size, 2);
    assert.ok(room.members.has(join2.joinerPeerId));
  });

  it('rejects old guest with SESSION_MOVED_ON if they attempt to rejoin after host renewed invite', async () => {
    const ownerWs = { id: 'ws-owner', readyState: 1, send: () => {}, close: () => {} };
    const guestWs = { id: 'ws-guest', readyState: 1, send: () => {}, close: () => {} };

    const { roomId, rawJoinToken, ownerPeerId } = await roomManager.createRoom(ownerWs, 'Host', { autoApprove: true });
    const { joinerPeerId, joinerPeerSecret } = await roomManager.joinRoom(
      roomId,
      rawJoinToken,
      guestWs,
      'Guest'
    );

    // Guest disconnects
    roomManager.handleSocketDisconnect(guestWs);

    // Host renews invite for another device
    roomManager.renewInvite(roomId, ownerPeerId);

    // Old guest returns and attempts silent rejoin
    const returningGuestWs = { id: 'ws-guest-returned', readyState: 1, send: () => {}, close: () => {} };
    assert.throws(
      () => {
        roomManager.rejoinRoom(roomId, joinerPeerId, joinerPeerSecret, returningGuestWs);
      },
      (err) => {
        assert.equal(err.code, 'SESSION_MOVED_ON');
        assert.match(err.message, /session has moved on/i);
        return true;
      }
    );
  });

  it('allows silent rejoin during active grace period before renewInvite', async () => {
    const ownerWs = { id: 'ws-owner', readyState: 1, send: () => {}, close: () => {} };
    const guestWs = { id: 'ws-guest', readyState: 1, send: () => {}, close: () => {} };

    const { roomId, rawJoinToken } = await roomManager.createRoom(ownerWs, 'Host', { autoApprove: true });
    const { joinerPeerId, joinerPeerSecret } = await roomManager.joinRoom(
      roomId,
      rawJoinToken,
      guestWs,
      'Guest'
    );

    // Guest disconnects
    roomManager.handleSocketDisconnect(guestWs);
    const room = roomManager.getRoom(roomId);
    assert.equal(room.members.get(joinerPeerId).ws, null);

    // Guest reconnects within grace period
    const returningGuestWs = { id: 'ws-guest-returned', readyState: 1, send: () => {}, close: () => {} };
    const rejoinResult = roomManager.rejoinRoom(roomId, joinerPeerId, joinerPeerSecret, returningGuestWs);

    assert.equal(rejoinResult.peerId, joinerPeerId);
    assert.equal(room.status, 'connected');
    assert.equal(room.members.get(joinerPeerId).ws, returningGuestWs);
    assert.equal(room.members.get(joinerPeerId).graceTimer, null);
  });
});
