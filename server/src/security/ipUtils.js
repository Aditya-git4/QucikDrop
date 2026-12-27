import net from 'node:net';

/**
 * IP utility functions for secure client IP extraction behind trusted reverse proxies (e.g. Render).
 *
 * Rules:
 * 1. Trust exactly ONE proxy hop.
 * 2. In a single-hop setup, Render appends the remote client IP as the LAST entry in X-Forwarded-For.
 *    Any earlier entries can be spoofed by the client, so taking parts[parts.length - 1] is safe.
 * 3. Strip IPv6-mapped IPv4 prefixes (::ffff:).
 * 4. Fall back to socket remoteAddress when header is absent or invalid.
 * 5. Strict IP syntax validation: neutralizes unbounded cardinality attacks against RateLimiter caches.
 * 6. Provide maskIp for safe diagnostic logging without leaking full PII.
 */

/**
 * Check whether a string is a valid IPv4 or IPv6 address.
 * @param {string | undefined | null} ip
 * @returns {boolean}
 */
export function isValidIp(ip) {
  if (!ip || typeof ip !== 'string') return false;
  let cleaned = ip.trim();
  if (cleaned.startsWith('::ffff:')) {
    cleaned = cleaned.slice(7);
  }
  return net.isIP(cleaned) !== 0;
}

/**
 * Normalise IPv4 and IPv6 strings:
 * - Trims whitespace
 * - Strips ::ffff: prefix from IPv6-mapped IPv4 addresses (e.g. ::ffff:203.0.113.195 -> 203.0.113.195)
 * - Verifies that the resulting string is a syntactically valid IPv4 or IPv6 address.
 *   If not, safely falls back to '127.0.0.1' to prevent unbounded key cardinality in rate limiters.
 *
 * @param {string | undefined | null} ip
 * @returns {string}
 */
export function normalizeIp(ip) {
  if (!ip || typeof ip !== 'string') {
    return '127.0.0.1';
  }
  let cleaned = ip.trim();
  if (cleaned.startsWith('::ffff:')) {
    cleaned = cleaned.slice(7);
  }
  if (!cleaned || net.isIP(cleaned) === 0) {
    return '127.0.0.1';
  }
  return cleaned;
}

/**
 * Compute rate-limit and connection-accounting subnet key for an IP address.
 * For IPv4: returns normalized IPv4 string (e.g. '203.0.113.195').
 * For IPv6: normalizes and truncates to the standard /64 subscriber network prefix
 * (first 64 bits = 4 16-bit hex segments), formatted as 'xxxx:xxxx:xxxx:xxxx::/64'.
 * This prevents IPv6 rate-limit and connection-quota evasion via address cycling.
 *
 * @param {string | undefined | null} ip
 * @returns {string}
 */
export function getIpSubnetKey(ip) {
  const norm = normalizeIp(ip);
  if (net.isIP(norm) === 6) {
    let segments = [];
    if (norm.includes('::')) {
      const [left, right] = norm.split('::');
      const leftParts = left ? left.split(':') : [];
      const rightParts = right ? right.split(':') : [];
      const missing = 8 - (leftParts.length + rightParts.length);
      const middle = Array(missing > 0 ? missing : 0).fill('0');
      segments = [...leftParts, ...middle, ...rightParts];
    } else {
      segments = norm.split(':');
    }

    while (segments.length < 8) {
      segments.push('0');
    }

    const prefix = segments
      .slice(0, 4)
      .map((s) => s.padStart(4, '0').toLowerCase())
      .join(':');

    return `${prefix}::/64`;
  }

  return norm;
}

/**
 * Extract client IP trusting exactly ONE proxy hop.
 *
 * @param {import('http').IncomingMessage} req
 * @returns {string}
 */
export function getClientIp(req) {
  if (!req) return '127.0.0.1';

  const xff = req.headers && req.headers['x-forwarded-for'];
  if (xff && typeof xff === 'string') {
    const parts = xff.split(',').map((p) => p.trim()).filter(Boolean);
    if (parts.length > 0) {
      // With trust proxy = 1, the trusted reverse proxy appends the client IP as the last entry.
      // Earlier entries may be spoofed by untrusted clients.
      const trustedProxyAddedIp = parts[parts.length - 1];
      if (isValidIp(trustedProxyAddedIp)) {
        return normalizeIp(trustedProxyAddedIp);
      }
    }
  }

  // Fall back to socket address when X-Forwarded-For is absent or invalid
  return normalizeIp(req.socket?.remoteAddress);
}

/**
 * Mask the last octet (IPv4) or last segment (IPv6) of an IP for safe telemetry logging.
 * Example: 203.0.113.195 -> 203.0.113.xxx
 * Example: 2001:db8:85a3::8a2e:370:7334 -> 2001:db8:85a3::8a2e:370:xxxx
 *
 * @param {string} ip
 * @returns {string}
 */
export function maskIp(ip) {
  const norm = normalizeIp(ip);
  if (norm.includes('.')) {
    // IPv4: mask last octet
    const parts = norm.split('.');
    if (parts.length === 4) {
      return `${parts[0]}.${parts[1]}.${parts[2]}.xxx`;
    }
    return norm.replace(/\.\d+$/, '.xxx');
  }
  if (norm.includes(':')) {
    // IPv6: mask last colon segment
    const parts = norm.split(':');
    if (parts.length > 1) {
      parts[parts.length - 1] = 'xxxx';
      return parts.join(':');
    }
  }
  return 'xxx.xxx.xxx.xxx';
}
