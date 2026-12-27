import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import express from 'express';
import { config, isOnlyDefaultLocalOrigins } from './config/config.js';
import { RoomManager } from './rooms/roomManager.js';
import { createSignalingServer } from './websocket/signalingServer.js';
import { getRelayBytesToday } from './websocket/relayLimiter.js';
import { getTurnHealthStatus } from './config/iceServers.js';

if (config.isProduction && isOnlyDefaultLocalOrigins(config.allowedOrigins)) {
  console.warn(
    '[SECURITY WARNING] NODE_ENV is set to production but ALLOWED_ORIGINS contains only localhost values. Cross-origin requests will be rejected. Set ALLOWED_ORIGINS (e.g. https://qucikdrop.onrender.com).'
  );
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const app = express();
export const roomManager = new RoomManager();

// Trust exactly 1 proxy hop behind Render's reverse proxy
app.set('trust proxy', 1);

// Enterprise security middleware headers
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Permissions-Policy', 'camera=(self), microphone=(self), geolocation=(), payment=(), usb=()');

  const reqHost = req.headers.host ? req.headers.host.trim() : '';
  const hasValidHost = reqHost && /^[a-zA-Z0-9.-]+(:\d+)?$/.test(reqHost);
  const proto = req.secure || req.headers['x-forwarded-proto'] === 'https' ? 'wss' : 'ws';
  const connectSrc = config.isProduction && hasValidHost
    ? `'self' blob: ${proto}://${reqHost}`
    : `'self' blob:${hasValidHost ? ` wss://${reqHost} ws://${reqHost}` : ''} wss: ws: https:`;

  res.setHeader(
    'Content-Security-Policy',
    `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; connect-src ${connectSrc}; font-src 'self' data:; worker-src 'self' blob:; manifest-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none';`
  );
  if (config.isProduction) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000');
  }
  next();
});

// JSON body parsing for API endpoints (if any)
app.use(express.json({ limit: '10kb' }));

// Health check endpoint (Section 3 & 13)
app.get('/health', (req, res) => {
  res.status(200).json({
    status: 'ok',
    uptime: Math.floor(process.uptime()),
    activeRooms: roomManager.rooms.size,
    turn: getTurnHealthStatus(),
    relayBytesToday: getRelayBytesToday(),
    timestamp: Date.now()
  });
});

// Serve frontend in production (or if client/dist exists)
const clientDistPath = path.resolve(__dirname, '../../client/dist');
if (fs.existsSync(clientDistPath)) {
  app.use(express.static(clientDistPath, {
    setHeaders: (res, filePath) => {
      // Never cache index.html or sw.js so redeploys and refreshes are never stale
      if (filePath.endsWith('index.html') || filePath.endsWith('sw.js')) {
        res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
        res.setHeader('Pragma', 'no-cache');
        res.setHeader('Expires', '0');
      } else if (/[\\/]assets[\\/]/.test(filePath)) {
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      }
    }
  }));

  // SPA fallback for HTML navigation routes
  // NEVER send index.html for missing static assets or files with extensions
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/ws') || req.path.startsWith('/health')) {
      return next();
    }
    // Return 404 for missing static assets to prevent script execution/syntax errors
    if (req.path.startsWith('/assets/') || path.extname(req.path)) {
      return res.status(404).type('text/plain').send('Asset not found');
    }
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.sendFile(path.join(clientDistPath, 'index.html'));
  });
}

export const server = http.createServer(app);
export const wss = createSignalingServer(server, roomManager);

// Graceful shutdown handling
let isShuttingDown = false;
export function gracefulShutdown(signal) {
  if (isShuttingDown) return;
  isShuttingDown = true;
  console.log(`Received ${signal}. Shutting down gracefully...`);

  // Teardown in-memory rooms
  roomManager.dispose();

  // Close WebSocket connections
  wss.close(() => {
    // Close HTTP server
    server.close(() => {
      console.log('QuickDrop server stopped.');
      process.exit(0);
    });
  });

  // Force exit after 5 seconds if not closed
  setTimeout(() => {
    console.error('Forcefully stopping server.');
    process.exit(1);
  }, 5000).unref();
}

process.on('SIGINT', () => gracefulShutdown('SIGINT'));
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));

// Only start listening if executed directly (not imported as a module in tests)
const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isDirectRun && process.env.NODE_ENV !== 'test') {
  server.listen(config.port, config.host, () => {
    console.log(`QuickDrop server listening on http://${config.host}:${config.port}`);
    console.log(`WebSocket endpoint available at ws://${config.host}:${config.port}/ws`);
    console.log(`Environment: ${config.nodeEnv}`);
  });
}
