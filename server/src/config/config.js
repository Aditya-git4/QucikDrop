import dotenv from 'dotenv';
dotenv.config();

export function isOnlyDefaultLocalOrigins(origins) {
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

function parseAllowedOrigins(originsString) {
  if (originsString && typeof originsString === 'string') {
    const list = originsString.split(',').map(s => s.trim()).filter(Boolean);
    if (list.length > 0) return list;
  }

  // If ALLOWED_ORIGINS is unset, check platform hosting environment variables
  const platformUrl = process.env.RENDER_EXTERNAL_URL ||
    process.env.PUBLIC_URL ||
    process.env.APP_URL ||
    (process.env.RENDER_EXTERNAL_HOSTNAME ? `https://${process.env.RENDER_EXTERNAL_HOSTNAME}` : null);

  if (platformUrl) {
    try {
      const u = new URL(platformUrl);
      return [`${u.protocol}//${u.host}`];
    } catch {
      // ignore invalid URL format and fall back
    }
  }

  // Development defaults
  return [
    'http://localhost:5173',
    'http://localhost:5000',
    'http://127.0.0.1:5173',
    'http://127.0.0.1:5000'
  ];
}

export const config = {
  port: parseInt(process.env.PORT || '5000', 10),
  host: process.env.HOST || '0.0.0.0',
  nodeEnv: process.env.NODE_ENV || 'development',
  isProduction: process.env.NODE_ENV === 'production',

  // Room lifecycle
  roomTtlMs: parseInt(process.env.ROOM_TTL_MS || '600000', 10), // 10 minutes default (waiting room)
  connectedRoomTtlMs: parseInt(process.env.CONNECTED_ROOM_TTL_MS || '1800000', 10), // 30 minutes for connected room
  maxRoomLifetimeMs: parseInt(process.env.MAX_ROOM_LIFETIME_MS || '7200000', 10), // 2 hours max lifetime
  roomReconnectGraceMs: parseInt(process.env.ROOM_RECONNECT_GRACE_MS || '60000', 10), // 60 seconds grace period (unconnected)
  connectedRoomReconnectGraceMs: parseInt(process.env.CONNECTED_ROOM_RECONNECT_GRACE_MS || '300000', 10), // 5 minutes grace period (connected)
  roomWarningLeadTimeMs: parseInt(process.env.ROOM_WARNING_LEAD_TIME_MS || '120000', 10), // 2 minutes before room expiry
  roomExtendDurationMs: parseInt(process.env.ROOM_EXTEND_DURATION_MS || '900000', 10), // 15 minutes extension
  maxRooms: parseInt(process.env.MAX_ROOMS || '100', 10),

  // Message & payload limits
  maxWsMessageBytes: parseInt(process.env.MAX_WS_MESSAGE_BYTES || '16384', 10), // 16 KiB text/JSON limit
  maxWsBinaryBytes: parseInt(process.env.MAX_WS_BINARY_BYTES || '32768', 10), // 32 KiB binary frame limit
  maxTextLength: parseInt(process.env.MAX_TEXT_LENGTH || '4096', 10), // 4096 chars

  // Security & origins
  allowedOrigins: parseAllowedOrigins(process.env.ALLOWED_ORIGINS),

  // Rate limiting
  rateLimitWindowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS || '60000', 10),
  rateLimitMaxRoomCreates: parseInt(process.env.RATE_LIMIT_MAX_ROOM_CREATES || '10', 10),
  rateLimitMaxJoins: parseInt(process.env.RATE_LIMIT_MAX_JOINS || '15', 10),
  rateLimitMaxMessages: parseInt(process.env.RATE_LIMIT_MAX_MESSAGES || '60', 10),
  rateLimitMaxRtc: parseInt(process.env.RATE_LIMIT_MAX_RTC || '120', 10),
  rateLimitMaxFileMessages: parseInt(process.env.RATE_LIMIT_MAX_FILE_MESSAGES || '600', 10),

  // Security controls
  requireJoinApproval: process.env.REQUIRE_JOIN_APPROVAL === 'true',

  // Relay safety & backpressure limits
  relayMaxBytesPerRoom: parseInt(process.env.RELAY_MAX_BYTES_PER_ROOM || (2 * 1024 * 1024 * 1024).toString(), 10), // 2 GiB
  relayMaxBytesPerIpPerDay: parseInt(process.env.RELAY_MAX_BYTES_PER_IP_PER_DAY || (5 * 1024 * 1024 * 1024).toString(), 10), // 5 GiB
  relayMaxConcurrentRelayRooms: parseInt(process.env.RELAY_MAX_CONCURRENT_RELAY_ROOMS || '20', 10),
  relayMaxBufferedAmount: parseInt(process.env.RELAY_MAX_BUFFERED_AMOUNT || (4 * 1024 * 1024).toString(), 10), // 4 MiB

  // Cloudflare Realtime TURN credentials
  turnKeyId: process.env.TURN_KEY_ID || '',
  turnApiToken: process.env.TURN_API_TOKEN || '',
};
