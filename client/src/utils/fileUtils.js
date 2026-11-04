import JSZip from 'jszip';

// Windows DOS reserved device names
const WINDOWS_RESERVED_NAMES = /^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(\..*)?$/i;

// Dangerous MIME patterns that execute active scripts or markup in browser origins
const DANGEROUS_MIME_PATTERNS = [
  /^text\/html/i,
  /^application\/(x-)?(xhtml\+xml|xml)/i,
  /^text\/xml/i,
  /^application\/(x-)?(javascript|ecmascript)/i,
  /^text\/(javascript|ecmascript)/i,
  /^image\/svg\+xml/i,
  /^application\/(x-)?(msdownload|sh|csh|bat|cmd|x-msdos-program|x-executable)/i
];

// Dangerous file extensions associated with executable content or scripts
const DANGEROUS_EXTENSIONS = /\.(html?|xhtml|xht|svg|xml|js|mjs|cjs|vbs|exe|bat|cmd|msi|scr|sh|bash|ps1|hta|wsf)$/i;

/**
 * Sanitize a filename to prevent path traversal, control character injection,
 * right-to-left override spoofing, Windows reserved DOS device names, or filesystem errors.
 * Preserves the file extension and limits length to 100 characters.
 * @param {string} rawName
 * @returns {string}
 */
export function sanitizeFileName(rawName) {
  if (typeof rawName !== 'string' || !rawName.trim()) {
    return 'downloaded_file.bin';
  }

  // 1. Remove directory separators, traversal, ASCII control chars, and Unicode bidirectional override spoofing characters
  let clean = rawName
    .replace(/[/\\]/g, '_')
    .replace(/\.\.+/g, '.')
    .replace(/[\x00-\x1F\x7F\u200E-\u200F\u202A-\u202E\u2066-\u2069]/g, '')
    .trim();

  // 2. Strip trailing dots and spaces that bypass extension checks on Windows
  clean = clean.replace(/[\s.]+$/, '');

  if (!clean || clean === '.') {
    return 'downloaded_file.bin';
  }

  // 3. Neutralize Windows reserved device names (CON, PRN, AUX, NUL, COM1-9, LPT1-9)
  if (WINDOWS_RESERVED_NAMES.test(clean)) {
    clean = `_${clean}`;
  }

  // 4. Preserve extension while shortening long names to 100 chars
  if (clean.length > 100) {
    const extIndex = clean.lastIndexOf('.');
    if (extIndex > 0 && extIndex > clean.length - 15) {
      const ext = clean.slice(extIndex);
      const base = clean.slice(0, 100 - ext.length);
      clean = `${base}${ext}`;
    } else {
      clean = clean.slice(0, 100);
    }
  }

  return clean;
}

/**
 * Return a safe MIME type for client-side Blob creation.
 * Active executable markup/scripts (HTML, SVG, JavaScript, executables) are coerced to
 * 'application/octet-stream' to prevent same-origin DOM XSS when blob URLs are opened or navigated to.
 * Safe media (JPEG, PNG, WebP, GIF, audio/*, video/*, PDF, text/plain) are preserved.
 *
 * @param {string | undefined | null} declaredMimeType
 * @param {string} [fileName='']
 * @returns {string}
 */
export function getSafeBlobMimeType(declaredMimeType, fileName = '') {
  if (fileName && DANGEROUS_EXTENSIONS.test(fileName)) {
    return 'application/octet-stream';
  }

  if (typeof declaredMimeType === 'string' && declaredMimeType.trim()) {
    const trimmed = declaredMimeType.trim().toLowerCase();
    for (const pattern of DANGEROUS_MIME_PATTERNS) {
      if (pattern.test(trimmed)) {
        return 'application/octet-stream';
      }
    }
    return declaredMimeType.trim();
  }

  return 'application/octet-stream';
}

/**
 * Trigger an automatic or manual file download in the browser.
 * @param {Blob | string} fileOrUrl - Blob object or object URL
 * @param {string} fileName
 */
export function triggerDownload(fileOrUrl, fileName) {
  if (typeof window === 'undefined') return;

  const url = typeof fileOrUrl === 'string' ? fileOrUrl : URL.createObjectURL(fileOrUrl);
  const safeName = sanitizeFileName(fileName);

  const a = document.createElement('a');
  a.href = url;
  a.download = safeName;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);

  // If a Blob was passed, revoke the object URL after 1 minute
  if (typeof fileOrUrl !== 'string') {
    setTimeout(() => {
      URL.revokeObjectURL(url);
    }, 60000);
  }
}

/**
 * Check if a file is an image based on MIME type or extension.
 */
export function isImageMime(mimeType, fileName = '') {
  if (mimeType && mimeType.startsWith('image/')) return true;
  return /\.(jpe?g|png|gif|webp|svg|bmp|ico)$/i.test(fileName);
}

/**
 * Check if a file is a video based on MIME type or extension.
 */
export function isVideoMime(mimeType, fileName = '') {
  if (mimeType && mimeType.startsWith('video/')) return true;
  return /\.(mp4|webm|ogg|mov)$/i.test(fileName);
}

/**
 * Check if a file is audio based on MIME type or extension.
 */
export function isAudioMime(mimeType, fileName = '') {
  if (mimeType && mimeType.startsWith('audio/')) return true;
  return /\.(mp3|wav|ogg|aac|m4a|flac)$/i.test(fileName);
}

/**
 * Recursively extract files from a WebKit directory entry or flat file list.
 * Supports dropping whole folders.
 * @param {DataTransfer} dataTransfer
 * @returns {Promise<File[]>}
 */
export async function extractFilesFromDataTransfer(dataTransfer) {
  if (!dataTransfer) return [];

  const items = dataTransfer.items;
  if (!items || items.length === 0) {
    return Array.from(dataTransfer.files || []);
  }

  const filePromises = [];

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (typeof item.webkitGetAsEntry === 'function') {
      const entry = item.webkitGetAsEntry();
      if (entry) {
        filePromises.push(traverseEntry(entry, ''));
        continue;
      }
    }

    const file = item.getAsFile?.();
    if (file) {
      filePromises.push(Promise.resolve([file]));
    }
  }

  const results = await Promise.all(filePromises);
  return results.flat();
}

/**
 * Helper to recursively traverse DirectoryEntry and FileEntry.
 */
async function traverseEntry(entry, currentPath) {
  if (entry.isFile) {
    return new Promise((resolve) => {
      entry.file((file) => {
        // Tag with relative path if inside a dropped folder
        const relativePath = currentPath ? `${currentPath}/${file.name}` : file.name;
        Object.defineProperty(file, 'relativePath', {
          value: relativePath,
          writable: false
        });
        resolve([file]);
      }, () => resolve([]));
    });
  }

  if (entry.isDirectory) {
    const dirReader = entry.createReader();
    const dirPath = currentPath ? `${currentPath}/${entry.name}` : entry.name;
    const entries = await readAllEntries(dirReader);
    const nested = await Promise.all(entries.map((child) => traverseEntry(child, dirPath)));
    return nested.flat();
  }

  return [];
}

/**
 * Read all entries in a directory reader (handles batching in Chrome).
 */
function readAllEntries(dirReader) {
  const allEntries = [];

  function readBatch(resolve) {
    dirReader.readEntries((entries) => {
      if (entries.length === 0) {
        resolve(allEntries);
      } else {
        allEntries.push(...entries);
        readBatch(resolve);
      }
    }, () => resolve(allEntries));
  }

  return new Promise((resolve) => readBatch(resolve));
}

/**
 * Extract files from clipboard data event, handling both .files and .items (for screenshot bitmaps).
 * @param {DataTransfer | null} clipboardData
 * @returns {File[]}
 */
export function extractFilesFromClipboard(clipboardData) {
  if (!clipboardData) return [];
  const files = [];

  // Check files collection first
  if (clipboardData.files && clipboardData.files.length > 0) {
    for (let i = 0; i < clipboardData.files.length; i++) {
      files.push(clipboardData.files[i]);
    }
  }

  // Fallback to items collection for screenshot images / bitmap transfers
  if (files.length === 0 && clipboardData.items) {
    for (let i = 0; i < clipboardData.items.length; i++) {
      const item = clipboardData.items[i];
      if (item.kind === 'file') {
        const file = item.getAsFile?.();
        if (file) {
          files.push(file);
        }
      }
    }
  }

  return files;
}

/**
 * Read device clipboard via navigator.clipboard API (works on modern desktop and mobile browsers).
 * @returns {Promise<{ files: File[], text: string | null }>}
 */
export async function readDeviceClipboard() {
  const result = { files: [], text: null };

  if (typeof navigator === 'undefined' || !navigator.clipboard) {
    throw new Error('Clipboard API is not available on this browser or context.');
  }

  // 1. Try navigator.clipboard.read() to read images or rich blobs
  if (typeof navigator.clipboard.read === 'function') {
    try {
      const items = await navigator.clipboard.read();
      for (const item of items) {
        for (const type of item.types) {
          if (type.startsWith('image/') || type === 'application/pdf') {
            const blob = await item.getType(type);
            const ext = type.split('/')[1]?.replace('+xml', '') || 'png';
            const file = new File([blob], `clipboard-${Date.now()}.${ext}`, { type });
            result.files.push(file);
          }
        }
      }
    } catch {
      // Permission denied or format not available, fallback to readText
    }
  }

  // 2. If no files found, read text
  if (result.files.length === 0 && typeof navigator.clipboard.readText === 'function') {
    try {
      const text = await navigator.clipboard.readText();
      if (text && text.trim()) {
        result.text = text.trim();
      }
    } catch {
      // Ignore or fall through
    }
  }

  return result;
}

/**
 * Bundle multiple completed file transfers into a single ZIP archive and trigger instant download.
 * Sanitizes archive name and automatically deduplicates duplicate filenames in the batch.
 * @param {Array<{ fileName: string, downloadUrl: string }>} fileList
 * @param {string} [archiveName]
 * @param {(percent: number) => void} [onProgress]
 */
export async function downloadAllAsZip(
  fileList,
  archiveName = `QuickDrop-Archive-${Date.now()}.zip`,
  onProgress = null
) {
  if (!fileList || fileList.length === 0) return;

  const zip = new JSZip();
  const usedNames = new Set();

  for (let i = 0; i < fileList.length; i++) {
    const item = fileList[i];
    try {
      const response = await fetch(item.downloadUrl);
      const blob = await response.blob();
      let safeName = sanitizeFileName(item.fileName || `file-${i + 1}`);

      // Deduplicate filenames inside the archive to prevent silent overwriting
      const lower = safeName.toLowerCase();
      if (usedNames.has(lower)) {
        const extIndex = safeName.lastIndexOf('.');
        const base = extIndex > 0 ? safeName.slice(0, extIndex) : safeName;
        const ext = extIndex > 0 ? safeName.slice(extIndex) : '';
        let counter = 1;
        let candidate = `${base} (${counter})${ext}`;
        while (usedNames.has(candidate.toLowerCase())) {
          counter++;
          candidate = `${base} (${counter})${ext}`;
        }
        safeName = candidate;
      }
      usedNames.add(safeName.toLowerCase());

      zip.file(safeName, blob);
    } catch (err) {
      console.error(`Failed to pack file "${item.fileName}" into ZIP:`, err);
    }
  }

  const zipBlob = await zip.generateAsync(
    { type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 6 } },
    (metadata) => {
      if (onProgress && typeof onProgress === 'function') {
        onProgress(Math.round(metadata.percent));
      }
    }
  );

  const safeArchiveName = sanitizeFileName(
    typeof archiveName === 'string' && archiveName.endsWith('.zip')
      ? archiveName
      : `${archiveName || 'QuickDrop-Archive'}.zip`
  );

  triggerDownload(zipBlob, safeArchiveName);
}
