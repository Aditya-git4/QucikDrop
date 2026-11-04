import React from 'react';
import { Radio, ArrowUpRight, LogOut, ArrowRight, Clock } from 'lucide-react';
import { calculateTransferProgress, getSessionStatusMeta } from '../utils/navigationState.js';

/**
 * Top banner displayed on Home when an active room session is minimized.
 * Allows quick return to the room or terminating the session.
 */
export function ActiveSessionBanner({
  roomStatus,
  isPeerReconnecting = false,
  isP2PConnected = false,
  peerDeviceName = '',
  transfers = [],
  unreadCount = 0,
  onExpand,
  onEndSession
}) {
  const { isTransferActive, activeTransfer, progressPct } = calculateTransferProgress(transfers);
  const statusMeta = getSessionStatusMeta(roomStatus, isPeerReconnecting, isP2PConnected);

  let subtitleText = '';
  if (isTransferActive && activeTransfer) {
    subtitleText = `Transferring ${activeTransfer.name} • ${progressPct}%`;
  } else if (isPeerReconnecting) {
    subtitleText = `Waiting for ${peerDeviceName || 'peer'} to reconnect...`;
  } else if (roomStatus === 'connected') {
    subtitleText = peerDeviceName ? `Connected to ${peerDeviceName}` : 'Connected to peer';
  } else if (roomStatus === 'waiting') {
    subtitleText = 'Waiting for peer to scan QR code or open link';
  } else {
    subtitleText = 'Session running in background';
  }

  return (
    <aside className="active-session-banner" role="status" aria-live="polite">
      <div className="session-banner-info">
        <div className="session-banner-icon-badge">
          <Radio size={16} className="session-banner-radio" />
          <span className={`status-dot ${statusMeta.dotClass}`} style={{ backgroundColor: statusMeta.color }} />
        </div>
        <div className="session-banner-text">
          <div className="session-banner-title-row">
            <span className="session-banner-title">Active session in progress</span>
            {unreadCount > 0 && (
              <span className="session-unread-tag">
                {unreadCount} new message{unreadCount > 1 ? 's' : ''}
              </span>
            )}
            {isTransferActive && (
              <span className="session-progress-tag">
                {progressPct}%
              </span>
            )}
          </div>
          <p className="session-banner-subtitle">{subtitleText}</p>
        </div>
      </div>

      <div className="session-banner-actions">
        <button
          type="button"
          onClick={onExpand}
          className="btn btn-primary session-banner-expand-btn"
          aria-label="Return to active room"
        >
          <span>Return to room</span>
          <ArrowUpRight size={14} strokeWidth={2} />
        </button>
        <button
          type="button"
          onClick={onEndSession}
          className="btn btn-secondary session-banner-close-btn"
          aria-label="End session"
          title="End session and leave room"
        >
          <LogOut size={13} strokeWidth={1.75} />
          <span>End</span>
        </button>
      </div>
    </aside>
  );
}
