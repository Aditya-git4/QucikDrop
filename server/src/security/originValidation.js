import { config } from '../config/config.js';

/**
 * Check if a hostname/IP is a local private network or loopback address.
 * Allows phones on the same Wi-Fi network to connect during development.
 * @param {string} host
 * @returns {boolean}
 */
function isLocalOrPrivateNetwork(host) {
  if (host === 'localhost' || host === '127.0.0.1') return true;

  // RFC 1918 private IPv4 ranges:
  // 10.0.0.0 - 10.255.255.255
  // 172.16.0.0 - 172.31.255.255
  // 192.168.0.0 - 192.168.255.255
  const ipv4Match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const [, a, b] = ipv4Match.map(Number);
    if (a === 10) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
  }

  return false;
}

/**
 * Check if the allowedOrigins list only consists of default localhost/loopback development origins.
 * When true, deployed production environments (Render, Fly, Railway, VPS) allow legitimate same-origin
 * requests from the host where the service is deployed.
 * @param {string[]} origins
 * @returns {boolean}
 */
function isOnlyDefaultLocalOrigins(origins) {
  if (!origins || origins.length === 0) return true;
  return origins.every((o) => {
    try {
      const url = new URL(o);
      return url.hostname === 'localhost' || url.hostname === '127.0.0.1';
    } catch {
      return false;
    }
  });
}

/**
 * Validate an HTTP/WebSocket Origin header.
 * @param {string | undefined} origin
 * @param {boolean} isProduction
 * @param {string[]} allowedOrigins
 * @param {string | null} [requestHost=null]
 * @returns {boolean}
 */
export function isOriginAllowed(
  origin,
  isProduction = config.isProduction,
  allowedOrigins = config.allowedOrigins,
  requestHost = null
) {
  // If no origin header is provided (e.g. non-browser client or same-origin in some environments):
  if (!origin) {
    return !isProduction; // In production, require Origin header for WebSocket connection
  }

  // 1. Exact match against allowed origins
  if (allowedOrigins && allowedOrigins.includes(origin)) {
    return true;
  }

  // 2. Same-origin match against the Host header of this deployed service.
  // Validate host syntax and ensure untrusted Host headers cannot spoof origins.
  if (requestHost && typeof requestHost === 'string') {
    const cleanHost = requestHost.trim();
    if (/^[a-zA-Z0-9.-]+(:\d+)?$/.test(cleanHost)) {
      const hasCustomOrigins = allowedOrigins && allowedOrigins.length > 0 && !isOnlyDefaultLocalOrigins(allowedOrigins);

      if (hasCustomOrigins) {
        // If the operator explicitly configured custom allowed origins (e.g. ['https://quickdrop.example.com']),
        // requestHost must match an allowed origin host.
        const isHostAllowed = allowedOrigins.some((ao) => {
          try {
            return new URL(ao).host === cleanHost;
          } catch {
            return false;
          }
        });
        if (isHostAllowed && (origin === `https://${cleanHost}` || origin === `http://${cleanHost}`)) {
          return true;
        }
      } else {
        // When running with default origins (or empty list), legitimate same-origin requests
        // from the deployed domain (e.g. quickdrop.onrender.com) are always permitted.
        if (origin === `https://${cleanHost}` || origin === `http://${cleanHost}`) {
          return true;
        }
      }
    }
  }

  // 3. In development, also permit local LAN origins (e.g. phone on same Wi-Fi)
  if (!isProduction) {
    try {
      const url = new URL(origin);
      if (isLocalOrPrivateNetwork(url.hostname)) {
        return true;
      }
    } catch {
      return false;
    }
  }

  return false;
}
