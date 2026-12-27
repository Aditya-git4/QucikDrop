import React, { useEffect, useRef, useState, useMemo } from 'react';
import { DeviceAvatar } from '../avatar/DeviceAvatar.jsx';
import './radar.css';

/**
 * RadarField component.
 * - 4 to 5 concentric rings with decreasing opacity and faint tick marks.
 * - Rotating sweep: a conic-gradient wedge rotated with CSS transform (8s linear loop).
 * - Avatars positioned along rings by angle (clockwise from 12 o'clock) and radius.
 * - Pings synchronized with sweep passing angle:
 *     animation-delay = calc(var(--angle) / 360 * var(--sweep-duration))
 * - Scroll-driven scatter: avatars drift outward along outward vector (--dx, --dy, --rot) as --p goes from 0 to 1.
 * - Pause when tab hidden, off-screen (IntersectionObserver), or prefers-reduced-motion.
 * - Uses existing theme tokens so Solar, Cosmic, dark and light modes all work automatically.
 *
 * @param {{
 *   avatars?: Array<{
 *     id?: string,
 *     name: string,
 *     angle: number, // 0 to 360 degrees, clockwise from 12 o'clock
 *     ring?: number, // 1 to 4
 *     distance?: number, // 0.1 to 1.0 (relative to radar radius)
 *     label?: string,
 *     mood?: 'happy' | 'curious' | 'worried' | 'sleepy' | 'packet' | 'carrying' | 'neutral',
 *     size?: number
 *   }>,
 *   sweepDuration?: number, // seconds, default 8
 *   isSweeping?: boolean,
 *   scatterProgress?: number, // 0 to 1
 *   children?: React.ReactNode,
 *   className?: string,
 *   style?: React.CSSProperties,
 *   centerRadius?: number, // px, reserved clear space in the center for headline/children
 *   onAvatarClick?: (avatar: any) => void
 * }} props
 */
export function RadarField({
  avatars = [],
  sweepDuration = 8,
  isSweeping = true,
  scatterProgress = 0,
  children,
  className = '',
  style = {},
  centerRadius = 140,
  onAvatarClick
}) {
  const containerRef = useRef(null);
  const [isVisible, setIsVisible] = useState(true);
  const [isTabActive, setIsTabActive] = useState(true);
  const [isMobile, setIsMobile] = useState(false);

  // Responsive device check (desktop max 14 avatars, mobile max 8 avatars)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const checkMobile = () => {
      setIsMobile(window.innerWidth < 768);
    };
    checkMobile();
    window.addEventListener('resize', checkMobile, { passive: true });
    return () => window.removeEventListener('resize', checkMobile);
  }, []);

  // IntersectionObserver to pause animations when off-screen
  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        setIsVisible(entry.isIntersecting);
      },
      { threshold: 0.05 }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Document visibility listener to pause when tab is inactive
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const handleVisibility = () => {
      setIsTabActive(!document.hidden);
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, []);

  // Filter avatars: max 14 on desktop, max 8 on mobile per hard rule
  const visibleAvatars = useMemo(() => {
    const limit = isMobile ? 8 : 14;
    return avatars.slice(0, limit);
  }, [avatars, isMobile]);

  const activeRunning = isSweeping && isVisible && isTabActive;

  return (
    <div
      ref={containerRef}
      className={`radar-field-container ${className} ${activeRunning ? 'radar-active' : 'radar-paused'}`}
      style={{
        '--sweep-duration': `${sweepDuration}s`,
        '--p': scatterProgress,
        ...style
      }}
      aria-hidden="true"
    >
      {/* 1. Concentric Radar Rings & Cardinal Axes */}
      <div className="radar-grid-rings">
        <div className="radar-ring radar-ring-1" />
        <div className="radar-ring radar-ring-2" />
        <div className="radar-ring radar-ring-3" />
        <div className="radar-ring radar-ring-4" />
        <div className="radar-ring radar-ring-5" />

        {/* Faint crosshairs & 30-deg radial tick marks */}
        <div className="radar-axis radar-axis-v" />
        <div className="radar-axis radar-axis-h" />
        <div className="radar-axis radar-axis-d1" />
        <div className="radar-axis radar-axis-d2" />
      </div>

      {/* 2. Rotating Sweep Wedge (Conic-gradient rotated with transform) */}
      {isSweeping && (
        <div
          className="radar-sweep-blade"
          style={{
            animationDuration: `${sweepDuration}s`
          }}
        />
      )}

      {/* 3. Center Slot (for Headline, Mascot, or QR Code) */}
      {children && (
        <div className="radar-center-content">
          {children}
        </div>
      )}

      {/* 4. Avatars placed on rings */}
      <div className="radar-avatar-layer">
        {visibleAvatars.map((item, idx) => {
          const angle = item.angle ?? ((idx * (360 / visibleAvatars.length)) % 360);
          const rad = (angle * Math.PI) / 180;

          // Adaptive orbital radius based on device:
          // Keeps avatars in an airy outer ring framing the hero content without text collision.
          const rx = isMobile ? 38 : 42; // horizontal orbital radius %
          const ry = isMobile ? 42 : 39; // vertical orbital radius %

          const leftPct = 50 + (Math.sin(rad) * rx);
          const topPct = 50 - (Math.cos(rad) * ry);

          // Scatter outward delta along outward vector for scroll scatter
          const scatterDist = isMobile ? 180 : 320;
          const dx = Math.round(Math.sin(rad) * scatterDist);
          const dy = Math.round(-Math.cos(rad) * scatterDist);
          const rot = ((idx * 17) % 24) - 12; // -12deg to +12deg

          // Ping delay mathematically synchronized with sweep reaching this angle
          const pingDelaySec = (angle / 360) * sweepDuration;
          const avatarSize = item.size || (isMobile ? 34 : 44);

          return (
            <div
              key={item.id || `radar-av-${idx}-${item.name}`}
              className="radar-avatar-slot"
              style={{
                left: `${leftPct}%`,
                top: `${topPct}%`,
                '--dx': `${dx}px`,
                '--dy': `${dy}px`,
                '--rot': `${rot}deg`,
                '--ping-delay': `${pingDelaySec}s`,
                '--angle': angle,
                animationDelay: `${pingDelaySec}s`
              }}
              onClick={() => onAvatarClick && onAvatarClick(item)}
            >
              {/* Synchronized Ping Pulse Ring */}
              <div
                className="radar-avatar-ping-glow"
                style={{
                  animationDelay: `${pingDelaySec}s`,
                  animationDuration: `${sweepDuration}s`
                }}
              />

              {/* Avatar Mascot */}
              <div className="radar-avatar-ping-target">
                <DeviceAvatar
                  name={item.name}
                  size={avatarSize}
                  mood={item.mood || 'happy'}
                  alt={item.name}
                />
              </div>

              {/* Optional Device Name Pill */}
              {item.label && (
                <span className="radar-avatar-label">
                  {item.label}
                </span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
