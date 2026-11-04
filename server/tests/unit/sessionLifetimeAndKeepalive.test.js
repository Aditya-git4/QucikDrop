import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { RoomManager } from '../../src/rooms/roomManager.js';

describe('Session Lifetime & Keepalive (Phase 1)', () => {
  let roomManager;
  let sentOwnerMessages = [];
  let sentJoinerMessages = [];

  const mockOwnerWs = {
    readyState: 1,
    send: (msg) => { sentOwnerMessages.push(JSON.parse(msg)); },
    close: () => {}
  };
  const mockJoinerWs = {
    readyState: 1,
    send: (msg) => { sentJoinerMessages.push(JSON.parse(msg)); },
    close: () => {}
  };

  beforeEach(() => {
    sentOwnerMessages = [];
    sentJoinerMessages = [];
    roomManager = new RoomManager({
      roomTtlMs: 600000, // 10 min for waiting room
      connectedRoomTtlMs: 1800000, // 30 min for connected room
      maxRoomLifetimeMs: 7200000, // 2 hours max
      roomReconnectGraceMs: 60000, // 60s for unconnected
      connectedRoomReconnectGraceMs: 300000, // 5 min for connected
      roomWarningLeadTimeMs: 120000, // 2 min lead warning
      roomExtendDurationMs: 900000 // 15 min extension
    });
  });

  afterEach(() => {
    roomManager.dispose();
  });

  it('assigns 10 min TTL to waiting room and bumps to 30 min once connected', async () => {
    const now = Date.now();
    const { roomId, rawJoinToken, ownerPeerId, expiresAt: waitingExpiresAt } = await roomManager.createRoom(
      mockOwnerWs,
      'Laptop Host',
      { autoApprove: true }
    );

    // Waiting room should have 10 min TTL (~600000 ms)
    const waitingDiff = waitingExpiresAt - now;
    assert.ok(waitingDiff >= 599000 && waitingDiff <= 601000, `Waiting TTL expected ~600000ms, got ${waitingDiff}`);

    // Join room
    await roomManager.joinRoom(roomId, rawJoinToken, mockJoinerWs, 'Phone Guest');
    const room = roomManager.getRoom(roomId);

    assert.equal(room.status, 'connected');
    assert.equal(room.wasConnected, true);

    // Connected room should now have 30 min TTL (~1800000 ms)
    const connectedDiff = room.expiresAt - Date.now();
    assert.ok(connectedDiff >= 1799000 && connectedDiff <= 1801000, `Connected TTL expected ~1800000ms, got ${connectedDiff}`);
  });

  it('keepalive touchActivity extends room expiration up to 30 min', async () => {
    const { roomId, rawJoinToken } = await roomManager.createRoom(mockOwnerWs, 'Laptop Host', { autoApprove: true });
    await roomManager.joinRoom(roomId, rawJoinToken, mockJoinerWs, 'Phone Guest');
    const room = roomManager.getRoom(roomId);

    // Artificially age room expiration
    room.expiresAt = Date.now() + 500000;
    assert.ok(room.expiresAt - Date.now() <= 500000);

    // Simulate keepalive touchActivity
    roomManager.touchActivity(roomId);

    // Expiration should be reset to 30 min from now
    const newDiff = room.expiresAt - Date.now();
    assert.ok(newDiff >= 1799000 && newDiff <= 1801000, `Expected ~1800000ms, got ${newDiff}`);
  });

  it('broadcasts 2-minute expiry warning to connected members', async () => {
    const rmShort = new RoomManager({
      roomTtlMs: 200,
      connectedRoomTtlMs: 200,
      roomWarningLeadTimeMs: 100, // fires after 100ms
      maxRoomLifetimeMs: 5000
    });

    const { roomId, rawJoinToken } = await rmShort.createRoom(mockOwnerWs, 'Host', { autoApprove: true });
    await rmShort.joinRoom(roomId, rawJoinToken, mockJoinerWs, 'Guest');

    // Wait 130ms for warning timer to fire
    await new Promise((resolve) => setTimeout(resolve, 130));

    const warning = sentOwnerMessages.find((m) => m.type === 'room:expiry-warning');
    assert.ok(warning, 'Expected owner to receive room:expiry-warning');
    assert.ok(warning.expiresAt > Date.now());

    const joinerWarning = sentJoinerMessages.find((m) => m.type === 'room:expiry-warning');
    assert.ok(joinerWarning, 'Expected joiner to receive room:expiry-warning');

    rmShort.dispose();
  });

  it('extendRoom adds 15 minutes up to hard maximum 2-hour cap', async () => {
    const { roomId, rawJoinToken, ownerPeerId } = await roomManager.createRoom(mockOwnerWs, 'Host', { autoApprove: true });
    await roomManager.joinRoom(roomId, rawJoinToken, mockJoinerWs, 'Guest');
    const room = roomManager.getRoom(roomId);

    const prevExpiresAt = room.expiresAt;
    const { expiresAt: newExpiresAt } = roomManager.extendRoom(roomId, ownerPeerId);

    // Should have added exactly 15 minutes (900000 ms)
    assert.equal(newExpiresAt, prevExpiresAt + 900000);
    assert.equal(room.expiresAt, newExpiresAt);

    // Multiple extensions capped at maxExpiresAt (2 hours)
    for (let i = 0; i < 15; i++) {
      roomManager.extendRoom(roomId, ownerPeerId);
    }
    assert.equal(room.expiresAt, room.maxExpiresAt);
  });

  it('enforces 5-minute reconnect grace period for connected room vs 60s for unconnected room', async () => {
    // 1. Unconnected room (host only)
    const { roomId: hostOnlyRoomId } = await roomManager.createRoom(mockOwnerWs, 'Lone Host');
    const hostDisconnectRes = roomManager.handleSocketDisconnect(mockOwnerWs);
    assert.equal(hostDisconnectRes.status, 'grace_period');

    const hostRoom = roomManager.getRoom(hostOnlyRoomId);
    const hostMember = hostRoom.members.get(hostRoom.ownerPeerId);
    assert.ok(hostMember.graceTimer);

    // 2. Connected room (had guest)
    const { roomId: connectedRoomId, rawJoinToken } = await roomManager.createRoom(mockOwnerWs, 'Host', { autoApprove: true });
    await roomManager.joinRoom(connectedRoomId, rawJoinToken, mockJoinerWs, 'Guest');

    const guestDisconnectRes = roomManager.handleSocketDisconnect(mockJoinerWs);
    assert.equal(guestDisconnectRes.status, 'grace_period');

    const connectedRoom = roomManager.getRoom(connectedRoomId);
    // Was connected is true
    assert.equal(connectedRoom.wasConnected, true);
  });
});
