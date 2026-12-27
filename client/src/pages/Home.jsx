import React, { useState, useCallback } from 'react';
import { getDeviceDefaultName } from '../utils/roomUtils.js';
import { isValidRoomId, isValidJoinToken } from '../utils/validateInput.js';
import { PhoneChatDemo } from '../components/motion/PhoneChatDemo.jsx';
import { QrScannerModal } from '../components/QrScannerModal.jsx';
import {
  ArrowRight,
  ArrowUpRight,
  Camera,
  CheckCircle2,
  Link2,
  Lock,
  Monitor,
  RefreshCw,
  Share2,
  ShieldCheck,
  Smartphone,
  Terminal,
  X,
  Zap
} from 'lucide-react';
import './home.css';

/**
 * Clean, flat editorial landing page for QuickDrop.
 * Preserves all existing props and room-creation/join behavior.
 */
export function Home({
  onCreateRoom,
  onJoinRoom,
  isConnecting,
  isSessionLive = false,
  onReturnToSession = null
}) {
  const [deviceName, setDeviceName] = useState(() => {
    try {
      const saved = localStorage.getItem('quickdrop:deviceName');
      if (saved && saved.trim()) return saved.trim();
    } catch (_) {}
    return getDeviceDefaultName();
  });

  const [isEditingDeviceName, setIsEditingDeviceName] = useState(false);
  const [showJoinFlow, setShowJoinFlow] = useState(false);
  const [showQrScanner, setShowQrScanner] = useState(false);
  const [pastedLink, setPastedLink] = useState('');
  const [joinHint, setJoinHint] = useState('');
  const [joinError, setJoinError] = useState('');
  const [requirePin, setRequirePin] = useState(false);
  const [customPin, setCustomPin] = useState('');

  const handleDeviceNameSubmit = (e) => {
    if (e && e.preventDefault) e.preventDefault();
    const trimmed = deviceName.trim();
    if (trimmed) {
      try {
        localStorage.setItem('quickdrop:deviceName', trimmed);
      } catch (_) {}
    } else {
      setDeviceName(getDeviceDefaultName());
    }
    setIsEditingDeviceName(false);
  };

  const handleStartSharing = () => {
    if (isSessionLive && onReturnToSession) {
      onReturnToSession();
      return;
    }
    const cleanName = deviceName.trim() || getDeviceDefaultName();
    try {
      localStorage.setItem('quickdrop:deviceName', cleanName);
    } catch (_) {}
    const pinToUse = requirePin && /^\d{4}$/.test(customPin.trim()) ? customPin.trim() : null;
    onCreateRoom(cleanName, requirePin, pinToUse);
  };

  const parseInviteInput = (input) => {
    const trimmed = input.trim();
    if (!trimmed) return null;

    try {
      const parsed = new URL(trimmed);
      const match = parsed.pathname.match(/\/room\/([a-zA-Z0-9_-]+)/);
      const hashParams = new URLSearchParams(parsed.hash.replace(/^#/, ''));
      const token = hashParams.get('token') || parsed.searchParams.get('token');
      const roomKey = hashParams.get('k') || parsed.searchParams.get('k') || null;
      if (match && token && isValidRoomId(match[1]) && isValidJoinToken(token)) {
        return { roomId: match[1], token, roomKey };
      }
    } catch {
      const match = trimmed.match(/\/room\/([a-zA-Z0-9_-]+).*?token=([a-zA-Z0-9_-]+)/);
      if (match && isValidRoomId(match[1]) && isValidJoinToken(match[2])) {
        const keyMatch = trimmed.match(/[?&#]k=([a-zA-Z0-9_-]+)/);
        return { roomId: match[1], token: match[2], roomKey: keyMatch ? keyMatch[1] : null };
      }
    }
    return null;
  };

  const handlePastedLinkChange = (e) => {
    const value = e.target.value;
    setPastedLink(value);
    setJoinError('');

    if (!value.trim()) {
      setJoinHint('');
      return;
    }

    setJoinHint(parseInviteInput(value) ? 'Valid invite link detected.' : '');
  };

  const handleJoinSubmit = (e) => {
    e.preventDefault();
    const parsed = parseInviteInput(pastedLink);
    if (!parsed) {
      setJoinError('Paste a full QuickDrop invite link containing the room code and token.');
      return;
    }
    const cleanName = deviceName.trim() || getDeviceDefaultName();
    try {
      localStorage.setItem('quickdrop:deviceName', cleanName);
    } catch (_) {}
    onJoinRoom(parsed.roomId, parsed.token, cleanName, parsed.roomKey);
  };

  const handleQrScanned = useCallback((decodedText) => {
    setShowQrScanner(false);
    const parsed = parseInviteInput(decodedText);
    if (!parsed) {
      setShowJoinFlow(true);
      setPastedLink(decodedText || '');
      setJoinError('That QR code is not a valid QuickDrop invite link.');
      return;
    }
    const cleanName = deviceName.trim() || getDeviceDefaultName();
    try {
      localStorage.setItem('quickdrop:deviceName', cleanName);
    } catch (_) {}
    onJoinRoom(parsed.roomId, parsed.token, cleanName, parsed.roomKey);
  }, [deviceName, onJoinRoom]);

  return (
    <div className="qd-home">
      {/* ── Hero ─────────────────────────────────────────────────────────── */}
      <section className="qd-hero" aria-label="QuickDrop">
        <h1 className="qd-hero-headline">
          Send files straight to the screen next to you.
        </h1>

        <p className="qd-hero-lead">
          Direct browser-to-browser file and text sharing. No accounts, no cloud storage, and no artificial size limits. Open a room, scan the QR code, and drop.
        </p>

        {!showJoinFlow ? (
          <>
            <div className="qd-hero-actions">
              <button
                id="hero-start-sharing-btn"
                type="button"
                onClick={handleStartSharing}
                disabled={isConnecting}
                className="qd-btn-primary"
              >
                <span>
                  {isConnecting
                    ? 'Starting…'
                    : isSessionLive
                      ? 'Return to session'
                      : 'Start sharing'}
                </span>
                {isSessionLive ? (
                  <ArrowUpRight size={17} strokeWidth={2} />
                ) : (
                  <ArrowRight size={17} strokeWidth={2} />
                )}
              </button>

              <button
                type="button"
                onClick={() => setShowJoinFlow(true)}
                className="qd-btn-secondary"
              >
                <Link2 size={16} strokeWidth={2} />
                <span>Join with invite link</span>
              </button>

              <button
                type="button"
                onClick={() => setShowQrScanner(true)}
                className="qd-btn-secondary qd-mobile-scan-btn"
                aria-label="Scan QR code with camera"
              >
                <Camera size={16} strokeWidth={2} />
                <span>Scan QR</span>
              </button>
            </div>

            <div className="qd-hero-meta">
              <label className="qd-pin-control">
                <input
                  type="checkbox"
                  checked={requirePin}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setRequirePin(checked);
                    if (checked && !customPin) {
                      setCustomPin(Math.floor(1000 + Math.random() * 9000).toString());
                    }
                  }}
                />
                <span>Require 4-digit PIN</span>
              </label>

              {requirePin && (
                <input
                  id="custom-pin-input"
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  maxLength={4}
                  value={customPin}
                  onChange={(e) => setCustomPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  placeholder="PIN"
                  className="qd-pin-input"
                  aria-label="Room access PIN"
                />
              )}

              <span className="qd-meta-sep" aria-hidden="true" />

              <div className="qd-device-control">
                {isEditingDeviceName ? (
                  <form onSubmit={handleDeviceNameSubmit} style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                    <label htmlFor="rename-input" className="sr-only">Device Name</label>
                    <input
                      id="rename-input"
                      type="text"
                      value={deviceName}
                      onChange={(e) => setDeviceName(e.target.value)}
                      maxLength={40}
                      autoFocus
                      className="qd-inline-input"
                      placeholder="Device name"
                    />
                    <button type="submit" className="qd-inline-save">Save</button>
                  </form>
                ) : (
                  <>
                    <span>Device:</span>
                    <span className="qd-device-name">{deviceName}</span>
                    <button
                      type="button"
                      onClick={() => setIsEditingDeviceName(true)}
                      className="qd-link-btn"
                    >
                      Rename
                    </button>
                  </>
                )}
              </div>
            </div>

            <div className="qd-platforms" aria-label="Supported platforms">
              <span className="qd-platform-item"><Monitor size={13} strokeWidth={1.75} aria-hidden="true" /> Windows</span>
              <span className="qd-platform-item"><Monitor size={13} strokeWidth={1.75} aria-hidden="true" /> macOS</span>
              <span className="qd-platform-item"><Terminal size={13} strokeWidth={1.75} aria-hidden="true" /> Linux</span>
              <span className="qd-platform-item"><Smartphone size={13} strokeWidth={1.75} aria-hidden="true" /> Android</span>
              <span className="qd-platform-item"><Smartphone size={13} strokeWidth={1.75} aria-hidden="true" /> iPhone</span>
            </div>
          </>
        ) : (
          <div className="qd-join-panel">
            <div className="qd-join-header">
              <h2 className="qd-join-title">Join a room</h2>
              <button
                type="button"
                onClick={() => {
                  setShowJoinFlow(false);
                  setJoinHint('');
                  setJoinError('');
                }}
                className="qd-icon-btn"
                aria-label="Close join form"
              >
                <X size={16} strokeWidth={2} />
              </button>
            </div>

            <form onSubmit={handleJoinSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <label htmlFor="paste-link-input" className="qd-join-label">
                Paste the invite link you received
              </label>
              <input
                id="paste-link-input"
                type="text"
                value={pastedLink}
                onChange={handlePastedLinkChange}
                placeholder="https://qucikdrop.onrender.com/room/...#token=..."
                autoFocus
                className="qd-join-input"
              />

              {joinHint && <div className="qd-join-hint">{joinHint}</div>}
              {joinError && <div className="qd-join-error">{joinError}</div>}

              <div className="qd-join-actions">
                <button
                  type="submit"
                  disabled={isConnecting || !pastedLink.trim()}
                  className="qd-btn-primary"
                >
                  <span>{isConnecting ? 'Connecting…' : 'Join room'}</span>
                  <ArrowRight size={16} strokeWidth={2} />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowJoinFlow(false);
                    setJoinHint('');
                    setJoinError('');
                  }}
                  className="qd-btn-secondary"
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        )}
      </section>

      {/* ── Live Preview ─────────────────────────────────────────────────── */}
      <section className="qd-section" aria-label="Transfer preview">
        <h2 className="qd-section-title">One room for files and messages</h2>
        <p className="qd-section-lead">
          Drop photos, videos, archives, or quick notes. Every chunk is verified before it is saved.
        </p>

        <div className="qd-demo-grid">
          <PhoneChatDemo />
          <div className="qd-demo-facts">
            <div className="qd-fact">
              <Zap size={18} strokeWidth={1.75} className="qd-fact-icon" aria-hidden="true" />
              <div>
                <h3>Direct peer-to-peer speed</h3>
                <p>Transfers stream straight over WebRTC DataChannel when both devices can reach each other.</p>
              </div>
            </div>
            <div className="qd-fact">
              <ShieldCheck size={18} strokeWidth={1.75} className="qd-fact-icon" aria-hidden="true" />
              <div>
                <h3>SHA-256 verified</h3>
                <p>Received files are checked chunk by chunk and streamed to browser storage (OPFS) for large transfers.</p>
              </div>
            </div>
            <div className="qd-fact">
              <Lock size={18} strokeWidth={1.75} className="qd-fact-icon" aria-hidden="true" />
              <div>
                <h3>No account, no cloud bucket</h3>
                <p>Rooms live in memory only, require single-use invite tokens, and disappear when you leave.</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ── How It Works ─────────────────────────────────────────────────── */}
      <section id="how-it-works" className="qd-section">
        <h2 className="qd-section-title">How it works</h2>
        <p className="qd-section-lead">
          Move files between a phone and a computer in three steps without installing an app.
        </p>

        <div className="qd-grid-3">
          <div className="qd-item">
            <Share2 size={18} strokeWidth={1.75} className="qd-item-icon" aria-hidden="true" />
            <h3>Create a room</h3>
            <p>Click Start sharing to generate a private link and a single-use QR code.</p>
          </div>
          <div className="qd-item">
            <Smartphone size={18} strokeWidth={1.75} className="qd-item-icon" aria-hidden="true" />
            <h3>Open on the other device</h3>
            <p>Scan the QR code with your phone camera or paste the link in another browser.</p>
          </div>
          <div className="qd-item">
            <ArrowRight size={18} strokeWidth={1.75} className="qd-item-icon" aria-hidden="true" />
            <h3>Drop files or text</h3>
            <p>Drag files anywhere on the screen, paste images, or send messages both ways.</p>
          </div>
        </div>
      </section>

      {/* ── Architecture ─────────────────────────────────────────────────── */}
      <section id="features" className="qd-section">
        <h2 className="qd-section-title">How transfers travel</h2>
        <p className="qd-section-lead">
          Direct peer-to-peer first, with an encrypted in-memory relay when firewalls block a direct path.
        </p>

        <div className="qd-grid-3">
          <div className="qd-item">
            <Share2 size={18} strokeWidth={1.75} className="qd-item-icon" aria-hidden="true" />
            <h3>WebRTC DataChannel</h3>
            <p>On the same Wi-Fi or compatible NAT, packets stream directly between browsers with no server hop.</p>
          </div>
          <div className="qd-item">
            <RefreshCw size={18} strokeWidth={1.75} className="qd-item-icon" aria-hidden="true" />
            <h3>In-memory relay</h3>
            <p>When strict firewalls block WebRTC, encrypted chunks pass through server RAM and are never written to disk.</p>
          </div>
          <div className="qd-item">
            <ShieldCheck size={18} strokeWidth={1.75} className="qd-item-icon" aria-hidden="true" />
            <h3>Temporary sessions</h3>
            <p>Waiting rooms expire after 10 minutes and connected rooms after 30 minutes of inactivity, with optional PIN lock.</p>
          </div>
        </div>
      </section>

      {/* ── Privacy ──────────────────────────────────────────────────────── */}
      <section id="privacy" className="qd-section">
        <div className="qd-privacy-grid">
          <div>
            <h2 className="qd-section-title">Files are never stored on our servers.</h2>
            <p className="qd-section-lead" style={{ marginBottom: 0 }}>
              QuickDrop has no file database, no cloud storage bucket, and no user accounts.
            </p>
          </div>

          <div className="qd-privacy-list">
            <div className="qd-privacy-row">
              <CheckCircle2 size={17} strokeWidth={1.75} className="qd-privacy-icon" aria-hidden="true" />
              <span><strong>Direct connections:</strong> When network conditions permit, files go straight between your devices.</span>
            </div>
            <div className="qd-privacy-row">
              <CheckCircle2 size={17} strokeWidth={1.75} className="qd-privacy-icon" aria-hidden="true" />
              <span><strong>Transient relay:</strong> When relayed, encrypted packets pass through memory and are forwarded immediately.</span>
            </div>
            <div className="qd-privacy-row">
              <CheckCircle2 size={17} strokeWidth={1.75} className="qd-privacy-icon" aria-hidden="true" />
              <span><strong>Short-lived rooms:</strong> Sessions clear as soon as you leave or time out. There is no transfer history.</span>
            </div>
          </div>
        </div>
      </section>

      {/* ── FAQ ──────────────────────────────────────────────────────────── */}
      <section id="faq" className="qd-section">
        <h2 className="qd-section-title">Questions</h2>
        <div className="qd-faq">
          <details className="qd-faq-item">
            <summary>Are my files stored on your servers?</summary>
            <div className="qd-faq-answer">
              No. Direct transfers never pass through the server. Relayed transfers forward encrypted chunks through memory only and never touch disk.
            </div>
          </details>
          <details className="qd-faq-item">
            <summary>Is there a file size limit?</summary>
            <div className="qd-faq-answer">
              There is no artificial size limit on direct transfers. Large files (1 MiB+) stream straight to browser storage (OPFS) via a Web Worker when supported, so tabs stay responsive.
            </div>
          </details>
          <details className="qd-faq-item">
            <summary>Do both devices need to be on the same Wi-Fi?</summary>
            <div className="qd-faq-answer">
              No. QuickDrop works across different Wi-Fi networks, hotspots, and cellular data, falling back to the relay automatically if direct NAT traversal fails.
            </div>
          </details>
          <details className="qd-faq-item">
            <summary>Why is an invite link needed instead of a 4-digit code?</summary>
            <div className="qd-faq-answer">
              High-entropy room IDs and single-use tokens prevent strangers from guessing or joining your room. You can also enable an optional 4-digit PIN for an extra check.
            </div>
          </details>
        </div>
      </section>

      <QrScannerModal
        isOpen={showQrScanner}
        onClose={() => setShowQrScanner(false)}
        onScan={handleQrScanned}
      />
    </div>
  );
}
