import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useSignaling } from './hooks/useSignaling.js';
import { useWebRTC } from './hooks/useWebRTC.js';
import { useFileTransfer } from './hooks/useFileTransfer.js';
import { Home } from './pages/Home.jsx';
import { ConnectionBanner } from './components/ConnectionBanner.jsx';
import { InAppBrowserBanner } from './components/InAppBrowserBanner.jsx';
import { ErrorMessage } from './components/ErrorMessage.jsx';
import { DebugLog } from './components/DebugLog.jsx';
import { ActiveSessionBanner } from './components/ActiveSessionBanner.jsx';
import { FloatingRoomBubble } from './components/FloatingRoomBubble.jsx';
import { resolveCurrentView, calculateUnreadCount, isSessionLive, canStartNewRoom } from './utils/navigationState.js';
import { parseInvitationFromUrl, getRoomSession } from './utils/roomUtils.js';
import { Radio, Download, Sun, Moon, AlertCircle } from 'lucide-react';

const Room = React.lazy(() => import('./pages/Room.jsx').then((m) => ({ default: m.Room })));

const isDemoMode = import.meta.env.DEV && typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('demo') === '1';

let DemoRoom = null;
if (import.meta.env.DEV) {
  DemoRoom = React.lazy(() => import('./dev/DemoRoom.jsx'));
}

export class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    console.error('App ErrorBoundary caught:', error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div style={{ padding: '36px 20px', maxWidth: '440px', margin: '40px auto', textAlign: 'center' }} className="card">
          <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '16px' }}>
            <AlertCircle size={40} strokeWidth={1.75} color="var(--color-status-relay)" />
          </div>
          <h2 style={{ fontSize: '1.25rem', fontWeight: 600, color: 'var(--color-text-primary)', marginBottom: '8px' }}>
            Unable to render room
          </h2>
          <p style={{ fontSize: '0.88rem', color: 'var(--color-text-secondary)', marginBottom: '20px' }}>
            {this.state.error?.message || 'An unexpected error occurred.'}
          </p>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              window.location.href = '/';
            }}
          >
            Return to Home
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

export function App() {
  const [deferredInstallPrompt, setDeferredInstallPrompt] = useState(null);
  const [hasNewVersion, setHasNewVersion] = useState(false);

  // Theme management: defaults to dark, supports light via toggle & prefers-color-scheme
  const [theme, setTheme] = useState(() => {
    try {
      const saved = localStorage.getItem('quickdrop:theme');
      if (saved === 'light' || saved === 'dark') return saved;
      if (typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: light)').matches) {
        return 'light';
      }
    } catch (_) {}
    return 'dark';
  });

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.setAttribute('data-theme', theme);
      try {
        localStorage.setItem('quickdrop:theme', theme);
      } catch (_) {}
    }
  }, [theme]);

  const toggleTheme = () => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  };

  // Global Hero theme: 'solar' (warm gold/amber rocket) or 'cosmic' (vibrant purple/lilac yeti)
  const [heroTheme, setHeroTheme] = useState(() => {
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

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.setAttribute('data-hero-theme', heroTheme);
      try {
        localStorage.setItem('quickdrop:heroTheme', heroTheme);
      } catch (_) {}
    }
  }, [heroTheme]);

  const toggleHeroTheme = useCallback(() => {
    setHeroTheme((prev) => (prev === 'solar' ? 'cosmic' : 'solar'));
  }, []);
  const {
    signalingClient,
    connectionStatus,
    roomStatus,
    isPeerReconnecting,
    peerGraceDeadline,
    roomId,
    joinToken,
    isOwner,
    myDeviceName,
    peerDeviceName,
    expiresAt,
    iceServers,
    roomKey,
    errorMessage,
    errorCode,
    pendingJoinRequest,
    isJoinPending,
    pendingRequestId,
    requirePin,
    roomPin,
    pinRequired,
    pinError,
    pinAttemptsRemaining,
    joinDenied,
    expiryWarning,
    createRoom,
    joinRoom,
    rejoinRoom,
    closeRoom,
    endSession,
    reset,
    startFreshSession,
    setMyDeviceName,
    approveJoinRequest,
    denyJoinRequest,
    cancelJoinRequest,
    submitPin,
    retryJoin,
    extendSession,
    renewInvite
  } = useSignaling();

  const {
    webrtcStatus,
    isP2PConnected,
    connectionType,
    connectionStats,
    peerConnection,
    p2pMessages,
    sendP2PText,
    resetWebRTC
  } = useWebRTC({
    signalingClient,
    isOwner,
    roomId,
    myDeviceName,
    peerDeviceName,
    iceServers,
    roomKey
  });

  const {
    transfers,
    queueFiles,
    retryTransfer,
    cancelTransfer,
    clearCompleted,
    isWakeLockActive,
    resetFileTransfer
  } = useFileTransfer({
    peerConnection,
    signalingClient,
    roomKey,
    isOwner
  });

  // PWA beforeinstallprompt handler
  useEffect(() => {
    const handleBeforeInstallPrompt = (e) => {
      e.preventDefault();
      setDeferredInstallPrompt(e);
    };

    const handleAppInstalled = () => {
      setDeferredInstallPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  // Listen for service worker updates taking control
  useEffect(() => {
    const handleNewVersion = () => {
      setHasNewVersion(true);
    };
    window.addEventListener('quickdrop:new-version', handleNewVersion);
    return () => {
      window.removeEventListener('quickdrop:new-version', handleNewVersion);
    };
  }, []);

  const handleInstallApp = async () => {
    if (!deferredInstallPrompt) return;
    deferredInstallPrompt.prompt();
    const choiceResult = await deferredInstallPrompt.userChoice;
    if (choiceResult && choiceResult.outcome === 'accepted') {
      setDeferredInstallPrompt(null);
    }
  };

  const hasParsedUrlRef = useRef(false);

  // Check URL on initial load for invitation link (#token=...) or stored session
  useEffect(() => {
    if (hasParsedUrlRef.current) return;
    hasParsedUrlRef.current = true;

    const { roomId: urlRoomId, joinToken: urlJoinToken, roomKey: urlRoomKey } = parseInvitationFromUrl();
    const storedSession = urlRoomId ? getRoomSession(urlRoomId) : null;

    if (storedSession && storedSession.roomId === urlRoomId && storedSession.peerSecret) {
      // Rejoin existing room using stored session credentials rather than consuming token
      rejoinRoom(storedSession.roomId, storedSession.peerId, storedSession.peerSecret, storedSession.deviceName);
    } else if (urlRoomId && urlJoinToken) {
      // Auto-join from QR code scan or link click
      joinRoom(urlRoomId, urlJoinToken, null, urlRoomKey);
    } else if (urlRoomId && !urlJoinToken) {
      // If user refreshed on /room/:id without token and no stored session, normalize address bar cleanly to /
      if (typeof window !== 'undefined' && window.location.pathname !== '/') {
        window.history.replaceState(null, '', '/' + window.location.search);
      }
    }
  }, [joinRoom, rejoinRoom]);

  const isEndingRef = useRef(false);
  const isStartingNewRoomRef = useRef(false);

  const handleReset = useCallback(async () => {
    setSessionMinimized(false);
    setUnreadCount(0);
    lastSeenMessageCountRef.current = 0;
    resetWebRTC();
    resetFileTransfer();
    await endSession('user_reset');
    if (typeof window !== 'undefined' && window.location.pathname !== '/') {
      window.history.pushState({ quickdropView: 'home' }, '', '/');
    }
  }, [resetWebRTC, resetFileTransfer, endSession]);

  const handleLeaveRoom = useCallback(async () => {
    if (isEndingRef.current) return;
    isEndingRef.current = true;
    try {
      resetWebRTC();
      resetFileTransfer();
      await endSession(isOwner ? 'closed_by_owner' : 'guest_left');
      setSessionMinimized(false);
      setUnreadCount(0);
      lastSeenMessageCountRef.current = 0;
      if (typeof window !== 'undefined' && window.location.pathname !== '/') {
        window.history.pushState({ quickdropView: 'home' }, '', '/');
      }
    } finally {
      isEndingRef.current = false;
    }
  }, [isOwner, resetWebRTC, resetFileTransfer, endSession]);

  const handleStartFreshSession = useCallback(async (customName = null, reqPin = false, pinCode = null) => {
    if (isStartingNewRoomRef.current) return;
    isStartingNewRoomRef.current = true;

    // Defend against React synthetic event objects being passed from button onClick
    const validName = typeof customName === 'string' && customName.trim() ? customName.trim() : null;
    const validPinReq = typeof reqPin === 'boolean' ? reqPin : false;
    const validPin = typeof pinCode === 'string' && /^\d{4}$/.test(pinCode.trim()) ? pinCode.trim() : null;

    try {
      // 1. Strictly sequential: end old session first and wait for teardown to finish
      await endSession('new_room_started');

      // 2. Teardown WebRTC and FileTransfer
      resetWebRTC();
      resetFileTransfer();

      // 3. Reset UI minimization and counters
      setSessionMinimized(false);
      setUnreadCount(0);
      lastSeenMessageCountRef.current = 0;

      // 4. Reset URL cleanly
      if (typeof window !== 'undefined' && window.location.pathname !== '/') {
        window.history.pushState({ quickdropView: 'home' }, '', '/');
      }

      // 5. Start fresh session once
      await startFreshSession(validName || myDeviceName, validPinReq, validPin);
    } catch (err) {
      console.error('Error starting new room session:', err);
    } finally {
      isStartingNewRoomRef.current = false;
    }
  }, [endSession, resetWebRTC, resetFileTransfer, startFreshSession, myDeviceName]);

  // Session Minimization State (Phase 3)
  const [sessionMinimized, setSessionMinimized] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const lastSeenMessageCountRef = useRef(0);

  const hasActiveSession = roomStatus !== 'idle';
  const sessionLive = isSessionLive({
    roomStatus,
    isPeerReconnecting,
    peerGraceDeadline,
    transfers
  });
  const currentView = resolveCurrentView(hasActiveSession, sessionMinimized);
  const isInRoomView = currentView === 'room';
  const isTransferActive = transfers.some((t) => t.status === 'transferring');

  // Reset minimization & unread on idle
  useEffect(() => {
    if (roomStatus === 'idle') {
      setSessionMinimized(false);
      setUnreadCount(0);
      lastSeenMessageCountRef.current = 0;
    }
  }, [roomStatus]);

  // Track unread messages while session is minimized
  useEffect(() => {
    if (sessionMinimized) {
      const unread = calculateUnreadCount(p2pMessages.length, lastSeenMessageCountRef.current, true);
      setUnreadCount(unread);
    } else {
      lastSeenMessageCountRef.current = p2pMessages.length;
      if (unreadCount > 0) {
        setUnreadCount(0);
      }
    }
  }, [p2pMessages.length, sessionMinimized]);

  // Sync window URL when active room is in view
  useEffect(() => {
    if (hasActiveSession && !sessionMinimized && roomId) {
      const expectedPath = `/room/${roomId}`;
      if (typeof window !== 'undefined' && window.location.pathname !== expectedPath) {
        window.history.pushState({ quickdropView: 'room', roomId }, '', expectedPath);
      }
    }
  }, [hasActiveSession, sessionMinimized, roomId]);

  // Intercept browser / hardware Back button (popstate):
  // Minimize room session instead of destroying it!
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handlePopState = (e) => {
      if (hasActiveSession && !sessionMinimized) {
        // User hit Back while in room -> minimize without destroying
        setSessionMinimized(true);
        if (window.location.pathname !== '/') {
          window.history.replaceState({ quickdropView: 'home' }, '', '/');
        }
        return;
      }

      if (hasActiveSession && sessionMinimized && e.state?.quickdropView === 'room') {
        // User hit Forward back to room
        setSessionMinimized(false);
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [hasActiveSession, sessionMinimized]);

  const handleMinimizeRoom = useCallback(() => {
    setSessionMinimized(true);
    if (typeof window !== 'undefined' && window.location.pathname !== '/') {
      window.history.pushState({ quickdropView: 'home' }, '', '/');
    }
  }, []);

  const handleReturnToRoom = useCallback(() => {
    setSessionMinimized(false);
    if (typeof window !== 'undefined' && roomId) {
      window.history.pushState({ quickdropView: 'room', roomId }, '', `/room/${roomId}`);
    }
  }, [roomId]);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      const inRoom = isInRoomView || isDemoMode;
      document.documentElement.setAttribute('data-in-room', inRoom ? 'true' : 'false');
      document.body.setAttribute('data-in-room', inRoom ? 'true' : 'false');
      document.body.setAttribute('data-transfer-active', isTransferActive ? 'true' : 'false');
    }
  }, [isInRoomView, isTransferActive]);

  // Subtle GPU-only cursor proximity spotlight (disabled on touch devices)
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia('(hover: hover)').matches) return;
    let rafId = null;
    const bgCanvas = document.querySelector('.bg-canvas');
    if (!bgCanvas) return;

    const handlePointerMove = (e) => {
      if (rafId) return;
      rafId = requestAnimationFrame(() => {
        bgCanvas.style.setProperty('--mouse-x', `${e.clientX}px`);
        bgCanvas.style.setProperty('--mouse-y', `${e.clientY}px`);
        rafId = null;
      });
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, []);

  if (isDemoMode && DemoRoom) {
    return (
      <React.Suspense fallback={<div style={{ color: 'var(--color-text-secondary)', padding: '40px', textAlign: 'center' }}>Loading demo...</div>}>
        <DemoRoom heroTheme={heroTheme} onToggleHeroTheme={toggleHeroTheme} />
      </React.Suspense>
    );
  }

  return (
    <div
      className={`app-container ${isInRoomView ? 'app-in-room' : ''}`}
      style={{ display: 'flex', flexDirection: 'column', minHeight: '100dvh', position: 'relative' }}
      data-transfer-active={isTransferActive}
      data-in-room={isInRoomView}
    >
      {/* Background Matrix & Subtle Circuit Pulse Grid (GPU Composited) */}
      <div className="bg-canvas" aria-hidden="true">
        <div className="bg-ambient-glow" />
        <div className="bg-spotlight" />
        <div className="bg-dot-matrix" />
        <div className="bg-circuit-pulses">
          <div className="circuit-pulse pulse-h pulse-h-1" />
          <div className="circuit-pulse pulse-h pulse-h-2" />
          <div className="circuit-pulse pulse-v pulse-v-1" />
          <div className="circuit-pulse pulse-v pulse-v-2" />
        </div>
        <div className="bg-cursor-spotlight" />
      </div>

      {/* Navigation Bar */}
      <header className="nav-bar">
        <div className="nav-container">
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
              if (hasActiveSession && !sessionMinimized) {
                handleMinimizeRoom();
              } else if (!hasActiveSession) {
                handleReset();
              }
            }}
            className="nav-brand"
          >
            <Radio className="nav-logo-icon" size={20} strokeWidth={1.75} />
            <span>QuickDrop</span>
          </a>

          {!isInRoomView && (
            <nav className="nav-links">
              <a href="#how-it-works" className="nav-link">How it works</a>
              <a href="#privacy" className="nav-link">Privacy</a>
              <a href="#faq" className="nav-link">FAQ</a>
            </nav>
          )}

          <div className="nav-actions">
            <button
              type="button"
              onClick={toggleHeroTheme}
              className="btn-hero-theme-pill"
              aria-label={`Current theme: ${heroTheme}. Switch to ${heroTheme === 'solar' ? 'Cosmic Yeti' : 'Solar Rocket'}`}
              title={`Switch to ${heroTheme === 'solar' ? 'Cosmic' : 'Solar'} theme`}
            >
              <span className="hero-theme-indicator-dot" />
              <span>{heroTheme === 'solar' ? 'Solar' : 'Cosmic'}</span>
            </button>

            {deferredInstallPrompt && (
              <button
                type="button"
                onClick={handleInstallApp}
                className="btn btn-secondary"
                style={{ height: '36px', minHeight: '36px', padding: '0 12px', fontSize: '0.8125rem' }}
              >
                <Download size={14} strokeWidth={1.75} />
                <span>Install</span>
              </button>
            )}

            <button
              type="button"
              onClick={toggleTheme}
              className="btn-icon"
              aria-label="Toggle light/dark theme"
            >
              {theme === 'dark' ? <Sun size={17} strokeWidth={1.75} /> : <Moon size={17} strokeWidth={1.75} />}
            </button>

            {/* Small connection dot with tooltip */}
            <div
              className="status-indicator-dot"
              data-status={connectionStatus}
              data-tooltip={
                connectionStatus === 'connected'
                  ? 'Signaling active'
                  : connectionStatus === 'connecting'
                  ? 'Connecting...'
                  : 'Offline'
              }
              aria-label={`Connection status: ${connectionStatus}`}
            />
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <main style={{ flex: 1, width: '100%', position: 'relative', zIndex: 2 }}>
        <ErrorBoundary>
          {/* Active Session Banner (shown on Home when session is minimized) */}
          {hasActiveSession && sessionMinimized && (
            <div style={{ maxWidth: 'var(--max-width)', margin: '12px auto', padding: '0 24px' }}>
              <ActiveSessionBanner
                roomStatus={roomStatus}
                isPeerReconnecting={isPeerReconnecting}
                isP2PConnected={isP2PConnected}
                peerDeviceName={peerDeviceName}
                transfers={transfers}
                unreadCount={unreadCount}
                onExpand={handleReturnToRoom}
                onEndSession={handleLeaveRoom}
              />
            </div>
          )}

          {/* Embedded WebView warning (WhatsApp, Instagram, Telegram, etc.) */}
          <InAppBrowserBanner />

          {/* Banner only appears inside a room session, never scaring users on landing */}
          {isInRoomView && <ConnectionBanner status={connectionStatus} />}

          {/* Global Error Banner */}
          {errorMessage && roomStatus === 'idle' && (
            <div style={{ maxWidth: 'var(--max-width)', margin: '16px auto', padding: '0 24px' }}>
              <ErrorMessage message={errorMessage} code={errorCode} onDismiss={handleReset} />
            </div>
          )}

          {!isInRoomView ? (
            <Home
              onCreateRoom={(name, reqPin, pinCode) => {
                setMyDeviceName(name);
                handleStartFreshSession(name, reqPin, pinCode);
              }}
              onJoinRoom={(targetRoomId, targetToken, name, key, candidatePin) => {
                setMyDeviceName(name);
                joinRoom(targetRoomId, targetToken, name, key, candidatePin);
              }}
              isConnecting={connectionStatus === 'connecting'}
              errorMessage={errorMessage}
              errorCode={errorCode}
              heroTheme={heroTheme}
              onSetHeroTheme={setHeroTheme}
              isSessionLive={sessionLive}
              onReturnToSession={handleReturnToRoom}
            />
          ) : (
            <React.Suspense fallback={<div className="room-loading-shell" role="status" aria-live="polite">Loading room…</div>}>
            <Room
              roomId={roomId || ''}
              joinToken={joinToken}
              roomKey={roomKey}
              roomStatus={roomStatus}
              isPeerReconnecting={isPeerReconnecting}
              peerGraceDeadline={peerGraceDeadline}
              isSessionLive={sessionLive}
              isOwner={isOwner}
              myDeviceName={myDeviceName}
              peerDeviceName={peerDeviceName}
              expiresAt={expiresAt}
              messages={p2pMessages}
              onSendMessage={sendP2PText}
              onLeaveRoom={handleLeaveRoom}
              onCloseRoom={handleLeaveRoom}
              onReset={handleReset}
              onStartFreshSession={handleStartFreshSession}
              errorMessage={errorMessage}
              errorCode={errorCode}
              isP2PConnected={isP2PConnected}
              webrtcStatus={webrtcStatus}
              connectionType={connectionType}
              connectionStats={connectionStats}
              transfers={transfers}
              isWakeLockActive={isWakeLockActive}
              requirePin={requirePin}
              roomPin={roomPin}
              pendingJoinRequest={pendingJoinRequest}
              isJoinPending={isJoinPending}
              pinRequired={pinRequired}
              pinError={pinError}
              pinAttemptsRemaining={pinAttemptsRemaining}
              joinDenied={joinDenied}
              onApproveJoin={approveJoinRequest}
              onDenyJoin={denyJoinRequest}
              onCancelJoin={cancelJoinRequest}
              onSubmitPin={submitPin}
              onRetryJoin={retryJoin}
              onFilesSelected={queueFiles}
              onRetryTransfer={retryTransfer}
              onCancelTransfer={cancelTransfer}
              onClearCompleted={clearCompleted}
              heroTheme={heroTheme}
              onToggleHeroTheme={toggleHeroTheme}
              expiryWarning={expiryWarning}
              onExtendSession={extendSession}
              onRenewInvite={renewInvite}
              onMinimize={handleMinimizeRoom}
            />
            </React.Suspense>
          )}
        </ErrorBoundary>
      </main>

      {/* Floating Minimized Room Bubble (when session is active & minimized) */}
      {hasActiveSession && sessionMinimized && (
        <FloatingRoomBubble
          roomStatus={roomStatus}
          isPeerReconnecting={isPeerReconnecting}
          isP2PConnected={isP2PConnected}
          peerDeviceName={peerDeviceName}
          transfers={transfers}
          unreadCount={unreadCount}
          onExpand={handleReturnToRoom}
          heroTheme={heroTheme}
        />
      )}

      {/* Modern Product Footer (landing page only) */}
      {!isInRoomView && (
        <footer className="footer">
          <div className="footer-container">
            <span>QuickDrop — Two devices, one link. Direct and relayed file sharing.</span>
            <span>Files are never stored on the server.</span>
          </div>
        </footer>
      )}

      {/* On-Screen Diagnostic Debug Overlay (toggled via ?debug=1) */}
      <DebugLog peerConnection={peerConnection} signalingClient={signalingClient} />

      {/* New version available notification */}
      {hasNewVersion && (
        <aside
          role="status"
          aria-live="polite"
          style={{
            position: 'fixed',
            bottom: '24px',
            right: '24px',
            zIndex: 9999,
            backgroundColor: 'rgba(22, 29, 23, 0.95)',
            border: '1px solid var(--color-lime)',
            backdropFilter: 'blur(12px)',
            boxShadow: '0 8px 32px rgba(0,0,0,0.6)',
            borderRadius: '9999px',
            padding: '8px 16px',
            display: 'flex',
            alignItems: 'center',
            gap: '12px',
            color: 'var(--color-text-main)',
            fontSize: '0.84rem'
          }}
        >
          <span style={{ fontSize: '1rem' }}>⚡</span>
          <span style={{ fontWeight: 500 }}>New version available</span>
          <button
            type="button"
            className="btn btn-secondary btn-reload"
            style={{
              minHeight: '28px',
              padding: '2px 12px',
              fontSize: '0.78rem',
              fontWeight: 700,
              borderRadius: '9999px'
            }}
            onClick={() => window.location.reload()}
          >
            Reload
          </button>
        </aside>
      )}
    </div>
  );
}

export default App;
