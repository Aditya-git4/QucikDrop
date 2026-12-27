import { config } from '../config/config.js';

export const ErrorCodes = {
  INVALID_PAYLOAD: 'INVALID_PAYLOAD',
  INVALID_VERSION: 'INVALID_VERSION',
  UNKNOWN_TYPE: 'UNKNOWN_TYPE',
  INVALID_MESSAGE: 'INVALID_MESSAGE',
  INVALID_ROOM: 'INVALID_ROOM',
  INVALID_TOKEN: 'INVALID_TOKEN',
  INVALID_REJOIN: 'INVALID_REJOIN',
  ROOM_EXPIRED: 'ROOM_EXPIRED',
  ROOM_FULL: 'ROOM_FULL',
  TOKEN_USED: 'TOKEN_USED',
  NOT_AUTHORIZED: 'NOT_AUTHORIZED',
  RATE_LIMITED: 'RATE_LIMITED',
  ROOM_CAPACITY_EXCEEDED: 'ROOM_CAPACITY_EXCEEDED',
  INTERNAL_ERROR: 'INTERNAL_ERROR',
  PEER_UNAVAILABLE: 'PEER_UNAVAILABLE',
  PEER_SLOW: 'PEER_SLOW',
  RELAY_LIMIT_REACHED: 'RELAY_LIMIT_REACHED',
  PIN_REQUIRED: 'PIN_REQUIRED',
  INVALID_PIN: 'INVALID_PIN',
  JOIN_DENIED: 'JOIN_DENIED',
  TOO_MANY_ATTEMPTS: 'TOO_MANY_ATTEMPTS',
  SESSION_MOVED_ON: 'SESSION_MOVED_ON',
  REJOIN_LOCKED: 'REJOIN_LOCKED'
};

/**
 * Check recursively for prototype pollution keys (__proto__, constructor, prototype).
 * @param {any} obj
 * @param {number} depth
 * @returns {boolean}
 */
export function hasDisallowedPrototypeKeys(obj, depth = 0) {
  if (depth > 8 || !obj || typeof obj !== 'object') return false;
  const keys = Object.keys(obj);
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    if (k === '__proto__' || k === 'constructor' || k === 'prototype') {
      return true;
    }
    const val = obj[k];
    if (val && typeof val === 'object') {
      if (hasDisallowedPrototypeKeys(val, depth + 1)) return true;
    }
  }
  return false;
}

/**
 * Validate incoming raw message payload and parse JSON.
 * @param {import('ws').RawData} rawData
 * @param {boolean} isBinary
 * @returns {{ error?: { code: string, message: string }, data?: any }}
 */
export function parseAndValidateRawMessage(rawData, isBinary) {
  if (isBinary) {
    return {
      error: {
        code: ErrorCodes.INVALID_PAYLOAD,
        message: 'Binary messages are not permitted on the signaling server'
      }
    };
  }

  const length = typeof rawData === 'string' ? Buffer.byteLength(rawData) : rawData.length;
  if (length > config.maxWsMessageBytes) {
    return {
      error: {
        code: ErrorCodes.INVALID_PAYLOAD,
        message: `Message exceeds maximum allowed size of ${config.maxWsMessageBytes} bytes`
      }
    };
  }

  let parsed;
  try {
    parsed = JSON.parse(rawData.toString('utf8'));
  } catch {
    return {
      error: {
        code: ErrorCodes.INVALID_MESSAGE,
        message: 'Malformed JSON payload'
      }
    };
  }

  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return {
      error: {
        code: ErrorCodes.INVALID_MESSAGE,
        message: 'Message must be a JSON object'
      }
    };
  }

  // Prototype pollution mitigation: reject payloads with __proto__, constructor, or prototype properties
  if (hasDisallowedPrototypeKeys(parsed)) {
    return {
      error: {
        code: ErrorCodes.INVALID_PAYLOAD,
        message: 'Payload contains disallowed prototype properties'
      }
    };
  }

  if (parsed.version !== 1) {
    return {
      error: {
        code: ErrorCodes.INVALID_VERSION,
        message: 'Protocol version must be 1'
      }
    };
  }

  if (typeof parsed.type !== 'string' || !parsed.type) {
    return {
      error: {
        code: ErrorCodes.INVALID_MESSAGE,
        message: 'Message type must be a non-empty string'
      }
    };
  }

  return { data: parsed };
}

/**
 * Validate create room message schema.
 * @param {any} msg
 * @returns {string | null} error message if invalid, null if valid
 */
export function validateCreateRoom(msg) {
  if (msg.deviceName !== undefined && typeof msg.deviceName !== 'string') {
    return 'deviceName must be a string';
  }
  if (msg.requirePin !== undefined && typeof msg.requirePin !== 'boolean') {
    return 'requirePin must be a boolean';
  }
  if (msg.pin !== undefined && (typeof msg.pin !== 'string' || !/^\d{4}$/.test(msg.pin.trim()))) {
    return 'pin must be a 4-digit string';
  }
  if (msg.autoApprove !== undefined && typeof msg.autoApprove !== 'boolean') {
    return 'autoApprove must be a boolean';
  }
  return null;
}

/**
 * Validate join room message schema.
 * @param {any} msg
 * @returns {string | null}
 */
export function validateJoinRoom(msg) {
  if (typeof msg.roomId !== 'string' || !msg.roomId || msg.roomId.length > 64) {
    return 'roomId must be a non-empty string (max 64 chars)';
  }
  if (typeof msg.joinToken !== 'string' || !msg.joinToken || msg.joinToken.length > 128) {
    return 'joinToken must be a non-empty string (max 128 chars)';
  }
  if (msg.deviceName !== undefined && typeof msg.deviceName !== 'string') {
    return 'deviceName must be a string';
  }
  if (msg.pin !== undefined && typeof msg.pin !== 'string') {
    return 'pin must be a string';
  }
  return null;
}

/**
 * Validate peer:join-approve message schema.
 * @param {any} msg
 * @returns {string | null}
 */
export function validateJoinApprove(msg) {
  if (typeof msg.requestId !== 'string' || !msg.requestId || msg.requestId.length > 64) {
    return 'requestId must be a non-empty string (max 64 chars)';
  }
  if (msg.autoApprove !== undefined && typeof msg.autoApprove !== 'boolean') {
    return 'autoApprove must be a boolean';
  }
  return null;
}

/**
 * Validate peer:join-deny message schema.
 * @param {any} msg
 * @returns {string | null}
 */
export function validateJoinDeny(msg) {
  if (typeof msg.requestId !== 'string' || !msg.requestId || msg.requestId.length > 64) {
    return 'requestId must be a non-empty string (max 64 chars)';
  }
  return null;
}

/**
 * Validate room:cancel-join message schema.
 * @param {any} msg
 * @returns {string | null}
 */
export function validateCancelJoin(msg) {
  if (typeof msg.requestId !== 'string' || !msg.requestId || msg.requestId.length > 64) {
    return 'requestId must be a non-empty string (max 64 chars)';
  }
  return null;
}

/**
 * Validate rejoin room message schema.
 * @param {any} msg
 * @returns {string | null}
 */
export function validateRejoinRoom(msg) {
  if (typeof msg.roomId !== 'string' || !msg.roomId || msg.roomId.length > 64) {
    return 'roomId must be a non-empty string (max 64 chars)';
  }
  if (typeof msg.peerId !== 'string' || !msg.peerId || msg.peerId.length > 64) {
    return 'peerId must be a non-empty string (max 64 chars)';
  }
  if (typeof msg.peerSecret !== 'string' || !msg.peerSecret || msg.peerSecret.length > 128) {
    return 'peerSecret must be a non-empty string (max 128 chars)';
  }
  if (msg.deviceName !== undefined && typeof msg.deviceName !== 'string') {
    return 'deviceName must be a string';
  }
  return null;
}

/**
 * Validate text message schema.
 * @param {any} msg
 * @returns {string | null}
 */
export function validateTextMessage(msg) {
  if (typeof msg.text !== 'string' || !msg.text) {
    return 'text must be a non-empty string';
  }
  if (msg.text.length > config.maxTextLength) {
    return `text exceeds maximum length of ${config.maxTextLength} characters`;
  }
  if (msg.clientMessageId !== undefined && typeof msg.clientMessageId !== 'string') {
    return 'clientMessageId must be a string';
  }
  return null;
}

/**
 * Validate WebRTC signaling message schema (offer, answer, ice-candidate).
 * @param {any} msg
 * @param {string} type
 * @returns {string | null}
 */
export function validateRtcMessage(msg, type) {
  if (!msg.payload || typeof msg.payload !== 'object' || Array.isArray(msg.payload)) {
    return 'payload must be a valid object';
  }

  if (type === 'rtc:offer' || type === 'rtc:answer') {
    if (typeof msg.payload.sdp !== 'string' || !msg.payload.sdp) {
      return 'payload.sdp must be a non-empty string';
    }
    if (msg.payload.sdp.length > 16384) {
      return 'payload.sdp exceeds maximum length of 16384 characters';
    }
    if (msg.payload.type !== undefined && typeof msg.payload.type !== 'string') {
      return 'payload.type must be a string';
    }
    return null;
  }

  if (type === 'rtc:ice-candidate') {
    // End of candidates may send empty/null candidate
    if (msg.payload.candidate !== null && msg.payload.candidate !== undefined) {
      if (typeof msg.payload.candidate !== 'string') {
        return 'payload.candidate must be a string or null';
      }
      if (msg.payload.candidate.length > 4096) {
        return 'payload.candidate exceeds maximum length of 4096 characters';
      }
    }
    if (msg.payload.sdpMid !== undefined && msg.payload.sdpMid !== null && typeof msg.payload.sdpMid !== 'string') {
      return 'payload.sdpMid must be a string or null';
    }
    if (msg.payload.sdpMLineIndex !== undefined && msg.payload.sdpMLineIndex !== null && typeof msg.payload.sdpMLineIndex !== 'number') {
      return 'payload.sdpMLineIndex must be a number or null';
    }
    return null;
  }

  return null;
}

/**
 * Validate file transfer control protocol message schema (file:start, file:ready, file:complete, file:cancel, file:ack).
 * @param {any} msg
 * @param {string} type
 * @returns {string | null} error string if invalid, null if valid
 */
export function validateFileMessage(msg, type) {
  if (typeof msg.transferId !== 'string' || !msg.transferId || msg.transferId.length > 64) {
    return 'transferId must be a non-empty string (max 64 chars)';
  }
  if (msg.streamId !== undefined && (typeof msg.streamId !== 'number' || !Number.isInteger(msg.streamId) || msg.streamId < 0 || msg.streamId > 0xFFFFFFFF)) {
    return 'streamId must be an unsigned 32-bit integer';
  }

  if (type === 'file:start') {
    // If end-to-end encrypted metadata envelope is present (used in relay mode)
    if (msg.envelope !== undefined) {
      if (typeof msg.envelope !== 'string' || !msg.envelope || msg.envelope.length > 4096) {
        return 'envelope must be a non-empty string (max 4096 chars)';
      }
      if (msg.fileName !== undefined && (typeof msg.fileName !== 'string' || msg.fileName.length > 255)) {
        return 'fileName must be a string (max 255 chars)';
      }
      if (msg.fileSize !== undefined && (typeof msg.fileSize !== 'number' || !Number.isSafeInteger(msg.fileSize) || msg.fileSize < 0)) {
        return 'fileSize must be a non-negative integer';
      }
    } else {
      if (typeof msg.fileName !== 'string' || !msg.fileName || msg.fileName.length > 255) {
        return 'fileName must be a non-empty string (max 255 chars)';
      }
      if (typeof msg.fileSize !== 'number' || !Number.isSafeInteger(msg.fileSize) || msg.fileSize < 0) {
        return 'fileSize must be a non-negative integer';
      }
    }
    if (msg.mimeType !== undefined && (typeof msg.mimeType !== 'string' || msg.mimeType.length > 128)) {
      return 'mimeType must be a string (max 128 chars)';
    }
    if (msg.chunkSize !== undefined && (typeof msg.chunkSize !== 'number' || msg.chunkSize < 256 || msg.chunkSize > 65536)) {
      return 'chunkSize must be a number between 256 and 65536';
    }
    if (msg.totalChunks !== undefined && (typeof msg.totalChunks !== 'number' || !Number.isInteger(msg.totalChunks) || msg.totalChunks < 0)) {
      return 'totalChunks must be a non-negative integer';
    }
    if (msg.transport !== undefined && msg.transport !== 'webrtc-dc' && msg.transport !== 'websocket') {
      return 'transport must be webrtc-dc or websocket';
    }
    return null;
  }

  if (type === 'file:ready') {
    if (msg.chunkSize !== undefined && (typeof msg.chunkSize !== 'number' || msg.chunkSize < 256 || msg.chunkSize > 65536)) {
      return 'chunkSize must be a number between 256 and 65536';
    }
    return null;
  }

  if (type === 'file:complete') {
    if (typeof msg.fileHash !== 'string' || !msg.fileHash || msg.fileHash.length > 128) {
      return 'fileHash must be a non-empty string (max 128 chars)';
    }
    if (msg.totalBytes !== undefined && (typeof msg.totalBytes !== 'number' || !Number.isSafeInteger(msg.totalBytes) || msg.totalBytes < 0)) {
      return 'totalBytes must be a non-negative integer';
    }
    return null;
  }

  if (type === 'file:cancel') {
    if (msg.reason !== undefined && (typeof msg.reason !== 'string' || msg.reason.length > 256)) {
      return 'reason must be a string (max 256 chars)';
    }
    return null;
  }

  if (type === 'file:ack') {
    if (typeof msg.bytesReceived !== 'number' || !Number.isSafeInteger(msg.bytesReceived) || msg.bytesReceived < 0) {
      return 'bytesReceived must be a non-negative integer';
    }
    return null;
  }

  if (type === 'file:resume') {
    if (msg.offset !== undefined && (typeof msg.offset !== 'number' || !Number.isSafeInteger(msg.offset) || msg.offset < 0)) {
      return 'offset must be a non-negative integer';
    }
    if (msg.bytesReceived !== undefined && (typeof msg.bytesReceived !== 'number' || !Number.isSafeInteger(msg.bytesReceived) || msg.bytesReceived < 0)) {
      return 'bytesReceived must be a non-negative integer';
    }
    return null;
  }

  if (type === 'file:resume-ok') {
    if (msg.offset !== undefined && (typeof msg.offset !== 'number' || !Number.isSafeInteger(msg.offset) || msg.offset < 0)) {
      return 'offset must be a non-negative integer';
    }
    if (msg.bytesReceived !== undefined && (typeof msg.bytesReceived !== 'number' || !Number.isSafeInteger(msg.bytesReceived) || msg.bytesReceived < 0)) {
      return 'bytesReceived must be a non-negative integer';
    }
    return null;
  }

  if (type === 'file:resume-none') {
    if (msg.reason !== undefined && (typeof msg.reason !== 'string' || msg.reason.length > 256)) {
      return 'reason must be a string (max 256 chars)';
    }
    return null;
  }

  return null;
}
