import React from 'react';
import './skeleton.css';

/**
 * Full room shell skeleton shown while the lazy-loaded Room chunk downloads.
 */
export function RoomSkeleton() {
  return (
    <div className="qd-room-skeleton" role="status" aria-live="polite" aria-label="Loading room">
      <div className="qd-skel qd-room-skeleton-header" />
      <div className="qd-room-skeleton-grid">
        <div className="qd-skel qd-room-skeleton-qr" />
        <div className="qd-room-skeleton-body">
          <div className="qd-skel qd-skel-title" />
          <div className="qd-skel qd-skel-line" />
          <div className="qd-skel qd-skel-line short" />
          <div className="qd-skel qd-skel-input" />
          <div className="qd-skel-row">
            <div className="qd-skel qd-skel-btn" />
            <div className="qd-skel qd-skel-btn" />
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Compact 200x200 QR placeholder shown until the invite URL canvas finishes rendering.
 */
export function QrSkeleton() {
  return <div className="qd-skel qd-qr-skeleton" aria-label="Generating QR code" />;
}
