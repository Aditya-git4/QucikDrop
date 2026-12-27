import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { OpfsReceiveSession, isOpfsSupported, removeOpfsFile } from '../../../client/src/services/opfsReceiver.js';

function createMockWorker({ failOpen = false, failWrite = false } = {}) {
  const files = new Map();
  const removed = [];
  let seq = 1;

  const worker = {
    onmessage: null,
    onerror: null,
    postMessage(msg) {
      queueMicrotask(() => {
        if (msg.type === 'open') {
          if (failOpen) {
            worker.onmessage?.({ data: { type: 'error', requestId: msg.requestId, message: 'QuotaExceededError' } });
            return;
          }
          const fileKey = `tx_mock_${seq++}`;
          files.set(fileKey, []);
          worker.onmessage?.({ data: { type: 'opened', requestId: msg.requestId, fileKey } });
          return;
        }
        if (msg.type === 'write') {
          if (failWrite) {
            worker.onmessage?.({ data: { type: 'error', requestId: msg.requestId, message: 'Disk full' } });
            return;
          }
          const parts = files.get(msg.fileKey);
          if (!parts) {
            worker.onmessage?.({ data: { type: 'error', requestId: msg.requestId, message: 'OPFS_FILE_NOT_OPEN' } });
            return;
          }
          parts.push(new Uint8Array(msg.buffer));
          const bytesWritten = parts.reduce((sum, p) => sum + p.byteLength, 0);
          worker.onmessage?.({ data: { type: 'written', requestId: msg.requestId, fileKey: msg.fileKey, bytesWritten } });
          return;
        }
        if (msg.type === 'finalize') {
          const parts = files.get(msg.fileKey);
          if (!parts) {
            worker.onmessage?.({ data: { type: 'error', requestId: msg.requestId, message: 'OPFS_FILE_NOT_OPEN' } });
            return;
          }
          const blob = new Blob(parts, { type: msg.mimeType || 'application/octet-stream' });
          worker.onmessage?.({ data: { type: 'finalized', requestId: msg.requestId, fileKey: msg.fileKey, blob, size: blob.size } });
          return;
        }
        if (msg.type === 'remove') {
          files.delete(msg.fileKey);
          removed.push(msg.fileKey);
          worker.onmessage?.({ data: { type: 'removed', requestId: msg.requestId, fileKey: msg.fileKey } });
        }
      });
    },
    _files: files,
    _removed: removed
  };

  return worker;
}

describe('OPFS Web Worker Stream Receiver', () => {
  it('reports false for isOpfsSupported in Node (graceful fallback)', () => {
    assert.equal(isOpfsSupported(), false);
  });

  it('streams chunks in order (including early chunks before open) and produces exact Blob', async () => {
    const mockWorker = createMockWorker();
    const session = new OpfsReceiveSession('tx-1', { workerFactory: () => mockWorker });

    // Queue an early chunk before open() finishes
    const chunkA = new Uint8Array([1, 2, 3, 4]).buffer;
    const chunkB = new Uint8Array([5, 6, 7, 8, 9]).buffer;
    const chunkC = new Uint8Array([10, 11]).buffer;

    const openPromise = session.open();
    assert.equal(session.write(chunkA), true);
    const opened = await openPromise;
    assert.equal(opened, true);

    assert.equal(session.write(chunkB), true);
    assert.equal(session.write(chunkC), true);

    const result = await session.finalize('image/png');
    assert.ok(result, 'Finalize must return blob and fileKey');
    assert.equal(result.blob.type, 'image/png');
    assert.equal(result.blob.size, 11);

    const bytes = new Uint8Array(await result.blob.arrayBuffer());
    assert.deepEqual(Array.from(bytes), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);

    // Temp file should still exist until explicitly removed
    assert.equal(mockWorker._files.has(result.fileKey), true);
    await removeOpfsFile(result.fileKey, mockWorker);
    assert.equal(mockWorker._files.has(result.fileKey), false);
    assert.deepEqual(mockWorker._removed, [result.fileKey]);
  });

  it('falls back cleanly (returns false/null) when OPFS open fails', async () => {
    const mockWorker = createMockWorker({ failOpen: true });
    const session = new OpfsReceiveSession('tx-fail-open', { workerFactory: () => mockWorker });

    const opened = await session.open();
    assert.equal(opened, false);
    assert.equal(session.state, 'failed');
    assert.equal(session.write(new Uint8Array([1, 2]).buffer), false);
    assert.equal(await session.finalize('application/octet-stream'), null);
  });

  it('returns null from finalize if a write fails mid-stream', async () => {
    const mockWorker = createMockWorker({ failWrite: true });
    const session = new OpfsReceiveSession('tx-fail-write', { workerFactory: () => mockWorker });

    assert.equal(await session.open(), true);
    session.write(new Uint8Array([1, 2, 3]).buffer);
    const result = await session.finalize('application/octet-stream');
    assert.equal(result, null);
    assert.equal(session.state, 'failed');
  });

  it('deletes temp file immediately on abort', async () => {
    const mockWorker = createMockWorker();
    const session = new OpfsReceiveSession('tx-abort', { workerFactory: () => mockWorker });

    assert.equal(await session.open(), true);
    const key = session.fileKey;
    session.write(new Uint8Array([1, 2, 3]).buffer);
    await session.abort();

    assert.equal(session.state, 'aborted');
    assert.equal(mockWorker._files.has(key), false);
    assert.deepEqual(mockWorker._removed, [key]);
  });
});
