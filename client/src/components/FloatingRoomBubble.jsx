import React from 'react';
import { Radio, ArrowUpRight, MessageSquare } from 'lucide-react';
import { calculateTransferProgress, getSessionStatusMeta } from '../utils/navigationState.js';

/**
 * Floating Minimized Bubble
 * Rendered when the room session is active but minimized to the Home view.
 * Features:
 * - Live circular SVG transfer progress ring
 * - Unread messages badge
 * - Live connection status dot
 * - Click or keyboard (Enter/Space) to expand room back into view
 */
export function FloatingRoomBubble({
  roomStatus,
  isPeerReconnecting = false,
  isP2PConnected = false,
  peerDeviceName = '',
  transfers = [],
  unreadCount = 0,
  onExpand,
  heroTheme = 'solar'
}) {
  const { isTransferActive, activeTransfer, progressPct } = calculateTransferProgress(transfers);
  const statusMeta = getSessionStatusMeta(roomStatus, isPeerReconnecting, isP2PConnected);

  const radius = 25;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = isTransferActive
    ? circumference * (1 - progressPct / 100)
    : circumference;

  const tooltipText = isTransferActive && activeTransfer
    ? `QuickDrop: Transferring ${activeTransfer.name} (${progressPct}%) — Click to expand`
    : unreadCount > 0
    ? `QuickDrop: ${unreadCount} new message${unreadCount > 1 ? 's' : ''} — Click to expand`
    : peerDeviceName
    ? `QuickDrop: Active session with ${peerDeviceName} — Click to expand`
    : 'QuickDrop: Active session — Click to expand';

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onExpand();
    }
  };

  return (
    <div
      className="floating-room-bubble"
      role="button"
      tabIndex={0}
      onClick={onExpand}
      onKeyDown={handleKeyDown}
      title={tooltipText}
      aria-label={tooltipText}
      data-hero-theme={heroTheme}
      data-transferring={isTransferActive}
    >
      {/* Ambient halo glow */}
      <div className="bubble-ambient-glow" aria-hidden="true" />

      {/* SVG Progress Ring */}
      <svg className="bubble-svg-ring" width="58" height="58" viewBox="0 0 58 58" aria-hidden="true">
        {/* Background track */}
        <circle
          cx="29"
          cy="29"
          r={radius}
          fill="none"
          stroke="rgba(255, 255, 255, 0.12)"
          strokeWidth="3"
        />
        {/* Animated active progress */}
        {isTransferActive && (
          <circle
            cx="29"
            cy="29"
            r={radius}
            fill="none"
            stroke="var(--color-brand)"
            strokeWidth="3.5"
            strokeDasharray={circumference}
            strokeDashoffset={strokeDashoffset}
            strokeLinecap="round"
            transform="rotate(-90 29 29)"
            style={{ transition: 'stroke-dashoffset 300ms ease' }}
          />
        )}
      </svg>

      {/* Center Icon or Progress Percentage */}
      <div className="bubble-center-content">
        {isTransferActive ? (
          <span className="bubble-progress-pct">{progressPct}%</span>
        ) : (
          <Radio size={20} className="bubble-icon" strokeWidth={2} />
        )}
      </div>

      {/* Connection Status Indicator Dot */}
      <span
        className={`bubble-status-dot ${statusMeta.dotClass}`}
        style={{ backgroundColor: statusMeta.color }}
        aria-hidden="true"
      />

      {/* Unread Messages Badge */}
      {unreadCount > 0 && (
        <span className="bubble-unread-badge" aria-label={`${unreadCount} unread messages`}>
          {unreadCount > 9 ? '9+' : unreadCount}
        </span>
      )}
    </div>
  );
}
