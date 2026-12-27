/**
 * Main-thread client for the OPFS Web Worker stream receiver.
 * Keeps multi-GB received files off the JS heap while degrading cleanly to the
 * in-memory Blob receiver whenever OPFS or Web Workers are unavailable
 * (e.g. Node unit tests, older browsers, restricted private browsing).
 */

export const OPFS_MIN_FILE_SIZE = 1024 * 1024; // 1 MiB threshold (smaller files skip worker overhead)

let sharedWorker = null;
let sharedWorkerFailed = false;
let nextRequestId = 1;
const pendingRequests = new Map();

/**
 * Check whether OPFS + Web Worker streaming is available in this environment.
 * @returns {boolean}
 */
export function isOpfsSupported() {
  if (sharedWorkerFailed) return false;
  return (
    typeof Worker !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    Boolean(navigator.storage) &&
    typeof navigator.storage.getDirectory === 'function'
  );
}

function attachWorkerHandlers(worker) {
  worker.onmessage = (event) => {
    const msg = event.data || {};
    const pending = pendingRequests.get(msg.requestId);
    if (!pending) return;
    pendingRequests.delete(msg.requestId);

    if (msg.type === 'error') {
      pending.reject(new Error(msg.message || 'OPFS error'));
    } else {
      pending.resolve(msg);
    }
  };

  worker.onerror = (err) => {
    const error = new Error(err?.message || 'OPFS worker crashed');
    for (const [, pending] of pendingRequests.entries()) {
      pending.reject(error);
    }
    pendingRequests.clear();
    sharedWorker = null;
    sharedWorkerFailed = true;
  };
}

function getSharedWorker(workerFactory = null) {
  if (workerFactory) {
    const w = workerFactory();
    attachWorkerHandlers(w);
    return w;
  }
  if (!isOpfsSupported()) {
    throw new Error('OPFS_UNSUPPORTED');
  }
  if (!sharedWorker) {
    sharedWorker = new Worker(new URL('./opfsWorker.js', import.meta.url), { type: 'module' });
    attachWorkerHandlers(sharedWorker);
  }
  return sharedWorker;
}

function sendWorkerRequest(worker, message, transfer = []) {
  const requestId = `opfs_${nextRequestId++}`;
  return new Promise((resolve, reject) => {
    pendingRequests.set(requestId, { resolve, reject });
    try {
      worker.postMessage({ ...message, requestId }, transfer);
    } catch (err) {
      pendingRequests.delete(requestId);
      reject(err);
    }
  });
}

/**
 * Remove a previously finalized OPFS temp file (called when blob URLs are revoked).
 * @param {string} fileKey
 * @param {object} [workerOverride]
 */
export async function removeOpfsFile(fileKey, workerOverride = null) {
  if (!fileKey) return;
  const worker = workerOverride || sharedWorker;
  if (!worker) return;
  try {
    await sendWorkerRequest(worker, { type: 'remove', fileKey });
  } catch {
    // ignore cleanup failures
  }
}

/**
 * Clear any leftover temporary OPFS files from previous crashed sessions.
 */
export async function cleanupStaleOpfsFiles() {
  if (!isOpfsSupported()) return;
  try {
    const worker = getSharedWorker();
    await sendWorkerRequest(worker, { type: 'cleanupAll' });
  } catch {
    // ignore
  }
}

/**
 * Per-transfer streaming write session backed by the OPFS Web Worker.
 * Buffers early chunks until `open()` settles, then streams directly to disk
 * with zero-copy ArrayBuffer transfers. Falls back gracefully if OPFS fails.
 */
export class OpfsReceiveSession {
  /**
   * @param {string} transferId
   * @param {object} [options]
   * @param {() => Worker} [options.workerFactory] Optional factory for testing
   */
  constructor(transferId, options = {}) {
    this.transferId = transferId;
    this.workerFactory = options.workerFactory || null;
    this.worker = null;
    this.fileKey = null;
    this.state = 'idle'; // idle | opening | open | failed | finalized | aborted
    this.bytesWritten = 0;
    this.pendingWrites = [];
    this.openPromise = null;
    this.writeQueue = Promise.resolve();
    this.failedError = null;
  }

  /**
   * Start opening the OPFS temp file. Safe to call once.
   * @returns {Promise<boolean>} true if OPFS opened successfully, false if unavailable
   */
  open() {
    if (this.openPromise) return this.openPromise;
    this.state = 'opening';

    this.openPromise = (async () => {
      try {
        this.worker = getSharedWorker(this.workerFactory);
        const res = await sendWorkerRequest(this.worker, {
          type: 'open',
          transferId: this.transferId
        });

        if (this.state === 'aborted') {
          await removeOpfsFile(res.fileKey, this.worker);
          return false;
        }

        this.fileKey = res.fileKey;
        this.state = 'open';

        // Flush any chunks queued while opening
        const queued = this.pendingWrites;
        this.pendingWrites = [];
        for (const buf of queued) {
          this.enqueueWrite(buf);
        }
        return true;
      } catch (err) {
        this.failedError = err;
        this.state = 'failed';
        return false;
      }
    })();

    return this.openPromise;
  }

  enqueueWrite(buffer) {
    if (this.state !== 'open' || !this.worker || !this.fileKey) return;
    const copy = buffer instanceof ArrayBuffer ? buffer.slice(0) : buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength);
    this.writeQueue = this.writeQueue.then(async () => {
      if (this.state !== 'open' && this.state !== 'finalizing') return;
      try {
        const res = await sendWorkerRequest(
          this.worker,
          { type: 'write', fileKey: this.fileKey, buffer: copy },
          [copy]
        );
        this.bytesWritten = res.bytesWritten;
      } catch (err) {
        this.failedError = err;
        this.state = 'failed';
      }
    });
  }

  /**
   * Queue a chunk payload to be written to OPFS.
   * @param {ArrayBuffer} buffer
   */
  write(buffer) {
    if (this.state === 'failed' || this.state === 'aborted' || this.state === 'finalized') {
      return false;
    }
    if (this.state === 'open') {
      this.enqueueWrite(buffer);
      return true;
    }
    // Still opening: hold temporarily (cleared immediately after open resolves)
    this.pendingWrites.push(buffer);
    return true;
  }

  /**
   * Flush all pending writes and return a disk-backed Blob with the safe MIME type.
   * @param {string} mimeType
   * @returns {Promise<{ blob: Blob, fileKey: string } | null>}
   */
  async finalize(mimeType) {
    if (this.state === 'aborted' || this.state === 'failed') return null;

    if (this.openPromise) {
      const opened = await this.openPromise;
      if (!opened) return null;
    } else {
      return null;
    }

    this.state = 'finalizing';
    await this.writeQueue;

    if (this.state === 'failed' || !this.worker || !this.fileKey) {
      return null;
    }

    try {
      const res = await sendWorkerRequest(this.worker, {
        type: 'finalize',
        fileKey: this.fileKey,
        mimeType
      });
      this.state = 'finalized';
      return { blob: res.blob, fileKey: this.fileKey };
    } catch (err) {
      this.failedError = err;
      this.state = 'failed';
      return null;
    }
  }

  /**
   * Abort the session and remove its temporary OPFS file.
   */
  async abort() {
    if (this.state === 'aborted' || this.state === 'finalized') return;
    this.state = 'aborted';
    this.pendingWrites = [];
    const key = this.fileKey;
    this.fileKey = null;
    if (key && this.worker) {
      await removeOpfsFile(key, this.worker);
    }
  }
}
