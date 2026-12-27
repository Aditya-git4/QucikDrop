import React, { useEffect, useState, useMemo } from 'react';
import './beamTransfer.css';

function detectIsMobileDevice() {
  if (typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '')) {
    return true;
  }
  if (typeof window !== 'undefined' && window.innerWidth < 768) {
    return true;
  }
  return false;
}

/**
 * Clean inline SVG device glyph (computer or phone).
 */
function DeviceGlyph({ kind, x, y }) {
  if (kind === 'phone') {
    return (
      <g transform={`translate(${x}, ${y})`}>
        <rect x="-12" y="-20" width="24" height="40" rx="5" fill="var(--color-bg-surface-1)" stroke="var(--border-highlight)" strokeWidth="1.6" />
        <line x1="-4" y1="14" x2="4" y2="14" stroke="var(--border-highlight)" strokeWidth="1.5" strokeLinecap="round" />
      </g>
    );
  }
  return (
    <g transform={`translate(${x}, ${y})`}>
      <rect x="-24" y="-17" width="48" height="30" rx="4" fill="var(--color-bg-surface-1)" stroke="var(--border-highlight)" strokeWidth="1.6" />
      <line x1="-10" y1="18" x2="10" y2="18" stroke="var(--border-highlight)" strokeWidth="2" strokeLinecap="round" />
      <line x1="0" y1="13" x2="0" y2="18" stroke="var(--border-highlight)" strokeWidth="1.6" />
    </g>
  );
}

/**
 * BeamTransferAnimation
 * Shows a file turning into a beam of light, passing through a wireframe globe,
 * and arriving on the other device (desktop -> phone or phone -> desktop).
 *
 * - variant="full": used on the "Establishing room" screen with an honest elapsed timer & estimate
 * - variant="compact": small inline strip used while files are actively transferring
 *
 * @param {{
 *   variant?: 'full' | 'compact',
 *   activeCount?: number,
 *   percent?: number | null,
 *   statusLabel?: string
 * }} props
 */
export function BeamTransferAnimation({
  variant = 'full',
  activeCount = 0,
  percent = null,
  statusLabel = ''
}) {
  const isMobile = useMemo(() => detectIsMobileDevice(), []);
  const sourceKind = isMobile ? 'phone' : 'desktop';
  const targetKind = isMobile ? 'desktop' : 'phone';

  const [elapsedMs, setElapsedMs] = useState(0);

  useEffect(() => {
    if (variant !== 'full') return;
    const startedAt = Date.now();
    const timer = setInterval(() => {
      setElapsedMs(Date.now() - startedAt);
    }, 200);
    return () => clearInterval(timer);
  }, [variant]);

  if (variant === 'compact') {
    const label = statusLabel || (
      activeCount > 1
        ? `Transferring ${activeCount} files${percent !== null ? ` · ${percent}%` : ''} — keep this tab open`
        : `Transferring file${percent !== null ? ` · ${percent}%` : ''} — keep this tab open`
    );

    return (
      <div className="beam-compact" role="status" aria-live="polite">
        <svg className="beam-compact-svg" viewBox="0 0 96 22" aria-hidden="true">
          {/* Source mini device */}
          {sourceKind === 'phone' ? (
            <rect x="3" y="4" width="8" height="14" rx="2" fill="var(--color-bg-surface-1)" stroke="var(--border-highlight)" strokeWidth="1.2" />
          ) : (
            <rect x="1" y="5" width="12" height="9" rx="1.5" fill="var(--color-bg-surface-1)" stroke="var(--border-highlight)" strokeWidth="1.2" />
          )}

          {/* Rail */}
          <line x1="16" y1="11" x2="80" y2="11" stroke="var(--border-medium)" strokeWidth="1" strokeDasharray="2 3" />

          {/* Moving beam */}
          <rect className="beam-compact-pulse" x="16" y="9.5" width="12" height="3" rx="1.5" />

          {/* Mini globe */}
          <circle className="beam-compact-globe" cx="48" cy="11" r="6" strokeWidth="1.2" />
          <ellipse cx="48" cy="11" rx="2.5" ry="6" fill="none" stroke="var(--color-brand)" strokeWidth="0.9" opacity="0.6" />

          {/* Target mini device */}
          {targetKind === 'phone' ? (
            <rect x="85" y="4" width="8" height="14" rx="2" fill="var(--color-bg-surface-1)" stroke="var(--border-highlight)" strokeWidth="1.2" />
          ) : (
            <rect x="83" y="5" width="12" height="9" rx="1.5" fill="var(--color-bg-surface-1)" stroke="var(--border-highlight)" strokeWidth="1.2" />
          )}
        </svg>
        <span className="beam-compact-text">{label}</span>
      </div>
    );
  }

  const elapsedSec = elapsedMs / 1000;
  let estimateText = 'Usually 1–3s';
  let barScale = Math.min(0.45, 0.08 + elapsedSec * 0.12);

  if (elapsedSec >= 4 && elapsedSec < 12) {
    estimateText = 'Waking server — free hosting can take a few seconds';
    barScale = Math.min(0.72, 0.45 + (elapsedSec - 4) * 0.03);
  } else if (elapsedSec >= 12) {
    estimateText = 'Still waking up — usually under 50s on free plan';
    barScale = Math.min(0.92, 0.72 + (elapsedSec - 12) * 0.005);
  }

  return (
    <div className="beam-stage" role="status" aria-live="polite">
      <svg className="beam-svg" viewBox="0 0 360 104" aria-hidden="true">
        {/* Source device */}
        <DeviceGlyph kind={sourceKind} x={48} y={54} />

        {/* Left & right beam rails */}
        <line className="beam-rail" x1="76" y1="52" x2="150" y2="52" />
        <line className="beam-rail" x1="210" y1="52" x2="284" y2="52" />

        {/* Moving light beams */}
        <rect className="beam-pulse-left" x="72" y="49.5" width="22" height="5" rx="2.5" />
        <rect className="beam-pulse-right" x="208" y="49.5" width="22" height="5" rx="2.5" />

        {/* Wireframe globe */}
        <circle className="beam-globe-ring" cx="180" cy="52" r="28" strokeWidth="1.4" />
        <ellipse className="beam-globe-lat" cx="180" cy="52" rx="28" ry="10" strokeWidth="1" />
        <ellipse className="beam-globe-meridian" cx="180" cy="52" rx="14" ry="28" strokeWidth="1.2" />
        <ellipse className="beam-globe-meridian beam-globe-meridian-2" cx="180" cy="52" rx="14" ry="28" strokeWidth="1.2" />
        <circle className="beam-globe-core" cx="180" cy="52" r="4" />

        {/* Launching file from source */}
        <g className="beam-file-send">
          <rect x="40" y="40" width="16" height="20" rx="2.5" fill="var(--color-brand)" />
          <line x1="44" y1="47" x2="52" y2="47" stroke="var(--color-brand-contrast, #fff)" strokeWidth="1.4" strokeLinecap="round" />
          <line x1="44" y1="52" x2="50" y2="52" stroke="var(--color-brand-contrast, #fff)" strokeWidth="1.4" strokeLinecap="round" />
        </g>

        {/* Target device */}
        <DeviceGlyph kind={targetKind} x={312} y={54} />

        {/* Arriving file on target */}
        <g className="beam-file-receive">
          <rect x="304" y="40" width="16" height="20" rx="2.5" fill="var(--color-brand)" />
          <line x1="308" y1="47" x2="316" y2="47" stroke="var(--color-brand-contrast, #fff)" strokeWidth="1.4" strokeLinecap="round" />
          <line x1="308" y1="52" x2="314" y2="52" stroke="var(--color-brand-contrast, #fff)" strokeWidth="1.4" strokeLinecap="round" />
        </g>
      </svg>

      <div className="beam-eta-bar">
        <div className="beam-eta-track">
          <div
            className="beam-eta-fill"
            style={{ transform: `scaleX(${barScale.toFixed(3)})` }}
          />
        </div>
        <div className="beam-eta-meta">
          <span>{estimateText}</span>
          <span className="beam-eta-elapsed">{elapsedSec.toFixed(1)}s</span>
        </div>
      </div>
    </div>
  );
}
