import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import express from 'express';
import WebSocket from 'ws';
import { RoomManager } from '../../src/rooms/roomManager.js';
import { createSignalingServer } from '../../src/websocket/signalingServer.js';

describe('Hardened Relay: 50-File Batch, 100 MB Encrypted Transfer & Resume Protocol', () => {
  let server;
  let roomManager;
  let wss;
  let wsUrl;
  let port;

  before(async () => {
    const app = express();
    roomManager = new RoomManager({
      roomTtlMs: 600000,
      maxRoomLifetimeMs: 3600000,
      maxRooms: 20
    });

    server = http.createServer(app);
    wss = createSignalingServer(server, roomManager);

    await new Promise((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        port = server.address().port;
        wsUrl = `ws://127.0.0.1:${port}/ws`;
        resolve();
      });
    });
  });

  after(async () => {
    roomManager.dispose();
    await new Promise((resolve) => wss.close(resolve));
    await new Promise((resolve) => server.close(resolve));
  });

  function nextMessage(ws) {
    return new Promise((resolve, reject) => {
      const handler = (data) => {
        ws.removeListener('message', handler);
        ws.removeListener('error', errorHandler);
        try {
          resolve(JSON.parse(data.toString()));
        } catch (err) {
          reject(err);
        }
      };
      const errorHandler = (err) => {
        ws.removeListener('message', handler);
        ws.removeListener('error', errorHandler);
        reject(err);
      };
      ws.on('message', handler);
      ws.on('error', errorHandler);
    });
  }

  it('relays 50-file batch with encrypted metadata envelope under hardened rate limits without error', async () => {
    const wsA = new WebSocket(wsUrl);
    const wsB = new WebSocket(wsUrl);

    await Promise.all([
      new Promise((res) => wsA.on('open', res)),
      new Promise((res) => wsB.on('open', res))
    ]);

    // Host creates room
    wsA.send(JSON.stringify({
      type: 'room:create',
      version: 1,
      deviceName: 'Batch Host',
      autoApprove: true
    }));
    const createMsg = await nextMessage(wsA);
    const roomId = createMsg.roomId;
    const joinToken = createMsg.joinToken;

    // Joiner joins room
    wsB.send(JSON.stringify({
      type: 'room:join',
      version: 1,
      roomId,
      joinToken,
      deviceName: 'Batch Joiner'
    }));

    const [joinedB, peerJoinedA] = await Promise.all([
      nextMessage(wsB),
      nextMessage(wsA)
    ]);
    assert.equal(joinedB.type, 'room:joined');
    assert.equal(peerJoinedA.type, 'peer:joined');

    // Relay 50 files in succession using encrypted metadata envelope (relay mode)
    for (let i = 1; i <= 50; i++) {
      const transferId = `batch-tx-${i}-${Date.now()}`;
      const envelope = `e2e_envelope_iv_ciphertext_tag_${i}`;

      // Sender sends file:start with envelope only (no plaintext fileName/fileSize)
      const receiverFileStartPromise = nextMessage(wsB);
      wsA.send(JSON.stringify({
        type: 'file:start',
        version: 1,
        transferId,
        envelope,
        chunkSize: 16384,
        totalChunks: 1,
        transport: 'websocket'
      }));

      const receivedStart = await receiverFileStartPromise;
      assert.equal(receivedStart.type, 'file:start');
      assert.equal(receivedStart.transferId, transferId);
      assert.equal(receivedStart.envelope, envelope);

      // Receiver sends file:ready
      const senderReadyPromise = nextMessage(wsA);
      wsB.send(JSON.stringify({
        type: 'file:ready',
        version: 1,
        transferId,
        chunkSize: 16384
      }));

      const receivedReady = await senderReadyPromise;
      assert.equal(receivedReady.type, 'file:ready');

      // Sender sends file:complete
      const receiverCompletePromise = nextMessage(wsB);
      wsA.send(JSON.stringify({
        type: 'file:complete',
        version: 1,
        transferId,
        fileHash: `sha256_mock_hash_${i}`,
        totalBytes: 16384
      }));

      const receivedComplete = await receiverCompletePromise;
      assert.equal(receivedComplete.type, 'file:complete');
    }

    wsA.close();
    wsB.close();
  });

  it('relays 100 MB encrypted file transfer simulation under relay flow control', async () => {
    const wsA = new WebSocket(wsUrl);
    const wsB = new WebSocket(wsUrl);

    await Promise.all([
      new Promise((res) => wsA.on('open', res)),
      new Promise((res) => wsB.on('open', res))
    ]);

    // Create & Join
    wsA.send(JSON.stringify({ type: 'room:create', version: 1, autoApprove: true }));
    const createMsg = await nextMessage(wsA);
    wsB.send(JSON.stringify({ type: 'room:join', version: 1, roomId: createMsg.roomId, joinToken: createMsg.joinToken }));
    await Promise.all([nextMessage(wsB), nextMessage(wsA)]);

    const transferId = `100mb-tx-${Date.now()}`;
    const totalBytes = 100 * 1024 * 1024; // 100 MB
    const chunkSize = 16384; // 16 KiB per chunk
    const totalChunks = Math.ceil(totalBytes / chunkSize); // 6400 chunks

    // Start with encrypted envelope
    const fileStartPromise = nextMessage(wsB);
    wsA.send(JSON.stringify({
      type: 'file:start',
      version: 1,
      transferId,
      envelope: 'encrypted_header_envelope_for_100mb_file',
      chunkSize,
      totalChunks,
      transport: 'websocket'
    }));
    await fileStartPromise;

    // Send file:ready
    const readyPromise = nextMessage(wsA);
    wsB.send(JSON.stringify({ type: 'file:ready', version: 1, transferId, chunkSize }));
    await readyPromise;

    // Stream sample binary chunks with streamId header (4 bytes streamId + 4 bytes chunkIndex)
    const mockChunk = Buffer.alloc(chunkSize + 8);
    mockChunk.writeUInt32BE(1, 0); // streamId = 1
    mockChunk.writeUInt32BE(0, 4); // chunkIndex = 0

    let receivedChunks = 0;
    const binaryHandler = (data) => {
      if (Buffer.isBuffer(data)) {
        receivedChunks++;
      }
    };
    wsB.on('message', binaryHandler);

    // Send 30 sample binary frames simulating streaming stream
    for (let c = 0; c < 30; c++) {
      mockChunk.writeUInt32BE(c, 4);
      wsA.send(mockChunk);
    }

    // Wait briefly for frames to be forwarded
    await new Promise((r) => setTimeout(r, 80));
    assert.ok(receivedChunks > 0, 'Binary frames must be relayed to receiver');

    // Receiver sends periodic ACK
    const ackPromise = nextMessage(wsA);
    wsB.send(JSON.stringify({
      type: 'file:ack',
      version: 1,
      transferId,
      bytesReceived: 30 * chunkSize
    }));
    const ack = await ackPromise;
    assert.equal(ack.type, 'file:ack');

    // Complete 100 MB transfer
    const completePromise = nextMessage(wsB);
    wsA.send(JSON.stringify({
      type: 'file:complete',
      version: 1,
      transferId,
      fileHash: 'sha256_mock_100mb_encrypted_stream_hash',
      totalBytes
    }));
    const complete = await completePromise;
    assert.equal(complete.type, 'file:complete');

    wsB.removeListener('message', binaryHandler);
    wsA.close();
    wsB.close();
  });

  it('supports interrupted and resumed transfer protocol (file:resume, file:resume-ok)', async () => {
    const wsA = new WebSocket(wsUrl);
    const wsB = new WebSocket(wsUrl);

    await Promise.all([
      new Promise((res) => wsA.on('open', res)),
      new Promise((res) => wsB.on('open', res))
    ]);

    // Create & Join
    wsA.send(JSON.stringify({ type: 'room:create', version: 1, autoApprove: true }));
    const createMsg = await nextMessage(wsA);
    wsB.send(JSON.stringify({ type: 'room:join', version: 1, roomId: createMsg.roomId, joinToken: createMsg.joinToken }));
    await Promise.all([nextMessage(wsB), nextMessage(wsA)]);

    const transferId = `resume-tx-${Date.now()}`;

    // 1. Send file:resume from receiver proposing resume offset
    const resumePromise = nextMessage(wsA);
    wsB.send(JSON.stringify({
      type: 'file:resume',
      version: 1,
      transferId,
      offset: 32768,
      bytesReceived: 32768
    }));
    const receivedResume = await resumePromise;
    assert.equal(receivedResume.type, 'file:resume');
    assert.equal(receivedResume.offset, 32768);

    // 2. Sender responds with file:resume-ok
    const resumeOkPromise = nextMessage(wsB);
    wsA.send(JSON.stringify({
      type: 'file:resume-ok',
      version: 1,
      transferId,
      offset: 32768
    }));
    const receivedResumeOk = await resumeOkPromise;
    assert.equal(receivedResumeOk.type, 'file:resume-ok');
    assert.equal(receivedResumeOk.offset, 32768);

    wsA.close();
    wsB.close();
  });
});
