import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { RoomManager } from '../../src/rooms/roomManager.js';
import { RateLimiter } from '../../src/security/rateLimiter.js';
import { parseAndValidateRawMessage, ErrorCodes, validateFileMessage } from '../../src/websocket/messageSchemas.js';
import { sanitizeFileName, getSafeBlobMimeType } from '../../../client/src/utils/fileUtils.js';
import { normalizeIp, getClientIp } from '../../src/security/ipUtils.js';
import { isOriginAllowed } from '../../src/security/originValidation.js';

describe('Security and Reliability Hardening', () => {
  const mockWs = { send: () => {}, close: () => {} };
  const mockWs2 = { send: () => {}, close: () => {} };

  it('enforces hard maximum room lifetime even when activity occurs', async () => {
    // Generous millisecond bounds to avoid Windows timer jitter under full test suite load
    const manager = new RoomManager({
      roomTtlMs: 150,
      maxRoomLifetimeMs: 300
    });

    const { roomId, rawJoinToken } = await manager.createRoom(mockWs, 'Host');
    await manager.joinRoom(roomId, rawJoinToken, mockWs2, 'Guest');

    // Simulate activity at 60ms -> extends idle TTL up to maxExpiresAt
    await new Promise(r => setTimeout(r, 60));
    manager.touchActivity(roomId);

    const room = manager.getRoom(roomId);
    assert.ok(room, 'Room should still exist after 60ms');
    assert.ok(room.expiresAt <= room.maxExpiresAt, 'expiresAt must never exceed maxExpiresAt');

    // Wait past hard max lifetime 300ms
    await new Promise(r => setTimeout(r, 260));
    manager.touchActivity(roomId);

    // Room should now be expired and deleted
    assert.equal(manager.getRoom(roomId), undefined, 'Room must expire when max lifetime is reached');
    manager.dispose();
  });

  it('guarantees idempotent room destruction without errors on duplicate close', async () => {
    const manager = new RoomManager();
    const { roomId, ownerPeerId } = await manager.createRoom(mockWs, 'Host');

    // First close
    const closed = manager.closeRoom(roomId, ownerPeerId);
    assert.equal(closed.length, 1);

    // Second close on already closed room throws clean INVALID_ROOM
    assert.throws(
      () => manager.closeRoom(roomId, ownerPeerId),
      (err) => err.code === 'INVALID_ROOM'
    );

    manager.dispose();
  });

  it('prevents stale timers from destroying newer room generations', async () => {
    const manager = new RoomManager();
    const { roomId } = await manager.createRoom(mockWs, 'Host');
    const room = manager.getRoom(roomId);
    const staleGeneration = room.roomGeneration - 1;

    // Trigger expireRoom with older generation
    manager.expireRoom(roomId, staleGeneration);

    // Room should NOT be deleted
    assert.ok(manager.getRoom(roomId), 'Room must not be deleted by stale generation timer');
    manager.dispose();
  });

  it('strictly rejects binary payloads and enforces 16 KiB size limits', () => {
    // Binary data
    const binaryRes = parseAndValidateRawMessage(Buffer.from([0x01, 0x02]), true);
    assert.equal(binaryRes.error.code, ErrorCodes.INVALID_PAYLOAD);

    // Oversized data (> 16 KiB)
    const largeData = 'a'.repeat(20000);
    const largeRes = parseAndValidateRawMessage(largeData, false);
    assert.equal(largeRes.error.code, ErrorCodes.INVALID_PAYLOAD);
  });

  it('isolates rate limiting per client IP and action bucket', () => {
    const limiter = new RateLimiter(60000);
    const ipA = '10.0.0.1';
    const ipB = '10.0.0.2';

    // IP A exhausts room_create quota
    for (let i = 0; i < 5; i++) {
      assert.equal(limiter.isAllowed(ipA, 'room_create', 5, 1000), true);
    }
    assert.equal(limiter.isAllowed(ipA, 'room_create', 5, 1000), false);

    // IP B remains unaffected
    assert.equal(limiter.isAllowed(ipB, 'room_create', 5, 1000), true);

    // IP A can still perform a different action (e.g. text_message)
    assert.equal(limiter.isAllowed(ipA, 'text_message', 5, 1000), true);

    limiter.dispose();
  });

  it('rejects JSON payloads attempting prototype pollution (__proto__, constructor, prototype)', () => {
    // Top-level __proto__ as raw JSON string
    const payload1 = '{"version":1,"type":"text","__proto__":{"admin":true},"text":"hello"}';
    const res1 = parseAndValidateRawMessage(payload1, false);
    assert.equal(res1.error?.code, ErrorCodes.INVALID_PAYLOAD);

    // Nested constructor
    const payload2 = '{"version":1,"type":"text","nested":{"constructor":"polluted"},"text":"hello"}';
    const res2 = parseAndValidateRawMessage(payload2, false);
    assert.equal(res2.error?.code, ErrorCodes.INVALID_PAYLOAD);

    // Valid payload should pass
    const validPayload = JSON.stringify({ version: 1, type: 'text', text: 'valid message' });
    const resValid = parseAndValidateRawMessage(validPayload, false);
    assert.equal(resValid.error, undefined);
    assert.equal(resValid.data.text, 'valid message');
  });

  it('validates file:* protocol messages with strict schema rules', () => {
    // Valid file:start
    const validStart = {
      type: 'file:start',
      transferId: 't-12345',
      streamId: 1,
      fileName: 'photo.png',
      fileSize: 1048576,
      mimeType: 'image/png',
      chunkSize: 16384,
      totalChunks: 64,
      transport: 'webrtc-dc'
    };
    assert.equal(validateFileMessage(validStart, 'file:start'), null);

    // Negative file size
    assert.match(
      validateFileMessage({ ...validStart, fileSize: -500 }, 'file:start'),
      /fileSize must be a non-negative integer/
    );

    // Missing fileName
    assert.match(
      validateFileMessage({ ...validStart, fileName: '' }, 'file:start'),
      /fileName must be a non-empty string/
    );

    // Invalid transport
    assert.match(
      validateFileMessage({ ...validStart, transport: 'unsupported' }, 'file:start'),
      /transport must be webrtc-dc or websocket/
    );

    // Valid file:complete
    const validComplete = {
      type: 'file:complete',
      transferId: 't-12345',
      streamId: 1,
      fileHash: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'
    };
    assert.equal(validateFileMessage(validComplete, 'file:complete'), null);

    // Missing fileHash in file:complete
    assert.match(
      validateFileMessage({ type: 'file:complete', transferId: 't-12345' }, 'file:complete'),
      /fileHash must be a non-empty string/
    );
  });

  it('locks peer slot for 60 s after 3 failed rejoin attempts but keeps room alive', async () => {
    const manager = new RoomManager();
    const { roomId, rawJoinToken } = await manager.createRoom(mockWs, 'Host', { autoApprove: true });
    const { joinerPeerId } = await manager.joinRoom(roomId, rawJoinToken, mockWs2, 'Guest');

    // Simulate joiner disconnect (enters grace period)
    manager.handleSocketDisconnect(mockWs2);

    // Attempt 1 with invalid secret
    assert.throws(
      () => manager.rejoinRoom(roomId, joinerPeerId, 'bad-secret-1', mockWs2, 'Guest'),
      (err) => err.code === 'INVALID_REJOIN'
    );
    assert.ok(manager.getRoom(roomId), 'Room must still exist after 1 failed attempt');

    // Attempt 2 with invalid secret
    assert.throws(
      () => manager.rejoinRoom(roomId, joinerPeerId, 'bad-secret-2', mockWs2, 'Guest'),
      (err) => err.code === 'INVALID_REJOIN'
    );
    assert.ok(manager.getRoom(roomId), 'Room must still exist after 2 failed attempts');

    // Attempt 3 with invalid secret -> triggers slot lockout, room stays alive!
    assert.throws(
      () => manager.rejoinRoom(roomId, joinerPeerId, 'bad-secret-3', mockWs2, 'Guest'),
      (err) => err.code === 'REJOIN_LOCKED' && err.retryAfter === 60
    );

    // Room must NOT be destroyed!
    const room = manager.getRoom(roomId);
    assert.ok(room, 'Room must remain alive after 3 failed rejoin attempts');
    assert.equal(room.status, 'connected');

    // Attempt 4 while locked -> REJOIN_LOCKED
    assert.throws(
      () => manager.rejoinRoom(roomId, joinerPeerId, 'any-secret', mockWs2, 'Guest'),
      (err) => err.code === 'REJOIN_LOCKED'
    );

    manager.dispose();
  });

  it('client holding only roomId cannot kill session or lock legitimate peer slot', async () => {
    const manager = new RoomManager();
    const { roomId, rawJoinToken } = await manager.createRoom(mockWs, 'Host', { autoApprove: true });
    const { joinerPeerId, joinerPeerSecret } = await manager.joinRoom(roomId, rawJoinToken, mockWs2, 'Guest');

    // Simulate joiner disconnect
    manager.handleSocketDisconnect(mockWs2);

    // Attacker with only roomId sends 5 bogus rejoins with fake peerId
    for (let i = 0; i < 5; i++) {
      assert.throws(
        () => manager.rejoinRoom(roomId, 'attacker-fake-peer-id', 'guess', mockWs2, 'Attacker'),
        (err) => err.code === 'SESSION_MOVED_ON'
      );
    }

    // Room must still be alive
    const room = manager.getRoom(roomId);
    assert.ok(room, 'Room must not be killed by attacker with only roomId');

    // Legitimate joiner peer slot must NOT be locked out
    const rejoinResult = manager.rejoinRoom(roomId, joinerPeerId, joinerPeerSecret, mockWs2, 'Guest');
    assert.equal(rejoinResult.peerId, joinerPeerId);
    assert.equal(rejoinResult.room.status, 'connected');

    manager.dispose();
  });

  it('sanitizes dangerous filenames against traversal, unicode bidi overrides, and Windows DOS device names', () => {
    // Path traversal neutralized (no '..' remaining in output)
    const sanitizedUnix = sanitizeFileName('../../../etc/passwd');
    assert.ok(!sanitizedUnix.includes('..'));
    assert.equal(sanitizedUnix, '._._._etc_passwd');

    const sanitizedWin = sanitizeFileName('..\\..\\windows\\system32');
    assert.ok(!sanitizedWin.includes('..'));
    assert.equal(sanitizedWin, '._._windows_system32');

    // Unicode Right-to-Left Override spoofing
    const bidiName = 'invoice\u202Efdp.exe';
    assert.equal(sanitizeFileName(bidiName), 'invoicefdp.exe');

    // Windows DOS device names
    assert.equal(sanitizeFileName('CON.txt'), '_CON.txt');
    assert.equal(sanitizeFileName('prn.pdf'), '_prn.pdf');
    assert.equal(sanitizeFileName('NUL'), '_NUL');
    assert.equal(sanitizeFileName('com1.png'), '_com1.png');
    assert.equal(sanitizeFileName('lpt9.dat'), '_lpt9.dat');

    // Trailing dots and spaces
    assert.equal(sanitizeFileName('malicious.exe . .'), 'malicious.exe');

    // Empty or dot fallback
    assert.equal(sanitizeFileName(''), 'downloaded_file.bin');
    assert.equal(sanitizeFileName('   '), 'downloaded_file.bin');
    assert.equal(sanitizeFileName('...'), 'downloaded_file.bin');
  });

  it('enforces strict allowlist in getSafeBlobMimeType (text/xml, application/xml, image/svg+xml;charset=utf-8, upper-case, double extensions)', () => {
    // Disallowed types coerced to application/octet-stream
    assert.equal(getSafeBlobMimeType('text/xml', 'data.xml'), 'application/octet-stream');
    assert.equal(getSafeBlobMimeType('application/xml', 'feed.xml'), 'application/octet-stream');
    assert.equal(getSafeBlobMimeType('image/svg+xml;charset=utf-8', 'vector.svg'), 'application/octet-stream');
    assert.equal(getSafeBlobMimeType('text/html', 'page.html'), 'application/octet-stream');
    assert.equal(getSafeBlobMimeType('application/javascript', 'code.js'), 'application/octet-stream');
    assert.equal(getSafeBlobMimeType('text/plain', 'notes.txt'), 'application/octet-stream');

    // Upper-case variants allowed and normalized
    assert.equal(getSafeBlobMimeType('IMAGE/PNG', 'photo.png'), 'image/png');
    assert.equal(getSafeBlobMimeType('image/JPEG; charset=binary', 'pic.jpg'), 'image/jpeg');
    assert.equal(getSafeBlobMimeType('APPLICATION/PDF', 'doc.pdf'), 'application/pdf');

    // Double extension attacks coerced to application/octet-stream
    assert.equal(getSafeBlobMimeType('image/png', 'exploit.html.png'), 'application/octet-stream');
    assert.equal(getSafeBlobMimeType('image/jpeg', 'payload.svg.jpg'), 'application/octet-stream');
    assert.equal(getSafeBlobMimeType('image/png', 'malware.exe.png'), 'application/octet-stream');
    assert.equal(getSafeBlobMimeType('image/png', 'trojan.js.png'), 'application/octet-stream');

    // Safe allowlisted media preserved
    assert.equal(getSafeBlobMimeType('image/png', 'valid.png'), 'image/png');
    assert.equal(getSafeBlobMimeType('image/jpeg', 'valid.jpg'), 'image/jpeg');
    assert.equal(getSafeBlobMimeType('image/gif', 'valid.gif'), 'image/gif');
    assert.equal(getSafeBlobMimeType('image/webp', 'valid.webp'), 'image/webp');
    assert.equal(getSafeBlobMimeType('image/avif', 'valid.avif'), 'image/avif');
    assert.equal(getSafeBlobMimeType('audio/mpeg', 'song.mp3'), 'audio/mpeg');
    assert.equal(getSafeBlobMimeType('video/mp4', 'clip.mp4'), 'video/mp4');
    assert.equal(getSafeBlobMimeType('application/pdf', 'document.pdf'), 'application/pdf');
  });

  it('validates client IP syntax and rejects garbage strings to prevent RateLimiter key bloat (RESOURCE-EXHAUSTION-AND-AVAILABILITY.md)', () => {
    // Valid IPv4 and IPv6 are accepted
    assert.equal(normalizeIp('203.0.113.195'), '203.0.113.195');
    assert.equal(normalizeIp('::ffff:198.51.100.42'), '198.51.100.42');
    assert.equal(normalizeIp('2001:db8::1'), '2001:db8::1');

    // Non-IP garbage / injection strings are safely neutralized to 127.0.0.1
    assert.equal(normalizeIp('attacker-string-for-hash-bloat'), '127.0.0.1');
    assert.equal(normalizeIp('999.999.999.999'), '127.0.0.1');
    assert.equal(normalizeIp(''), '127.0.0.1');
    assert.equal(normalizeIp(null), '127.0.0.1');
    assert.equal(normalizeIp(undefined), '127.0.0.1');

    // getClientIp falls back to socket IP if XFF contains garbage
    const mockGarbageReq = {
      headers: {
        'x-forwarded-for': 'attacker_garbage_random_key_12345'
      },
      socket: {
        remoteAddress: '192.168.1.50'
      }
    };
    assert.equal(getClientIp(mockGarbageReq), '192.168.1.50');
  });

  it('prevents Host header origin spoofing when allowed origins are configured (WEB-PROTOCOL-AND-AUTH.md)', () => {
    const configuredOrigins = ['https://quickdrop.example.com'];

    // Attacker matching their own Host header to their own Origin is blocked
    assert.equal(
      isOriginAllowed('https://evil.com', true, configuredOrigins, 'evil.com'),
      false,
      'Spoofed Host header matching arbitrary Origin must be rejected when allowedOrigins is configured'
    );

    // Legitimate matching Host header is allowed
    assert.equal(
      isOriginAllowed('https://quickdrop.example.com', true, configuredOrigins, 'quickdrop.example.com'),
      true
    );
  });
});
