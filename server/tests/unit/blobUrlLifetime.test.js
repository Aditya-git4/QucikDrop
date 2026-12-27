import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { FileTransferManager } from '../../../client/src/services/fileTransfer.js';

describe('Blob URL Lifetime Policy', () => {
  const originalUrl = globalThis.URL;
  const originalWindow = globalThis.window;
  let revokedUrls;
  let createdUrls;
  let windowListeners;

  beforeEach(() => {
    revokedUrls = [];
    createdUrls = [];
    windowListeners = new Map();

    globalThis.URL = {
      createObjectURL: (blob) => {
        const u = `blob:http://localhost:5173/${Math.random().toString(36).slice(2)}`;
        createdUrls.push(u);
        return u;
      },
      revokeObjectURL: (url) => {
        revokedUrls.push(url);
      }
    };

    globalThis.window = {
      addEventListener: (evt, handler) => {
        if (!windowListeners.has(evt)) windowListeners.set(evt, []);
        windowListeners.get(evt).push(handler);
      },
      removeEventListener: (evt, handler) => {
        const list = windowListeners.get(evt);
        if (list) {
          const idx = list.indexOf(handler);
          if (idx !== -1) list.splice(idx, 1);
        }
      }
    };
  });

  afterEach(() => {
    globalThis.URL = originalUrl;
    globalThis.window = originalWindow;
  });

  it('keeps blob URLs alive across peer disconnect, minimize, and back-navigation', () => {
    const manager = new FileTransferManager(null, null);
    const blobUrl = 'blob:http://localhost:5173/mock-file-1';
    manager.createdBlobUrls.add(blobUrl);

    // 1. Peer disconnect event (transport drop)
    manager.handleTransportDisconnect('websocket', 'Peer disconnected');
    assert.equal(revokedUrls.length, 0, 'Must NOT revoke blob URLs on peer disconnect');
    assert.ok(manager.createdBlobUrls.has(blobUrl), 'Blob URL must remain available');

    // 2. Component effect cleanup / re-render / minimize (destroy with revokeBlobs=false)
    manager.destroy({ revokeBlobs: false });
    assert.equal(revokedUrls.length, 0, 'Must NOT revoke blob URLs on minimize or navigation re-render');
  });

  it('revokes blob URLs on explicit session end and fresh session start', () => {
    const manager = new FileTransferManager(null, null);
    const blobUrl = 'blob:http://localhost:5173/mock-file-2';
    manager.createdBlobUrls.add(blobUrl);

    // Explicit end session calls destroy({ revokeBlobs: true })
    manager.destroy({ revokeBlobs: true });
    assert.deepEqual(revokedUrls, [blobUrl], 'Must revoke blob URL on explicit session end');
    assert.equal(manager.createdBlobUrls.size, 0, 'Set must be cleared');
  });

  it('revokes blob URLs on page unload (beforeunload)', () => {
    const manager = new FileTransferManager(null, null);
    const blobUrl = 'blob:http://localhost:5173/mock-file-3';
    manager.createdBlobUrls.add(blobUrl);

    // Simulate page unload
    const unloadHandlers = windowListeners.get('beforeunload') || [];
    assert.ok(unloadHandlers.length > 0, 'Must register beforeunload listener');
    for (const h of unloadHandlers) h();

    assert.deepEqual(revokedUrls, [blobUrl], 'Must revoke blob URL on beforeunload');
  });
});
