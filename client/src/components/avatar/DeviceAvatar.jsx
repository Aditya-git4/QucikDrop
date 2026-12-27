import React, { useMemo } from 'react';
import './avatar.css';

/**
 * Deterministic integer hash from string.
 * FNV-1a 32-bit algorithm.
 */
function hashString(str = '') {
  let hash = 2166136261;
  const s = String(str || 'quickdrop');
  for (let i = 0; i < s.length; i++) {
    hash ^= s.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash);
}

/**
 * Soft flat color palettes (tile background, mascot body, outline/features, blush).
 */
const PALETTES = [
  { tile: '#e5ece6', body: '#588174', dark: '#283d37', blush: '#f4978e', acc: '#84a98c' }, // Sage
  { tile: '#e1edf7', body: '#4a8bc2', dark: '#1e3852', blush: '#ffb4a2', acc: '#64b5f6' }, // Sky
  { tile: '#f1e6ee', body: '#9d6387', dark: '#422238', blush: '#f8a5a5', acc: '#c38eb4' }, // Mauve
  { tile: '#faece4', body: '#d9745b', dark: '#46271e', blush: '#f4845f', acc: '#f28e2b' }, // Peach
  { tile: '#ebe7f7', body: '#7362c9', dark: '#2c225a', blush: '#f7a8b8', acc: '#9d8df1' }, // Lavender
  { tile: '#fbf2dd', body: '#d49633', dark: '#47310e', blush: '#f18c8e', acc: '#f4b251' }, // Amber
  { tile: '#e0f3ec', body: '#3e9b7b', dark: '#174032', blush: '#f28482', acc: '#52b788' }, // Mint
  { tile: '#fae7ec', body: '#cf637e', dark: '#4d1c28', blush: '#f07167', acc: '#e07a5f' }  // Rose
];

/**
 * Cute, original mascot DeviceAvatar component.
 * Deterministically generated from name/id, driven by props only.
 * 
 * @param {{
 *   name?: string,
 *   size?: 24 | 32 | 48 | 64 | 96 | number,
 *   mood?: 'happy' | 'curious' | 'worried' | 'sleepy' | 'packet' | 'carrying' | 'neutral',
 *   className?: string,
 *   style?: React.CSSProperties,
 *   alt?: string,
 *   isDecorative?: boolean,
 *   onClick?: () => void
 * }} props
 */
export function DeviceAvatar({
  name = 'Device',
  size = 48,
  mood = 'happy',
  className = '',
  style = {},
  alt = '',
  isDecorative = false,
  onClick
}) {
  const hash = useMemo(() => hashString(name), [name]);

  const palette = PALETTES[hash % PALETTES.length];
  const shapeType = (hash >> 3) % 6; // 6 body shapes
  const accessoryType = (hash >> 6) % 8; // 8 accessories
  const blinkDelay = ((hash >> 9) % 30) / 10; // 0 to 3.0s
  const blinkDuration = 4.5 + (((hash >> 12) % 25) / 10); // 4.5 to 7.0s
  const bobOffset = ((hash >> 15) % 20) / 10; // 0 to 2.0s

  const tileRadius = Math.round(size * 0.22);

  // Normalize mood
  const activeMood = (mood === 'carrying' ? 'packet' : mood) || 'happy';

  // Head tilt for curious mood
  const headTransform = activeMood === 'curious' ? 'rotate(5 50 54)' : activeMood === 'worried' ? 'rotate(-2 50 56)' : '';

  return (
    <div
      className={`device-avatar-wrapper ${className}`}
      style={{
        width: size,
        height: size,
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
        position: 'relative',
        userSelect: 'none',
        ...style
      }}
      onClick={onClick}
      role={isDecorative ? undefined : 'img'}
      aria-hidden={isDecorative}
      aria-label={isDecorative ? undefined : (alt || `${name} avatar (${activeMood})`)}
    >
      <svg
        width={size}
        height={size}
        viewBox="0 0 100 100"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="device-avatar-svg"
        style={{
          borderRadius: `${tileRadius}px`,
          overflow: 'hidden',
          display: 'block'
        }}
      >
        <defs>
          {/* Subtle tile background gradient */}
          <linearGradient id={`tile-grad-${hash}`} x1="0" y1="0" x2="0" y2="100" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor={palette.tile} />
            <stop offset="100%" stopColor={palette.tile} stopOpacity="0.85" />
          </linearGradient>

          {/* Gentle body gradient */}
          <linearGradient id={`body-grad-${hash}`} x1="30" y1="20" x2="70" y2="90" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor={palette.body} />
            <stop offset="100%" stopColor={palette.dark} stopOpacity="0.88" />
          </linearGradient>

          {/* Soft Highlight */}
          <linearGradient id={`hi-grad-${hash}`} x1="0" y1="0" x2="0" y2="30" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#ffffff" stopOpacity="0.0" />
          </linearGradient>
        </defs>

        {/* 1. Rounded Square Tile Container */}
        <rect
          x="0"
          y="0"
          width="100"
          height="100"
          rx="22"
          fill={`url(#tile-grad-${hash})`}
        />
        {/* Subtle inner tile border */}
        <rect
          x="0.75"
          y="0.75"
          width="98.5"
          height="98.5"
          rx="21.25"
          stroke="rgba(255,255,255,0.4)"
          strokeWidth="1.5"
          fill="none"
        />

        {/* Mascot Character Group (with subtle idle bob transform) */}
        <g
          className="mascot-body-group"
          style={{
            animation: `avatarBob 4s ease-in-out ${bobOffset}s infinite alternate`,
            transformOrigin: '50px 80px'
          }}
          transform={headTransform}
        >
          {/* Accessory: Back Layer (e.g. bear/cat ears, headphones band) */}
          {accessoryType === 2 && (
            // Cat / Bear ears behind head
            <g fill={palette.dark}>
              <circle cx="30" cy="30" r="11" fill={palette.body} />
              <circle cx="30" cy="30" r="6" fill={palette.blush} opacity="0.8" />
              <circle cx="70" cy="30" r="11" fill={palette.body} />
              <circle cx="70" cy="30" r="6" fill={palette.blush} opacity="0.8" />
            </g>
          )}

          {accessoryType === 4 && (
            // Headphone band over head
            <path
              d="M 23 52 C 23 24, 77 24, 77 52"
              fill="none"
              stroke={palette.dark}
              strokeWidth="5"
              strokeLinecap="round"
            />
          )}

          {/* 2. Main Mascot Body Shapes (6 original variants) */}
          {shapeType === 0 && (
            // Soft rounded pill body
            <rect x="25" y="30" width="50" height="58" rx="25" fill={`url(#body-grad-${hash})`} />
          )}

          {shapeType === 1 && (
            // Pear / Squircle blob
            <path
              d="M 50 26 C 68 26, 78 42, 78 62 C 78 78, 66 88, 50 88 C 34 88, 22 78, 22 62 C 22 42, 32 26, 50 26 Z"
              fill={`url(#body-grad-${hash})`}
            />
          )}

          {shapeType === 2 && (
            // Round Chubby Buddy
            <circle cx="50" cy="58" r="30" fill={`url(#body-grad-${hash})`} />
          )}

          {shapeType === 3 && (
            // Pebble / Soft cloud body
            <path
              d="M 50 28 C 66 28, 76 38, 76 54 C 76 76, 68 86, 50 86 C 32 86, 24 76, 24 54 C 24 38, 34 28, 50 28 Z"
              fill={`url(#body-grad-${hash})`}
            />
          )}

          {shapeType === 4 && (
            // Bot / Squircle with dome
            <rect x="24" y="32" width="52" height="52" rx="20" fill={`url(#body-grad-${hash})`} />
          )}

          {shapeType === 5 && (
            // Sprout / Teardrop round body
            <path
              d="M 50 24 C 64 36, 76 52, 76 66 C 76 80, 64 88, 50 88 C 36 88, 24 80, 24 66 C 24 52, 36 36, 50 24 Z"
              fill={`url(#body-grad-${hash})`}
            />
          )}

          {/* Gentle forehead light highlight */}
          <ellipse cx="50" cy="38" rx="18" ry="8" fill={`url(#hi-grad-${hash})`} />

          {/* 3. Accessory: Front Layer */}
          {accessoryType === 0 && (
            // Cute Antenna with pulsing sensor bead
            <g>
              <line x1="50" y1="28" x2="50" y2="16" stroke={palette.dark} strokeWidth="3" strokeLinecap="round" />
              <circle
                cx="50"
                cy="14"
                r="5"
                fill={palette.acc}
                stroke={palette.dark}
                strokeWidth="1.5"
                className="antenna-bead"
              />
            </g>
          )}

          {accessoryType === 1 && (
            // Tiny Leaf Sprout
            <g transform="translate(46, 12)">
              <path
                d="M 4 14 C 4 7, 10 2, 14 3 C 14 7, 10 14, 4 14 Z"
                fill="#52b788"
                stroke={palette.dark}
                strokeWidth="1.2"
              />
              <path
                d="M 4 14 C 2 8, -4 6, -2 4 C 1 4, 3 8, 4 14 Z"
                fill="#74c69d"
                stroke={palette.dark}
                strokeWidth="1.2"
              />
            </g>
          )}

          {accessoryType === 3 && (
            // Floating tiny cloud puff on head
            <path
              d="M 42 22 A 5 5 0 0 1 50 18 A 6 6 0 0 1 60 21 A 4 4 0 0 1 60 26 L 40 26 A 4 4 0 0 1 42 22 Z"
              fill="#ffffff"
              opacity="0.9"
            />
          )}

          {accessoryType === 4 && (
            // Headphone ear cups
            <g fill={palette.acc} stroke={palette.dark} strokeWidth="1.5">
              <rect x="18" y="48" width="8" height="15" rx="4" />
              <rect x="74" y="48" width="8" height="15" rx="4" />
            </g>
          )}

          {accessoryType === 5 && (
            // Cute Visor / Round Goggles
            <rect
              x="30"
              y="46"
              width="40"
              height="14"
              rx="7"
              fill="rgba(255,255,255,0.7)"
              stroke={palette.dark}
              strokeWidth="2"
            />
          )}

          {accessoryType === 6 && (
            // Propeller
            <g transform="translate(50, 16)">
              <rect x="-14" y="-3" width="28" height="4" rx="2" fill="#ffd166" stroke={palette.dark} strokeWidth="1" />
              <circle cx="0" cy="-1" r="3" fill="#ef476f" />
              <line x1="0" y1="0" x2="0" y2="10" stroke={palette.dark} strokeWidth="2.5" />
            </g>
          )}

          {accessoryType === 7 && (
            // Ribbon / Bow on side
            <g transform="translate(68, 28) rotate(15)">
              <polygon points="0,0 -8,-5 -8,5" fill="#f28482" />
              <polygon points="0,0 8,-5 8,5" fill="#f28482" />
              <circle cx="0" cy="0" r="3" fill="#f7cad0" />
            </g>
          )}

          {/* 4. Rosy Cheeks */}
          <ellipse cx="33" cy="62" rx="4.5" ry="3" fill={palette.blush} opacity="0.85" />
          <ellipse cx="67" cy="62" rx="4.5" ry="3" fill={palette.blush} opacity="0.85" />

          {/* 5. Eyes with Idle Blink CSS animation */}
          <g
            className="mascot-eyes"
            style={{
              animation: `avatarBlink ${blinkDuration}s ease-in-out ${blinkDelay}s infinite`,
              transformOrigin: '50px 54px'
            }}
          >
            {activeMood === 'sleepy' ? (
              // Sleepy closed happy dashes
              <g stroke={palette.dark} strokeWidth="2.5" strokeLinecap="round">
                <path d="M 34 54 Q 38 57 42 54" fill="none" />
                <path d="M 58 54 Q 62 57 66 54" fill="none" />
              </g>
            ) : activeMood === 'happy' ? (
              // Happy shiny dark eyes with white catchlight
              <g fill={palette.dark}>
                <circle cx="38" cy="54" r="4.2" />
                <circle cx="36.5" cy="52.5" r="1.5" fill="#ffffff" />
                <circle cx="62" cy="54" r="4.2" />
                <circle cx="60.5" cy="52.5" r="1.5" fill="#ffffff" />
              </g>
            ) : activeMood === 'curious' ? (
              // Wide attentive round eyes
              <g fill={palette.dark}>
                <circle cx="38" cy="53" r="5" />
                <circle cx="36" cy="51.5" r="2" fill="#ffffff" />
                <circle cx="62" cy="53" r="5" />
                <circle cx="60" cy="51.5" r="2" fill="#ffffff" />
              </g>
            ) : activeMood === 'worried' ? (
              // Worried slightly lowered eyes with brows
              <g fill={palette.dark}>
                <path d="M 33 46 Q 38 49 43 47" stroke={palette.dark} strokeWidth="1.8" strokeLinecap="round" fill="none" />
                <path d="M 57 47 Q 62 49 67 46" stroke={palette.dark} strokeWidth="1.8" strokeLinecap="round" fill="none" />
                <circle cx="38" cy="55" r="3.8" />
                <circle cx="62" cy="55" r="3.8" />
                {/* Tiny sweat bead */}
                <ellipse cx="72" cy="48" rx="2" ry="3.5" fill="#70d6ff" opacity="0.9" />
              </g>
            ) : (
              // Default packet / neutral: calm happy shiny eyes
              <g fill={palette.dark}>
                <circle cx="38" cy="54" r="4.2" />
                <circle cx="36.5" cy="52.5" r="1.5" fill="#ffffff" />
                <circle cx="62" cy="54" r="4.2" />
                <circle cx="60.5" cy="52.5" r="1.5" fill="#ffffff" />
              </g>
            )}
          </g>

          {/* 6. Mouth based on mood */}
          {activeMood === 'happy' && (
            <path
              d="M 45 61 Q 50 67 55 61"
              stroke={palette.dark}
              strokeWidth="2.2"
              strokeLinecap="round"
              fill="none"
            />
          )}

          {activeMood === 'curious' && (
            <ellipse cx="50" cy="62" rx="2.5" ry="3.5" fill={palette.dark} />
          )}

          {activeMood === 'worried' && (
            <path
              d="M 44 64 Q 48 61 52 64 Q 56 61 58 63"
              stroke={palette.dark}
              strokeWidth="2"
              strokeLinecap="round"
              fill="none"
            />
          )}

          {activeMood === 'sleepy' && (
            <path
              d="M 47 62 Q 50 64 53 62"
              stroke={palette.dark}
              strokeWidth="1.8"
              strokeLinecap="round"
              fill="none"
            />
          )}

          {(activeMood === 'packet' || activeMood === 'neutral') && (
            <path
              d="M 46 60 Q 50 64 54 60"
              stroke={palette.dark}
              strokeWidth="2.2"
              strokeLinecap="round"
              fill="none"
            />
          )}

          {/* 7. Special Mood Elements */}
          {/* Packet / Carrying: Tiny cute bouncing file packet held in front */}
          {activeMood === 'packet' && (
            <g
              className="mascot-packet-anim"
              style={{
                animation: 'packetBounce 1.2s ease-in-out infinite alternate',
                transformOrigin: '50px 76px'
              }}
            >
              {/* Little cute hands */}
              <circle cx="35" cy="74" r="4" fill={palette.dark} />
              <circle cx="65" cy="74" r="4" fill={palette.dark} />
              {/* Package with ribbon */}
              <rect x="38" y="68" width="24" height="18" rx="4" fill="#ffffff" stroke={palette.dark} strokeWidth="1.8" />
              <rect x="48" y="68" width="4" height="18" fill="#f4a261" />
              <line x1="38" y1="77" x2="62" y2="77" stroke="#f4a261" strokeWidth="2" />
            </g>
          )}

          {/* Sleepy: Floating Z-Z-Z */}
          {activeMood === 'sleepy' && (
            <g className="sleepy-zzz" style={{ fill: palette.dark, fontWeight: 700, fontFamily: 'sans-serif' }}>
              <text x="70" y="32" fontSize="9" opacity="0.9" className="zzz-1">z</text>
              <text x="77" y="24" fontSize="11" opacity="0.75" className="zzz-2">z</text>
              <text x="85" y="16" fontSize="14" opacity="0.6" className="zzz-3">z</text>
            </g>
          )}
        </g>
      </svg>
    </div>
  );
}
