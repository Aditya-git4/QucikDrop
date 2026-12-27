import React, { useState, useEffect, useCallback } from 'react';
import { RoomSidebar } from '../components/RoomSidebar.jsx';
import { RoomTimeline } from '../components/RoomTimeline.jsx';
import { RoomComposer } from '../components/RoomComposer.jsx';
import { MediaBox } from '../components/MediaBox.jsx';
import { KeepTabOpenHint } from '../components/KeepTabOpenHint.jsx';
import { BeamTransferAnimation } from '../components/motion/BeamTransferAnimation.jsx';
import { WaitingRoomView } from '../components/WaitingRoomView.jsx';
import { FullWindowDropZone } from '../components/FullWindowDropZone.jsx';
import { JoinApprovalModal } from '../components/JoinApprovalModal.jsx';
import { PinPromptModal } from '../components/PinPromptModal.jsx';
import { JoinPendingView } from '../components/JoinPendingView.jsx';
import { playSendSound, hapticTap, hapticError, isSoundEnabled, setSoundEnabled } from '../utils/soundEffects.js';
import { extractFilesFromClipboard } from '../utils/fileUtils.js';
import { isDebugEnabled } from '../utils/debugLogger.js';
import { isSecureCryptoAvailable } from '../utils/relayCrypto.js';
import { canStartNewRoom } from '../utils/navigationState.js';
import {
  Volume2,
  VolumeX,
  SunMedium,
  Copy,
  Check,
  RotateCw,
  LogOut,
  Plus,
  X,
  SlidersHorizontal,
  Activity,
  AlertCircle,
  Clock,
  Minimize2,
  Share2,
  MessageSquare,
  Film
} from 'lucide-react';

/**
 * Redesigned Room Screen.
 * Uses an app-shell layout: header (auto) + body (1fr, min-height: 0).
 * Document itself never scrolls; header & composer are pinned.
 * Desktop (>= 1024px): 3 zones
 *   1. Left Sidebar (300px, own scroll)
 *   2. Unified Timeline (messages + file bubbles in chronological order)
 *   3. Pinned Composer at bottom
 * Mobile (< 1024px):
 *   Single column timeline + pinned composer, with a "Session" button
 *   that opens the sidebar content as a bottom sheet.
 */
export function Room({
  roomId,
  joinToken,
  roomKey = null,
  roomStatus,
  isPeerReconnecting = false,
  isOwner,
  myDeviceName,
  peerDeviceName,
  expiresAt,
  messages = [],
  onSendMessage,
  onLeaveRoom,
  onCloseRoom,
  onReset,
  onStartFreshSession,
  errorMessage,
  isP2PConnected = false,
  webrtcStatus = 'disconnected',
  connectionType = 'unknown',
  connectionStats = null,
  transfers = [],
  isWakeLockActive = false,
  requirePin = false,
  roomPin = null,
  pendingJoinRequest = null,
  isJoinPending = false,
  pinRequired = false,
  pinError = null,
  pinAttemptsRemaining = null,
  joinDenied = false,
  onApproveJoin = () => {},
  onDenyJoin = () => {},
  onCancelJoin = () => {},
  onSubmitPin = () => {},
  onRetryJoin = () => {},
  onFilesSelected = () => {},
  onRetryTransfer = () => {},
  onCancelTransfer = () => {},
  onClearCompleted = () => {},
  heroTheme = 'solar',
  onToggleHeroTheme = null,
  expiryWarning = null,
  onExtendSession = () => {},
  peerGraceDeadline = null,
  onRenewInvite = null,
  onMinimize = null,
  errorCode = null
}) {
  const [showCloseConfirm, setShowCloseConfirm] = useState(false);
  const [showMobileSidebar, setShowMobileSidebar] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [showDiagnosticsModal, setShowDiagnosticsModal] = useState(false);
  const [soundActive, setSoundActive] = useState(() => isSoundEnabled());
  const [pasteNotice, setPasteNotice] = useState(null);
  const [activeTab, setActiveTab] = useState('chat'); // 'chat' | 'media'

  const isConnected = roomStatus === 'connected';
  const isTerminated = ['closed', 'expired', 'error'].includes(roomStatus);
  const isDebug = isDebugEnabled();

  const showNewRoom = canStartNewRoom({
    roomStatus,
    isPeerReconnecting,
    peerGraceDeadline,
    transfers
  });

  const sanitizeDisplayError = (msg) => {
    if (!msg) return 'Something went wrong while starting a new session.';
    if (
      msg.includes('Maximum call stack') ||
      msg.includes('is not a function') ||
      msg.includes('Cannot read') ||
      msg.includes('WebSocket') ||
      msg.includes('TypeError') ||
      msg.includes('RangeError') ||
      msg.includes('ReferenceError')
    ) {
      return 'Something went wrong while starting a new session.';
    }
    return msg;
  };

  const toggleSound = () => {
    const next = !soundActive;
    setSoundActive(next);
    setSoundEnabled(next);
    hapticTap();
  };

  // Clipboard copy handler for room code
  const handleCopyCode = async () => {
    if (!roomId) return;
    try {
      await navigator.clipboard.writeText(roomId);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      // ignore
    }
  };

  // Global Keyboard Paste Listener (Ctrl+V / Cmd+V)
  useEffect(() => {
    if (isTerminated) return;

    const handlePaste = (e) => {
      const files = extractFilesFromClipboard(e.clipboardData);
      if (files.length > 0) {
        e.preventDefault();
        hapticTap();
        playSendSound();
        onFilesSelected(files);
        setPasteNotice(`Pasted & queued ${files.length} file(s)`);
        setTimeout(() => setPasteNotice(null), 3000);
      }
    };

    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [isTerminated, onFilesSelected]);

  // Handle mobile visualViewport resizing (on-screen keyboard open/close)
  useEffect(() => {
    if (typeof window === 'undefined' || !window.visualViewport) return;

    const handleViewportResize = () => {
      const vh = window.visualViewport.height;
      document.documentElement.style.setProperty('--viewport-height', `${vh}px`);
    };

    handleViewportResize();
    window.visualViewport.addEventListener('resize', handleViewportResize);
    window.visualViewport.addEventListener('scroll', handleViewportResize);

    return () => {
      window.visualViewport.removeEventListener('resize', handleViewportResize);
      window.visualViewport.removeEventListener('scroll', handleViewportResize);
      document.documentElement.style.removeProperty('--viewport-height');
    };
  }, []);

  // Escape key closes mobile bottom sheet
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && showMobileSidebar) {
        setShowMobileSidebar(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showMobileSidebar]);

  // Live grace period countdown (State 2 & 3: 5-minute reconnect grace)
  const [graceTimeLeft, setGraceTimeLeft] = useState('');
  useEffect(() => {
    if (!isPeerReconnecting || !peerGraceDeadline) {
      setGraceTimeLeft('');
      return;
    }

    const updateGrace = () => {
      const remainingMs = Math.max(0, peerGraceDeadline - Date.now());
      if (remainingMs <= 0) {
        setGraceTimeLeft('0:00');
        return;
      }
      const totalSec = Math.floor(remainingMs / 1000);
      const mins = Math.floor(totalSec / 60);
      const secs = totalSec % 60;
      setGraceTimeLeft(`${mins}:${secs.toString().padStart(2, '0')}`);
    };

    updateGrace();
    const interval = setInterval(updateGrace, 1000);
    return () => clearInterval(interval);
  }, [isPeerReconnecting, peerGraceDeadline]);

  const getConnectionPill = () => {
    if (isPeerReconnecting) {
      return {
        label: graceTimeLeft ? `Waiting for peer (${graceTimeLeft})` : 'Waiting for peer...',
        color: 'var(--color-status-relay)',
        dotClass: 'status-dot-relay pulse'
      };
    }
    if (roomStatus === 'connecting') {
      return {
        label: 'Connecting...',
        color: 'var(--color-warning)',
        dotClass: 'status-dot-warning pulse'
      };
    }
    if (roomStatus === 'error') {
      return {
        label: 'Error',
        color: 'var(--color-danger, #ef4444)',
        dotClass: 'status-dot-danger'
      };
    }
    if (webrtcStatus === 'connecting' && isConnected) {
      return {
        label: 'Reconnecting...',
        color: 'var(--color-warning)',
        dotClass: 'status-dot-warning pulse'
      };
    }
    if (isP2PConnected) {
      if (connectionType === 'relay') {
        return {
          label: 'Via TURN',
          color: 'var(--color-status-turn, #38bdf8)',
          dotClass: 'status-dot-turn'
        };
      }
      return {
        label: connectionType === 'lan' ? 'Direct (LAN)' : 'Direct',
        color: 'var(--color-status-direct)',
        dotClass: 'status-dot-direct'
      };
    }
    if (isConnected) {
      return {
        label: 'Server relay',
        color: 'var(--color-status-relay)',
        dotClass: 'status-dot-relay'
      };
    }
    if (roomStatus === 'waiting') {
      return {
        label: 'Waiting for peer',
        color: 'var(--color-text-muted)',
        dotClass: 'status-dot-waiting'
      };
    }
    return {
      label: 'Closed',
      color: 'var(--color-text-muted)',
      dotClass: 'status-dot-closed'
    };
  };

  const pill = getConnectionPill();

  return (
    <div className="room-app-shell" data-room-status={roomStatus} data-hero-theme={heroTheme}>
      {/* Full-window drop zone overlay */}
      <FullWindowDropZone onFilesSelected={onFilesSelected} disabled={isTerminated} />

      {/* ====================================================================
          1. Pinned Top Bar: Room Code, Connection Pill, Sound, Session Toggle, Actions
          ==================================================================== */}
      <header className="room-shell-header">
        {/* Left: Room Code Chip & Connection Pill */}
        <div className="header-left-group">
          {roomId ? (
            <div className="room-code-badge" title="Room Code">
              <span className="room-code-label">ROOM</span>
              <code className="room-code-text">
                {`${roomId.slice(0, 8)}...${roomId.slice(-4)}`}
              </code>
              <button
                type="button"
                onClick={handleCopyCode}
                className="btn-icon btn-copy-code"
                title="Copy room code"
                aria-label="Copy room code"
              >
                {copiedCode ? <Check size={12} className="text-direct" /> : <Copy size={12} />}
              </button>
            </div>
          ) : null}

          {/* Connection status pill */}
          <div className="connection-pill-badge" style={{ color: pill.color }}>
            <span className={`status-dot ${pill.dotClass}`} style={{ backgroundColor: pill.color }} />
            <span>{pill.label}</span>
          </div>

          {/* Wake Lock Active Badge */}
          {isWakeLockActive && (
            <div className="wake-lock-pill" title="Screen awake lock is active while file transfers are in progress">
              <SunMedium size={12} strokeWidth={2} />
              <span>Awake</span>
            </div>
          )}
        </div>

        {/* Right: Sound toggle, Diagnostics, Mobile Session Button, Leave, New Room */}
        <div className="header-right-group">
          {/* Diagnostics button if debug is enabled */}
          {isDebug && (
            <button
              type="button"
              onClick={() => setShowDiagnosticsModal(true)}
              className="btn btn-secondary btn-header-tool"
              title="Open WebRTC Diagnostics"
              aria-label="Open WebRTC Diagnostics"
            >
              <Activity size={14} />
              <span className="btn-label-desktop">Diagnostics</span>
            </button>
          )}

          {/* Sound Mute/Unmute */}
          <button
            type="button"
            onClick={toggleSound}
            className="btn-icon btn-header-tool"
            title={soundActive ? 'Mute audio' : 'Unmute audio'}
            aria-label={soundActive ? 'Mute audio' : 'Unmute audio'}
          >
            {soundActive ? <Volume2 size={16} strokeWidth={1.75} /> : <VolumeX size={16} strokeWidth={1.75} />}
          </button>

          {/* Mobile "Session" Button (opens bottom sheet) */}
          {isConnected && (
            <button
              type="button"
              onClick={() => setShowMobileSidebar(true)}
              className="btn btn-secondary mobile-only-btn btn-session-sheet"
              aria-label="Open session details"
              aria-expanded={showMobileSidebar}
              title="Session details & settings"
            >
              <SlidersHorizontal size={15} strokeWidth={1.75} />
              <span className="btn-session-text">Session</span>
            </button>
          )}

          {/* Leave / Close / Minimize Room button */}
          {!isTerminated ? (
            <div className="header-actions-row">
              {onMinimize && (
                <button
                  type="button"
                  onClick={onMinimize}
                  className="btn btn-secondary btn-header-tool btn-minimize-action"
                  title="Minimize room to background"
                  aria-label="Minimize room to background"
                >
                  <Minimize2 size={14} strokeWidth={1.75} />
                  <span className="btn-label-desktop">Minimize</span>
                </button>
              )}

              {/* Waiting room owner can renew invite */}
              {roomStatus === 'waiting' && isOwner && onRenewInvite && (
                <button
                  type="button"
                  onClick={onRenewInvite}
                  className="btn btn-secondary btn-header-tool"
                  title="Generate a new invite link and QR code"
                  aria-label="New invite link"
                >
                  <Share2 size={14} strokeWidth={1.75} />
                  <span className="btn-label-desktop">New invite</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setShowCloseConfirm(true)}
                className="btn btn-secondary btn-leave-action"
                aria-label={isOwner ? 'Close Room' : 'Leave Room'}
                title={isOwner ? 'Close room' : 'Leave room'}
              >
                <LogOut size={15} strokeWidth={2} />
                <span className="btn-label-desktop">{isOwner ? 'Close room' : 'Leave room'}</span>
              </button>

              {/* Only show New room when canStartNewRoom is true (hidden while connected or waiting) */}
              {showNewRoom && (
                <button
                  type="button"
                  onClick={() => (onStartFreshSession ? onStartFreshSession() : onReset?.())}
                  className="btn btn-primary btn-new-room-action"
                  aria-label="Start New Room"
                  title="Start new room"
                >
                  <Plus size={14} strokeWidth={2} />
                  <span className="btn-label-desktop">New room</span>
                </button>
              )}
            </div>
          ) : (
            <div className="header-actions-row">
              <button
                type="button"
                onClick={onReset}
                className="btn btn-secondary"
              >
                Home
              </button>
              {showNewRoom && (
                <button
                  type="button"
                  onClick={() => (onStartFreshSession ? onStartFreshSession() : onReset?.())}
                  className="btn btn-primary"
                >
                  <Plus size={14} strokeWidth={2} />
                  <span>New room</span>
                </button>
              )}
            </div>
          )}
        </div>
      </header>

      {/* Session Expiry Warning Toast (2 minutes remaining) */}
      {expiryWarning && !isTerminated && (
        <div role="alert" aria-live="assertive" className="expiry-warning-toast">
          <div className="expiry-warning-content">
            <Clock size={16} className="expiry-warning-icon" />
            <span>Session expires in 2 minutes.</span>
          </div>
          <button
            type="button"
            onClick={onExtendSession}
            className="btn btn-primary btn-extend-session"
          >
            Extend +15m
          </button>
        </div>
      )}

      {/* Floating Clipboard Notification Toast */}
      {pasteNotice && (
        <div role="status" aria-live="polite" className="paste-toast">
          {pasteNotice}
        </div>
      )}

      {/* ====================================================================
          2. App-Shell Body Container (1fr, min-height: 0, overflow: hidden)
          ==================================================================== */}
      <div className="room-shell-body">
        {/* State A: Waiting for peer to scan QR code */}
        {roomStatus === 'waiting' && isOwner && joinToken && (
          <WaitingRoomView
            roomId={roomId}
            joinToken={joinToken}
            roomKey={roomKey}
            requirePin={requirePin}
            roomPin={roomPin}
            expiresAt={expiresAt}
            onCloseRoom={onCloseRoom || onLeaveRoom}
          />
        )}

        {/* State B: Joiner waiting for host approval or denied */}
        {(isJoinPending || joinDenied || roomStatus === 'pending_approval' || roomStatus === 'denied') && !isConnected && !isTerminated && (
          <JoinPendingView
            isPending={isJoinPending || roomStatus === 'pending_approval'}
            isDenied={joinDenied || roomStatus === 'denied'}
            errorMessage={errorMessage}
            onCancel={onCancelJoin || onLeaveRoom || onReset}
            onRetry={onRetryJoin}
          />
        )}

        {/* State B: Connected Room (3 Zones) */}
        {isConnected && !isTerminated && (
          <>
            {/* Zone 1: Left Sidebar (300px, own scroll) */}
            <RoomSidebar
              roomId={roomId}
              joinToken={joinToken}
              myDeviceName={myDeviceName}
              peerDeviceName={peerDeviceName}
              isOwner={isOwner}
              isConnected={isConnected}
              isPeerReconnecting={isPeerReconnecting}
              isP2PConnected={isP2PConnected}
              connectionType={connectionType}
              connectionStats={connectionStats}
              expiresAt={expiresAt}
              transfers={transfers}
              onCloseMobileSheet={() => setShowMobileSidebar(false)}
              onRenewInvite={onRenewInvite}
            />

            {/* Zone 2: Main Column (Segmented Tab Bar + Timeline / MediaBox + Pinned Composer) */}
            <main className="room-main-column">
              {/* State 1: Local network drop */}
              {(webrtcStatus === 'connecting' || webrtcStatus === 'disconnected') && !isPeerReconnecting && (
                <div role="status" aria-live="polite" className="reconnect-banner reconnect-banner-local">
                  <RotateCw size={14} className="spin text-brand" />
                  <span>You are reconnecting...</span>
                </div>
              )}

              {/* State 2 & 3: Peer disconnected (live countdown & host options) */}
              {isPeerReconnecting && (
                <div role="status" aria-live="polite" className="reconnect-banner reconnect-banner-peer">
                  <div className="reconnect-banner-info">
                    <Clock size={15} className="reconnect-clock-icon" />
                    <span>
                      Waiting for {peerDeviceName || 'peer'} to reconnect
                      {graceTimeLeft ? `... (${graceTimeLeft} left)` : '...'}
                    </span>
                  </div>
                  <div className="reconnect-banner-actions">
                    {isOwner && onRenewInvite && (
                      <button
                        type="button"
                        onClick={onRenewInvite}
                        className="btn btn-primary btn-renew-action"
                        title="Generate a fresh QR code and allow a new phone to join"
                      >
                        Invite another device
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setShowCloseConfirm(true)}
                      className="btn btn-secondary btn-end-early-action"
                      title="End this session now without waiting"
                    >
                      End session
                    </button>
                  </div>
                </div>
              )}

              {/* Segmented Switcher Bar: Chat vs Media */}
              <div className="room-nav-tabs" role="tablist" aria-label="Room views">
                <button
                  type="button"
                  role="tab"
                  id="tab-chat"
                  aria-selected={activeTab === 'chat'}
                  aria-controls="panel-chat"
                  className={`room-nav-tab ${activeTab === 'chat' ? 'active' : ''}`}
                  onClick={() => setActiveTab('chat')}
                >
                  <MessageSquare size={15} strokeWidth={2} />
                  <span>Chat</span>
                  {messages.length > 0 && (
                    <span className="room-tab-badge">{messages.length}</span>
                  )}
                </button>
                <button
                  type="button"
                  role="tab"
                  id="tab-media"
                  aria-selected={activeTab === 'media'}
                  aria-controls="panel-media"
                  className={`room-nav-tab ${activeTab === 'media' ? 'active' : ''}`}
                  onClick={() => setActiveTab('media')}
                >
                  <Film size={15} strokeWidth={2} />
                  <span>Media & Files</span>
                  {transfers.length > 0 && (
                    <span className="room-tab-badge">{transfers.length}</span>
                  )}
                </button>
              </div>

              {activeTab === 'chat' ? (
                <div id="panel-chat" role="tabpanel" aria-labelledby="tab-chat" className="room-tab-panel">
                  <RoomTimeline
                    messages={messages}
                    transfers={transfers}
                    myDeviceName={myDeviceName}
                    peerDeviceName={peerDeviceName}
                    onRetryTransfer={onRetryTransfer}
                    onCancelTransfer={onCancelTransfer}
                    connectionType={connectionType}
                  />

                  <div className="room-composer-wrapper">
                    {(() => {
                      const active = transfers.filter((t) => t.status === 'transferring');
                      const avgPct = active.length > 0
                        ? Math.round(active.reduce((sum, t) => sum + (t.percent || 0), 0) / active.length)
                        : null;
                      return (
                        <KeepTabOpenHint
                          activeCount={active.length}
                          percent={avgPct}
                        />
                      );
                    })()}
                    <RoomComposer
                      onSendMessage={onSendMessage}
                      onFilesSelected={onFilesSelected}
                      disabled={!isConnected}
                    />
                  </div>
                </div>
              ) : (
                <div id="panel-media" role="tabpanel" aria-labelledby="tab-media" className="room-tab-panel room-tab-panel-media">
                  <MediaBox
                    transfers={transfers}
                    onFilesSelected={onFilesSelected}
                    onRetryTransfer={onRetryTransfer}
                    onCancelTransfer={onCancelTransfer}
                    disabled={!isConnected}
                  />
                </div>
              )}
            </main>

            {/* Mobile Bottom Sheet Backdrop & Sheet */}
            {showMobileSidebar && (
              <div
                className="mobile-sheet-backdrop"
                onClick={() => setShowMobileSidebar(false)}
                aria-hidden="true"
              >
                <div
                  className="mobile-sheet-content"
                  onClick={(e) => e.stopPropagation()}
                  role="dialog"
                  aria-modal="true"
                  aria-label="Session details"
                >
                  <div className="mobile-sheet-drag-handle" />
                  <div className="mobile-sheet-header">
                    <span className="sidebar-section-title">Session Details</span>
                    <button
                      type="button"
                      onClick={() => setShowMobileSidebar(false)}
                      className="btn-icon"
                      aria-label="Close session details"
                    >
                      <X size={16} />
                    </button>
                  </div>
                  <div className="mobile-sheet-body">
                    <RoomSidebar
                      roomId={roomId}
                      joinToken={joinToken}
                      myDeviceName={myDeviceName}
                      peerDeviceName={peerDeviceName}
                      isOwner={isOwner}
                      isConnected={isConnected}
                      isPeerReconnecting={isPeerReconnecting}
                      isP2PConnected={isP2PConnected}
                      connectionType={connectionType}
                      connectionStats={connectionStats}
                      expiresAt={expiresAt}
                      transfers={transfers}
                      onCloseMobileSheet={() => setShowMobileSidebar(false)}
                      onRenewInvite={onRenewInvite}
                    />
                  </div>
                </div>
              </div>
            )}
          </>
        )}

        {/* State C: Terminated / Expired / Closed Banner */}
        {isTerminated && (
          <div className="terminated-card" role="alert">
            <div className="terminated-icon-tile">
              {roomStatus === 'expired' || errorCode === 'ROOM_EXPIRED' ? (
                <Clock size={28} strokeWidth={1.75} />
              ) : errorCode === 'TOKEN_USED' || errorCode === 'ROOM_FULL' || errorCode === 'SESSION_MOVED_ON' ? (
                <AlertCircle size={28} strokeWidth={1.75} />
              ) : roomStatus === 'error' ? (
                <AlertCircle size={28} strokeWidth={1.75} />
              ) : (
                <LogOut size={28} strokeWidth={1.75} />
              )}
            </div>

            <h2 className="terminated-heading">
              {errorCode === 'TOKEN_USED'
                ? 'Link Already Used'
                : errorCode === 'ROOM_FULL'
                ? 'Room Currently In Use'
                : errorCode === 'SESSION_MOVED_ON'
                ? 'Session Moved On'
                : errorCode === 'INVALID_REJOIN'
                ? 'Session Timed Out'
                : roomStatus === 'expired' || errorCode === 'ROOM_EXPIRED'
                ? 'Session Expired'
                : roomStatus === 'error'
                ? 'Connection Error'
                : 'Room Ended'}
            </h2>

            <p className="terminated-caption">
              {sanitizeDisplayError(errorMessage) ||
                (errorCode === 'TOKEN_USED'
                  ? "This link has already been used. Ask the host to tap 'Invite another device' for a fresh QR."
                  : errorCode === 'ROOM_FULL'
                  ? 'This room is currently in use. Try again in a moment, or start your own room.'
                  : errorCode === 'SESSION_MOVED_ON'
                  ? 'This session has moved on. The host may have invited another device.'
                  : errorCode === 'INVALID_REJOIN'
                  ? 'Session timed out while you were away.'
                  : roomStatus === 'expired'
                  ? 'This session expired.'
                  : 'The connection has closed. For your security, temporary room data has been discarded.')}
            </p>

            <div className="terminated-actions">
              {errorCode === 'ROOM_FULL' || errorCode === 'JOIN_DENIED' ? (
                <>
                  {onRetryJoin && (
                    <button type="button" onClick={onRetryJoin} className="btn btn-primary">
                      <RotateCw size={15} />
                      <span>Try again</span>
                    </button>
                  )}
                  <button type="button" onClick={() => (onStartFreshSession ? onStartFreshSession() : onReset?.())} className="btn btn-secondary">
                    <Plus size={15} />
                    <span>Start your own room</span>
                  </button>
                </>
              ) : errorCode === 'TOKEN_USED' ? (
                <>
                  <button type="button" onClick={onReset} className="btn btn-secondary">
                    Return to Home
                  </button>
                  <button type="button" onClick={() => (onStartFreshSession ? onStartFreshSession() : onReset?.())} className="btn btn-primary">
                    <Plus size={15} />
                    <span>Start your own room</span>
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => (onStartFreshSession ? onStartFreshSession() : onReset?.())}
                    className="btn btn-primary"
                  >
                    <Plus size={16} strokeWidth={2} />
                    <span>
                      {errorCode === 'SESSION_MOVED_ON' || errorCode === 'INVALID_REJOIN'
                        ? 'Start a new transfer'
                        : roomStatus === 'error'
                        ? 'Retry Connection'
                        : 'Create a New Room'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={onReset}
                    className="btn btn-secondary"
                  >
                    Return to Home
                  </button>
                </>
              )}
            </div>
          </div>
        )}

        {/* State D: Connecting to signaling network */}
        {roomStatus === 'connecting' && (
          <div className="connecting-card">
            <BeamTransferAnimation variant="full" />
            <h2 className="connecting-heading">Establishing room</h2>
            <p className="connecting-caption">Connecting to signaling network and generating private keys…</p>
            <div className="connecting-actions">
              <button
                type="button"
                onClick={() => (onStartFreshSession ? onStartFreshSession() : onReset?.())}
                className="btn btn-secondary"
              >
                Retry
              </button>
              <button
                type="button"
                onClick={onReset}
                className="btn btn-ghost"
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Confirmation Modal for Leaving/Closing */}
      {showCloseConfirm && (
        <div className="modal-backdrop" onClick={() => setShowCloseConfirm(false)}>
          <div
            className="modal-box"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-labelledby="close-modal-title"
          >
            <h3 id="close-modal-title" className="modal-title">
              {isOwner ? 'Close this room?' : 'Leave this room?'}
            </h3>
            <p className="modal-caption">
              {isOwner
                ? 'Closing the room will immediately disconnect the other device and discard any unsaved files.'
                : 'Leaving the room will end this transfer session.'}
            </p>
            <div className="modal-actions">
              <button
                type="button"
                onClick={() => setShowCloseConfirm(false)}
                className="btn btn-secondary"
              >
                Stay in room
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowCloseConfirm(false);
                  if (isOwner && onCloseRoom) {
                    onCloseRoom();
                  } else if (onLeaveRoom) {
                    onLeaveRoom();
                  }
                }}
                className="btn btn-primary btn-danger-action"
              >
                {isOwner ? 'Yes, close room' : 'Yes, leave room'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Diagnostics Modal for ?debug=1 */}
      {showDiagnosticsModal && (
        <div className="modal-backdrop" onClick={() => setShowDiagnosticsModal(false)}>
          <div
            className="modal-box diagnostics-modal"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-labelledby="diag-title"
          >
            <div className="modal-header-row">
              <h3 id="diag-title" className="modal-title">Network Diagnostics</h3>
              <button
                type="button"
                onClick={() => setShowDiagnosticsModal(false)}
                className="btn-icon"
                aria-label="Close diagnostics"
              >
                <X size={16} />
              </button>
            </div>
            <div className="diagnostics-content">
              <div className="diag-row">
                <span>Room ID:</span>
                <code>{roomId}</code>
              </div>
              <div className="diag-row">
                <span>Signaling Status:</span>
                <code>{roomStatus}</code>
              </div>
              <div className="diag-row">
                <span>WebRTC Status:</span>
                <code>{webrtcStatus}</code>
              </div>
              <div className="diag-row">
                <span>Transport Mode:</span>
                <code>{isP2PConnected ? (connectionType === 'relay' ? 'WebRTC (Via TURN)' : `Direct (${connectionType})`) : 'Server relay (WebSocket)'}</code>
              </div>
              {connectionStats && (
                <div className="diag-row">
                  <span>Round Trip Time (RTT):</span>
                  <code>{Math.round(connectionStats.rtt || 0)} ms</code>
                </div>
              )}
            </div>
            <div className="modal-actions">
              <button
                type="button"
                onClick={() => setShowDiagnosticsModal(false)}
                className="btn btn-secondary"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Host Approval Modal (when a guest requests entry) */}
      {pendingJoinRequest && (
        <JoinApprovalModal
          request={pendingJoinRequest}
          onApprove={onApproveJoin}
          onDeny={onDenyJoin}
        />
      )}

      {/* Guest PIN Prompt Modal (when room requires access PIN) */}
      {pinRequired && (
        <PinPromptModal
          onSubmitPin={onSubmitPin}
          onCancel={onLeaveRoom || onReset}
          errorMessage={pinError}
          attemptsRemaining={pinAttemptsRemaining}
        />
      )}
    </div>
  );
}
