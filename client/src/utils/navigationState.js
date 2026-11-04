/**
 * Navigation and Minimization State Helpers
 * Used to manage view transitions between 'home' and 'room',
 * calculate unread messages while minimized, and format active transfer progress.
 */

/**
 * Determine the current active view.
 * @param {boolean} hasActiveSession
 * @param {boolean} sessionMinimized
 * @returns {'home' | 'room'}
 */
export function resolveCurrentView(hasActiveSession, sessionMinimized) {
  if (hasActiveSession && !sessionMinimized) {
    return 'room';
  }
  return 'home';
}

/**
 * Calculate active transfer progress percentage.
 * @param {Array<{ status: string, bytesTransferred: number, size: number, name: string }>} transfers
 * @returns {{ isTransferActive: boolean, activeTransfer: any | null, progressPct: number }}
 */
export function calculateTransferProgress(transfers = []) {
  const activeTransfer = transfers.find((t) => t.status === 'transferring') || null;
  if (!activeTransfer || !activeTransfer.size || activeTransfer.size <= 0) {
    return {
      isTransferActive: false,
      activeTransfer: null,
      progressPct: 0
    };
  }

  const pct = Math.max(0, Math.min(100, Math.round((activeTransfer.bytesTransferred / activeTransfer.size) * 100)));
  return {
    isTransferActive: true,
    activeTransfer,
    progressPct: pct
  };
}

/**
 * Calculate new unread count when messages arrive while minimized.
 * @param {number} totalMessages
 * @param {number} lastSeenCount
 * @param {boolean} isMinimized
 * @returns {number}
 */
export function calculateUnreadCount(totalMessages, lastSeenCount, isMinimized) {
  if (!isMinimized) return 0;
  return Math.max(0, totalMessages - lastSeenCount);
}

/**
 * Determine status color and label for the minimized session bubble/banner.
 * @param {string} roomStatus
 * @param {boolean} isPeerReconnecting
 * @param {boolean} isP2PConnected
 * @returns {{ label: string, color: string, dotClass: string }}
 */
export function getSessionStatusMeta(roomStatus, isPeerReconnecting, isP2PConnected) {
  if (isPeerReconnecting) {
    return {
      label: 'Peer reconnecting',
      color: '#fbbf24',
      dotClass: 'status-dot-reconnecting'
    };
  }
  if (roomStatus === 'connected') {
    return {
      label: isP2PConnected ? 'Direct P2P' : 'Relayed',
      color: 'var(--color-lime)',
      dotClass: 'status-dot-connected'
    };
  }
  if (roomStatus === 'waiting') {
    return {
      label: 'Waiting for peer',
      color: '#38bdf8',
      dotClass: 'status-dot-waiting'
    };
  }
  return {
    label: 'Session active',
    color: 'var(--color-text-muted)',
    dotClass: 'status-dot-idle'
  };
}

/**
 * Determine if a session is currently live.
 * A session is live if:
 * 1. A peer is currently connected, OR
 * 2. The peer is reconnecting inside the active grace period window, OR
 * 3. Any transfer is active, paused, or queued (resumable).
 *
 * @param {{
 *   roomStatus?: string,
 *   isPeerReconnecting?: boolean,
 *   peerGraceDeadline?: number | null,
 *   transfers?: Array<{ status: string }>
 * }} sessionState
 * @returns {boolean}
 */
export function isSessionLive(sessionState = {}) {
  const {
    roomStatus = 'idle',
    isPeerReconnecting = false,
    peerGraceDeadline = null,
    transfers = []
  } = sessionState || {};

  // Check transfers: active, paused, or queued
  const hasLiveTransfer = Array.isArray(transfers) && transfers.some(
    (t) => t.status === 'transferring' || t.status === 'paused' || t.status === 'queued'
  );
  if (hasLiveTransfer) return true;

  // A peer is connected
  if (roomStatus === 'connected') return true;

  // Peer is actively reconnecting within the grace window
  if (isPeerReconnecting) {
    if (!peerGraceDeadline) return true;
    if (Date.now() < peerGraceDeadline) return true;
  }

  return false;
}

/**
 * Central selector to determine if "New Room" action should be shown.
 *
 * Rules:
 * - While sessionLive: HIDE every New room action.
 * - Waiting room (no peer yet): HIDE New room (show New invite and Close room).
 * - Joining / connecting / pending approval / waiting PIN: HIDE New room.
 * - Show New room when the session is NOT live:
 *   - Room was closed, expired, or errored.
 *   - Peer has been disconnected beyond the reconnect window.
 *   - Session has completely ended or is idle.
 *
 * @param {{
 *   roomStatus?: string,
 *   isPeerReconnecting?: boolean,
 *   peerGraceDeadline?: number | null,
 *   transfers?: Array<{ status: string }>
 * }} sessionState
 * @returns {boolean}
 */
export function canStartNewRoom(sessionState = {}) {
  if (!sessionState) return true;

  // If session is live (connected, reconnecting in grace, or transfer active), hide New room
  if (isSessionLive(sessionState)) return false;

  const { roomStatus = 'idle' } = sessionState;

  // In waiting room (no peer yet), connecting, or join negotiation, hide New room
  if (
    roomStatus === 'waiting' ||
    roomStatus === 'connecting' ||
    roomStatus === 'pending_approval' ||
    roomStatus === 'waiting_pin' ||
    roomStatus === 'denied'
  ) {
    return false;
  }

  // Session has ended, closed, expired, errored, or is idle
  return true;
}
