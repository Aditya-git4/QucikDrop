/**
 * Dedicated Web Worker for streaming received file chunks directly to the
 * Origin Private File System (OPFS), keeping JS heap flat for multi-GB files.
 *
 * Uses fast synchronous access handles (createSyncAccessHandle) when supported,
 * with automatic fallback to async FileSystemWritableFileStream (createWritable).
 */

const DIR_NAME = 'quickdrop-transfers';

/** @type {Map<string, { fileName: string, dirHandle: any, fileHandle: any, syncHandle: any, writable: any, offset: number, aborted: boolean }>} */
const activeFiles = new Map();

function sanitizeWorkerFileName(rawName) {
  const safe = String(rawName || 'file.bin')
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .slice(0, 80);
  return safe || 'file.bin';
}

async function getTransfersDir() {
  const root = await navigator.storage.getDirectory();
  return root.getDirectoryHandle(DIR_NAME, { create: true });
}

async function closeAndRemove(entry) {
  if (!entry) return;
  try {
    if (entry.syncHandle) {
      entry.syncHandle.flush();
      entry.syncHandle.close();
      entry.syncHandle = null;
    }
  } catch {
    // ignore
  }
  try {
    if (entry.writable) {
      await entry.writable.abort();
      entry.writable = null;
    }
  } catch {
    // ignore
  }
  try {
    if (entry.dirHandle && entry.fileName) {
      await entry.dirHandle.removeEntry(entry.fileName);
    }
  } catch {
    // ignore (already deleted)
  }
}

async function handleOpen({ requestId, transferId }) {
  const dirHandle = await getTransfersDir();
  const safeKey = `tx_${sanitizeWorkerFileName(transferId)}_${Date.now().toString(36)}`;
  const fileHandle = await dirHandle.getFileHandle(safeKey, { create: true });

  let syncHandle = null;
  let writable = null;

  if (typeof fileHandle.createSyncAccessHandle === 'function') {
    try {
      syncHandle = await fileHandle.createSyncAccessHandle();
      syncHandle.truncate(0);
    } catch {
      syncHandle = null;
    }
  }

  if (!syncHandle) {
    if (typeof fileHandle.createWritable === 'function') {
      writable = await fileHandle.createWritable();
    } else {
      await dirHandle.removeEntry(safeKey).catch(() => {});
      throw new Error('OPFS_WRITABLE_UNAVAILABLE');
    }
  }

  activeFiles.set(safeKey, {
    fileName: safeKey,
    dirHandle,
    fileHandle,
    syncHandle,
    writable,
    offset: 0,
    aborted: false
  });

  self.postMessage({ type: 'opened', requestId, fileKey: safeKey });
}

async function handleWrite({ requestId, fileKey, buffer }) {
  const entry = activeFiles.get(fileKey);
  if (!entry || entry.aborted) {
    throw new Error('OPFS_FILE_NOT_OPEN');
  }

  const view = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  if (entry.syncHandle) {
    const written = entry.syncHandle.write(view, { at: entry.offset });
    entry.offset += written;
  } else if (entry.writable) {
    await entry.writable.write(view);
    entry.offset += view.byteLength;
  }

  self.postMessage({ type: 'written', requestId, fileKey, bytesWritten: entry.offset });
}

async function handleFinalize({ requestId, fileKey, mimeType }) {
  const entry = activeFiles.get(fileKey);
  if (!entry || entry.aborted) {
    throw new Error('OPFS_FILE_NOT_OPEN');
  }

  if (entry.syncHandle) {
    entry.syncHandle.flush();
    entry.syncHandle.close();
    entry.syncHandle = null;
  } else if (entry.writable) {
    await entry.writable.close();
    entry.writable = null;
  }

  const rawFile = await entry.fileHandle.getFile();
  const safeMime = typeof mimeType === 'string' && mimeType ? mimeType : 'application/octet-stream';
  const blob = rawFile.slice(0, rawFile.size, safeMime);

  // Keep entry metadata for later explicit deletion via removeFile/cleanupAll
  entry.fileHandle = null;

  self.postMessage({ type: 'finalized', requestId, fileKey, blob, size: rawFile.size });
}

async function handleRemove({ requestId, fileKey }) {
  const entry = activeFiles.get(fileKey);
  if (entry) {
    entry.aborted = true;
    activeFiles.delete(fileKey);
    await closeAndRemove(entry);
  }
  if (requestId) {
    self.postMessage({ type: 'removed', requestId, fileKey });
  }
}

async function handleCleanupAll({ requestId }) {
  for (const [, entry] of activeFiles.entries()) {
    entry.aborted = true;
    await closeAndRemove(entry);
  }
  activeFiles.clear();

  try {
    const dirHandle = await getTransfersDir();
    if (typeof dirHandle.keys === 'function') {
      const names = [];
      for await (const name of dirHandle.keys()) {
        names.push(name);
      }
      for (const name of names) {
        await dirHandle.removeEntry(name).catch(() => {});
      }
    }
  } catch {
    // ignore
  }

  if (requestId) {
    self.postMessage({ type: 'cleaned', requestId });
  }
}

// Strict FIFO message queue so writes never reorder against open/finalize/remove
let queue = Promise.resolve();

self.onmessage = (event) => {
  const msg = event.data || {};
  queue = queue
    .then(async () => {
      switch (msg.type) {
        case 'open':
          await handleOpen(msg);
          break;
        case 'write':
          await handleWrite(msg);
          break;
        case 'finalize':
          await handleFinalize(msg);
          break;
        case 'remove':
          await handleRemove(msg);
          break;
        case 'cleanupAll':
          await handleCleanupAll(msg);
          break;
        default:
          break;
      }
    })
    .catch((err) => {
      if (msg.requestId) {
        self.postMessage({
          type: 'error',
          requestId: msg.requestId,
          fileKey: msg.fileKey,
          message: err?.message || 'OPFS worker error'
        });
      }
    });
};
