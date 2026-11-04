import React, { useState } from 'react';
import { getDeviceDefaultName } from '../utils/roomUtils.js';
import { isValidRoomId, isValidJoinToken } from '../utils/validateInput.js';
import { HeroMascot } from '../components/HeroMascot.jsx';
import {
  Share2,
  RefreshCw,
  ShieldCheck,
  Clock,
  Globe,
  Download,
  ArrowRight,
  ArrowUpRight,
  Laptop,
  Smartphone,
  CheckCircle2,
  Link2,
  X,
  Sparkles,
  Zap,
  Lock
} from 'lucide-react';

/**
 * Modern product landing page for QuickDrop inspired by high-polish 3D character hero mockups:
 * - Sleek hardware display bezel with camera notch and soft drop shadow
 * - Vibrant saturated canvas (interactively switchable: 'solar' gold rocket or 'cosmic' purple furry mascot)
 * - Bold display typography, clean pill CTAs, inline invite join flow, and device rename
 * - 3-step walkthrough, 6-tile bento grid, privacy architecture breakdown, and zero-JS FAQ
 *
 * @param {{
 *   onCreateRoom: (deviceName: string) => void,
 *   onJoinRoom: (roomId: string, joinToken: string, deviceName: string, roomKey?: string) => void,
 *   isConnecting: boolean,
 *   errorMessage: string | null
 * }} props
 */
export function Home({
  onCreateRoom,
  onJoinRoom,
  isConnecting,
  errorMessage,
  heroTheme: propHeroTheme,
  onSetHeroTheme,
  isSessionLive = false,
  onReturnToSession = null
}) {
  // Device name management with localStorage persistence
  const [deviceName, setDeviceName] = useState(() => {
    try {
      const saved = localStorage.getItem('quickdrop:deviceName');
      if (saved && saved.trim()) return saved.trim();
    } catch (_) {}
    return getDeviceDefaultName();
  });

  const [isEditingDeviceName, setIsEditingDeviceName] = useState(false);
  const [showJoinFlow, setShowJoinFlow] = useState(false);
  const [pastedLink, setPastedLink] = useState('');
  const [joinHint, setJoinHint] = useState('');
  const [joinError, setJoinError] = useState('');
  const [requirePin, setRequirePin] = useState(false);
  const [customPin, setCustomPin] = useState('');

  // Hero theme switcher: 'solar' (warm gold rocket mascot) or 'cosmic' (lilac purple furry mascot)
  // Supports interactive toggling, localStorage persistence, and ?theme=cosmic|solar URL parameter
  const [localHeroTheme, setLocalHeroTheme] = useState(() => {
    try {
      if (typeof window !== 'undefined') {
        const params = new URLSearchParams(window.location.search);
        const urlTheme = params.get('theme')?.toLowerCase();
        if (urlTheme === 'cosmic' || urlTheme === 'solar') return urlTheme;
        const saved = localStorage.getItem('quickdrop:heroTheme');
        if (saved === 'cosmic' || saved === 'solar') return saved;
      }
    } catch (_) {}
    return 'solar';
  });

  const heroTheme = propHeroTheme || localHeroTheme;

  const handleSetHeroTheme = (theme) => {
    if (onSetHeroTheme) {
      onSetHeroTheme(theme);
    } else {
      setLocalHeroTheme(theme);
      try {
        localStorage.setItem('quickdrop:heroTheme', theme);
      } catch (_) {}
    }
  };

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
    const trimmed = deviceName.trim() || getDeviceDefaultName();
    try {
      localStorage.setItem('quickdrop:deviceName', trimmed);
    } catch (_) {}
    onCreateRoom(trimmed, requirePin, requirePin ? (customPin.trim() || null) : null);
  };

  /**
   * Parse pasted invite link using URL parsing and hash inspection.
   * If a short code alone is entered, displays the security hint.
   */
  const handlePastedLinkChange = (e) => {
    const input = e.target.value;
    setPastedLink(input);
    setJoinHint('');
    setJoinError('');

    const trimmed = input.trim();
    if (!trimmed) return;

    // Check if user entered only a bare alphanumeric room code
    if (/^[0-9a-f]{6,32}$/i.test(trimmed) && !trimmed.includes('#') && !trimmed.includes('/')) {
      setJoinHint("Use the full invite link or scan the QR code. The code alone isn't enough, for your security.");
    }
  };

  const handleJoinSubmit = (e) => {
    if (e && e.preventDefault) e.preventDefault();
    setJoinHint('');
    setJoinError('');

    const trimmed = pastedLink.trim();
    if (!trimmed) {
      setJoinError('Please paste an invitation link');
      return;
    }

    if (/^[0-9a-f]{6,32}$/i.test(trimmed) && !trimmed.includes('#') && !trimmed.includes('/')) {
      setJoinHint("Use the full invite link or scan the QR code. The code alone isn't enough, for your security.");
      return;
    }

    try {
      const origin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost';
      const parsedUrl = new URL(trimmed, origin);

      // Path format: /room/:roomId
      const pathParts = parsedUrl.pathname.split('/').filter(Boolean);
      let extractedRoomId = null;
      if (pathParts[0] === 'room' && pathParts[1]) {
        extractedRoomId = pathParts[1].toLowerCase();
      }

      // Hash format: #token=JOIN_TOKEN&k=KEY
      const hash = parsedUrl.hash.replace(/^#/, '');
      const params = new URLSearchParams(hash);
      const extractedToken = params.get('token')?.toLowerCase();
      const extractedKey = params.get('k');

      if (!extractedRoomId || !isValidRoomId(extractedRoomId)) {
        setJoinError('Invalid invitation link. Room ID must be 32 hexadecimal characters.');
        return;
      }

      if (!extractedToken || !isValidJoinToken(extractedToken)) {
        setJoinError('Invalid invitation link. Invitation token must be 48 hexadecimal characters.');
        return;
      }

      const activeName = deviceName.trim() || getDeviceDefaultName();
      onJoinRoom(extractedRoomId, extractedToken, activeName, extractedKey);
    } catch (_) {
      setJoinError('Could not parse the invitation link. Please verify the URL.');
    }
  };

  return (
    <div className="home-container" data-hero-theme={heroTheme} style={{ display: 'flex', flexDirection: 'column' }}>
      {/* ====================================================================
          1. Hero Showcase Section (Clean, Bold, Direct)
          ==================================================================== */}
      <section className="hero-showcase-section" aria-label="QuickDrop Hero Showcase">
        <div className="hero-showcase-card">
          <div className="hero-showcase-grid">
            {/* Left Column: Headlines, CTAs, Join Flow */}
            <div className="hero-showcase-left">
              <h1 className="hero-headline">
                {heroTheme === 'solar'
                  ? 'Send files straight to the screen next to you.'
                  : 'Fast, direct transfers across any two devices.'}
              </h1>

              <p className="hero-subtext">
                AirDrop-grade sharing that works in any browser. No accounts, no cloud storage, and no file size limits. Just open, scan, and drop.
              </p>

              {/* Primary CTA Area */}
              <div className="hero-cta-group">
                {!showJoinFlow ? (
                  <>
                    <div className="hero-cta-buttons">
                      <button
                        id="hero-start-sharing-btn"
                        type="button"
                        onClick={handleStartSharing}
                        disabled={isConnecting}
                        className="btn-hero-launch"
                      >
                        <span>{isConnecting ? 'Starting...' : isSessionLive ? 'Return to session' : 'Start sharing'}</span>
                        {isSessionLive ? <ArrowUpRight size={18} strokeWidth={2} /> : <ArrowRight size={18} strokeWidth={2} />}
                      </button>

                      <button
                        type="button"
                        onClick={() => setShowJoinFlow(true)}
                        className="btn-hero-ghost"
                      >
                        <Link2 size={16} strokeWidth={2} />
                        <span>Join with invite link</span>
                      </button>
                    </div>

                    {/* Optional PIN Access Control Toggle */}
                    <div className="hero-pin-toggle-bar">
                      <label className="pin-toggle-checkbox-label">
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
                          className="pin-checkbox-input"
                        />
                        <span className="pin-toggle-title">Require 4-digit PIN</span>
                      </label>
                      {requirePin && (
                        <div className="hero-pin-field-wrap">
                          <label htmlFor="custom-pin-input" className="sr-only">4-digit Access PIN</label>
                          <input
                            id="custom-pin-input"
                            type="text"
                            inputMode="numeric"
                            pattern="[0-9]*"
                            maxLength={4}
                            value={customPin}
                            onChange={(e) => setCustomPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                            placeholder="PIN"
                            className="hero-pin-digit-input"
                            aria-label="Room access PIN"
                          />
                          <span className="hero-pin-badge">Access Control</span>
                        </div>
                      )}
                    </div>

                    {/* Device identifier pill */}
                    <div className="hero-device-pill">
                      {isEditingDeviceName ? (
                        <form onSubmit={handleDeviceNameSubmit} style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', maxWidth: '100%', minWidth: 0 }}>
                          <label htmlFor="rename-input" className="sr-only">Device Name</label>
                          <input
                            id="rename-input"
                            type="text"
                            value={deviceName}
                            onChange={(e) => setDeviceName(e.target.value)}
                            maxLength={40}
                            autoFocus
                            className="hero-device-inline-input"
                            placeholder="Device name"
                          />
                          <button type="submit" className="hero-device-save-btn">Save</button>
                        </form>
                      ) : (
                        <>
                          <span className="device-pill-label">Your device:</span>
                          <span className="device-pill-name">{deviceName}</span>
                          <button
                            type="button"
                            onClick={() => setIsEditingDeviceName(true)}
                            className="device-pill-rename"
                          >
                            Rename
                          </button>
                        </>
                      )}
                    </div>
                  </>
                ) : (
                  /* Inline Join Flow */
                  <div className="screen-join-flow-card">
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                      <span style={{ fontSize: '0.94rem', fontWeight: 700, color: '#ffffff' }}>
                        Join a room
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setShowJoinFlow(false);
                          setJoinHint('');
                          setJoinError('');
                        }}
                        className="screen-join-close"
                        aria-label="Cancel join flow"
                      >
                        <X size={16} strokeWidth={2} />
                      </button>
                    </div>

                    <form onSubmit={handleJoinSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                      <label htmlFor="paste-link-input" style={{ fontSize: '0.78rem', color: 'rgba(255,255,255,0.85)', fontWeight: 600 }}>
                        Paste invite link or scan QR code
                      </label>
                      <input
                        id="paste-link-input"
                        type="text"
                        value={pastedLink}
                        onChange={handlePastedLinkChange}
                        placeholder="https://quickdrop.app/room/abc...#token=xyz..."
                        autoFocus
                        className="screen-join-input"
                      />

                      {joinHint && (
                        <div className="screen-join-hint">
                          {joinHint}
                        </div>
                      )}

                      {joinError && (
                        <div className="screen-join-error">
                          {joinError}
                        </div>
                      )}

                      <div className="screen-join-actions" style={{ display: 'flex', gap: '10px', marginTop: '4px', flexWrap: 'wrap' }}>
                        <button
                          type="submit"
                          disabled={isConnecting || !pastedLink.trim()}
                          className="btn-screen-submit"
                        >
                          <span>{isConnecting ? 'Connecting...' : 'Join room'}</span>
                          <ArrowRight size={16} strokeWidth={2} />
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowJoinFlow(false)}
                          className="btn-screen-cancel"
                        >
                          Cancel
                        </button>
                      </div>
                    </form>
                  </div>
                )}
              </div>
            </div>

            {/* Right Column: 3D Mascot Character */}
            <div className="hero-showcase-right">
              <HeroMascot theme={heroTheme} />

              {/* Interactive Carousel Switcher Dots */}
              <div className="hero-carousel-bar">
                <div className="hero-carousel-dots" role="tablist" aria-label="Choose hero theme">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={heroTheme === 'solar'}
                    aria-label="Solar Rocket theme"
                    className={`hero-dot ${heroTheme === 'solar' ? 'active' : ''}`}
                    onClick={() => handleSetHeroTheme('solar')}
                  />
                  <button
                    type="button"
                    role="tab"
                    aria-selected={heroTheme === 'cosmic'}
                    aria-label="Cosmic Yeti theme"
                    className={`hero-dot ${heroTheme === 'cosmic' ? 'active' : ''}`}
                    onClick={() => handleSetHeroTheme('cosmic')}
                  />
                </div>

                {/* Switch Theme Button */}
                <button
                  type="button"
                  className="hero-next-theme-btn"
                  onClick={() => handleSetHeroTheme(heroTheme === 'solar' ? 'cosmic' : 'solar')}
                >
                  <span>{heroTheme === 'solar' ? 'Cosmic Yeti' : 'Solar Rocket'}</span>
                  <ArrowRight size={13} strokeWidth={2} />
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ====================================================================
          2. How It Works (3 Numbered Steps)
          ==================================================================== */}
      <section id="how-it-works" className="section">
        <div className="section-header">
          <h2 className="section-title">How it works</h2>
          <p className="section-subtitle">
            Three simple steps to move files between devices without installing software or registering accounts.
          </p>
        </div>

        <div className="steps-container">
          <div className="step-item">
            <span className="step-number">01</span>
            <div className="step-icon-wrap">
              <Share2 size={20} strokeWidth={1.75} />
            </div>
            <h3 className="step-item-title">Start a room</h3>
            <p className="step-item-desc">
              Click Start sharing to create an ephemeral room. QuickDrop gives you a private link and a single-use QR code.
            </p>
          </div>

          <div className="step-item">
            <span className="step-number">02</span>
            <div className="step-icon-wrap">
              <Smartphone size={20} strokeWidth={1.75} />
            </div>
            <h3 className="step-item-title">Scan QR or open the link</h3>
            <p className="step-item-desc">
              Scan the QR code with your phone camera or open the link on your second computer. Both devices connect in seconds.
            </p>
          </div>

          <div className="step-item">
            <span className="step-number">03</span>
            <div className="step-icon-wrap">
              <ArrowRight size={20} strokeWidth={1.75} />
            </div>
            <h3 className="step-item-title">Drop files</h3>
            <p className="step-item-desc">
              Drag and drop any files or text. Data streams straight across devices, verified chunk by chunk.
            </p>
          </div>
        </div>
      </section>

      {/* ====================================================================
          3. Technical Architecture Breakdown (Direct vs Relay vs Privacy)
          ==================================================================== */}
      <section id="features" className="section" style={{ paddingTop: 0 }}>
        <div className="section-header">
          <h2 className="section-title">Engineered for speed and discretion</h2>
          <p className="section-subtitle">
            Built from the ground up for friction-free transfers with honest cryptographic guarantees.
          </p>
        </div>

        <div className="arch-pillars-grid">
          <div className="arch-pillar-card">
            <div className="arch-pillar-header">
              <div className="arch-pillar-icon-wrap">
                <Share2 size={22} strokeWidth={1.75} />
              </div>
              <span className="arch-pillar-tag">Direct P2P</span>
            </div>
            <h3 className="arch-pillar-title">WebRTC DataChannel</h3>
            <p className="arch-pillar-desc">
              When both devices share a network or can traverse NAT, data packets stream directly peer-to-peer. No intermediate server touches the transfer, delivering line-rate speed.
            </p>
            <div className="arch-pillar-specs">
              <span className="arch-spec-chip">Zero Server Hops</span>
              <span className="arch-spec-chip">Local Wi-Fi Speed</span>
              <span className="arch-spec-chip">No Size Limits</span>
            </div>
          </div>

          <div className="arch-pillar-card">
            <div className="arch-pillar-header">
              <div className="arch-pillar-icon-wrap">
                <RefreshCw size={22} strokeWidth={1.75} />
              </div>
              <span className="arch-pillar-tag">Encrypted Relay</span>
            </div>
            <h3 className="arch-pillar-title">In-Memory Transit Only</h3>
            <p className="arch-pillar-desc">
              If cellular carriers or corporate firewalls block direct links, encrypted chunks stream through ephemeral server RAM. Chunks are forwarded instantly and never written to disk or database.
            </p>
            <div className="arch-pillar-specs">
              <span className="arch-spec-chip">RAM Buffer Only</span>
              <span className="arch-spec-chip">Zero Disk Writes</span>
              <span className="arch-spec-chip">End-to-End Keyed</span>
            </div>
          </div>

          <div className="arch-pillar-card">
            <div className="arch-pillar-header">
              <div className="arch-pillar-icon-wrap">
                <ShieldCheck size={22} strokeWidth={1.75} />
              </div>
              <span className="arch-pillar-tag">Ephemeral Rooms</span>
            </div>
            <h3 className="arch-pillar-title">Self-Destructing Sessions</h3>
            <p className="arch-pillar-desc">
              Rooms dissolve automatically on disconnect or after 10 minutes of inactivity. High-entropy single-use tokens ensure stranger-proof access without requiring accounts or logins.
            </p>
            <div className="arch-pillar-specs">
              <span className="arch-spec-chip">Single-Use Tokens</span>
              <span className="arch-spec-chip">10m Inactivity TTL</span>
              <span className="arch-spec-chip">No Tracking</span>
            </div>
          </div>
        </div>
      </section>

      {/* ====================================================================
          4. Plain Privacy Architecture Section
          ==================================================================== */}
      <section id="privacy" className="section" style={{ paddingTop: 0 }}>
        <div className="privacy-card">
          <div className="privacy-content">
            <span style={{ fontSize: 'var(--font-size-xs)', fontWeight: 700, color: 'var(--color-brand)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
              Zero-Persistence Guarantee
            </span>
            <h2 className="section-title" style={{ fontSize: 'var(--font-size-2xl)' }}>
              Files are never stored on our servers.
            </h2>
            <p style={{ color: 'var(--color-text-secondary)', fontSize: 'var(--font-size-sm)', lineHeight: 1.6 }}>
              QuickDrop is designed around zero persistence. We do not operate a file database, cloud storage bucket, or user account directory.
            </p>
          </div>

          <div className="privacy-points">
            <div className="privacy-point">
              <CheckCircle2 className="privacy-point-icon" size={18} strokeWidth={1.75} />
              <div className="privacy-point-text">
                <strong>Direct connections:</strong> When network conditions permit, files travel straight between your devices without passing through our relay.
              </div>
            </div>

            <div className="privacy-point">
              <CheckCircle2 className="privacy-point-icon" size={18} strokeWidth={1.75} />
              <div className="privacy-point-text">
                <strong>Transient relay:</strong> When firewalls prevent a direct link, encrypted packets stream through memory and are immediately forwarded. Nothing is ever written to disk.
              </div>
            </div>

            <div className="privacy-point">
              <CheckCircle2 className="privacy-point-icon" size={18} strokeWidth={1.75} />
              <div className="privacy-point-text">
                <strong>Ephemeral rooms:</strong> Room links evaporate once a transfer concludes or after 10 minutes. There is no historical trail.
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ====================================================================
          5. Frequently Asked Questions (<details>/<summary>)
          ==================================================================== */}
      <section id="faq" className="section" style={{ paddingTop: 0 }}>
        <div className="section-header">
          <h2 className="section-title">Frequently asked questions</h2>
          <p className="section-subtitle">
            Common questions regarding transfers, network behavior, and security.
          </p>
        </div>

        <div className="faq-list">
          <details className="faq-item">
            <summary className="faq-summary">Are my files stored on your servers?</summary>
            <div className="faq-answer">
              No. When devices can connect directly, files transfer peer-to-peer. When a direct link is blocked by strict NAT or firewalls, the transfer uses an ephemeral in-memory server relay. In neither case is any file data saved to a hard drive or database.
            </div>
          </details>

          <details className="faq-item">
            <summary className="faq-summary">Is there a file size limit?</summary>
            <div className="faq-answer">
              There is no artificial file size limit imposed by QuickDrop. You can send gigabytes of photos, videos, or archives as long as both browser tabs remain open until the transfer finishes.
            </div>
          </details>

          <details className="faq-item">
            <summary className="faq-summary">Do both devices need to be on the same Wi-Fi?</summary>
            <div className="faq-answer">
              No. QuickDrop functions across different Wi-Fi networks, mobile cellular data (5G/LTE), and hotspots. If local direct connection is unavailable, QuickDrop automatically falls back to the relay.
            </div>
          </details>

          <details className="faq-item">
            <summary className="faq-summary">Why is an invite link needed instead of just a 4-digit code?</summary>
            <div className="faq-answer">
              QuickDrop uses high-entropy 32-character room codes and 48-character cryptographic invitation tokens. This guarantees that strangers cannot guess your room code or intercept your transfer.
            </div>
          </details>
        </div>
      </section>
    </div>
  );
}
