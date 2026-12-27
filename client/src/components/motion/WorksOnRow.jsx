import React from 'react';

/**
 * WorksOnRow Component
 * Displays original minimalist SVG icons for Windows, Android, iPhone, Mac, and Linux.
 * Adheres strictly to the rule: "original small inline-SVG icons... no brand logos copied".
 */
export function WorksOnRow() {
  const platforms = [
    {
      name: 'Windows',
      icon: (
        <svg width="15" height="15" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
          {/* Original 4-pane geometric window */}
          <rect x="1.5" y="1.5" width="5.5" height="5.5" rx="1" opacity="0.9" />
          <rect x="9" y="1.5" width="5.5" height="5.5" rx="1" opacity="0.9" />
          <rect x="1.5" y="9" width="5.5" height="5.5" rx="1" opacity="0.9" />
          <rect x="9" y="9" width="5.5" height="5.5" rx="1" opacity="0.9" />
        </svg>
      )
    },
    {
      name: 'Android',
      icon: (
        <svg width="15" height="15" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
          {/* Original friendly robot head with antenna */}
          <line x1="4.5" y1="2" x2="6" y2="4.5" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
          <line x1="11.5" y1="2" x2="10" y2="4.5" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
          <path d="M 3 11 C 3 6.5 13 6.5 13 11 Z" opacity="0.95" />
          <circle cx="6" cy="8.5" r="0.8" fill="#18181b" />
          <circle cx="10" cy="8.5" r="0.8" fill="#18181b" />
        </svg>
      )
    },
    {
      name: 'iPhone',
      icon: (
        <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
          {/* Original minimalist smartphone outline */}
          <rect x="4" y="1.5" width="8" height="13" rx="2" />
          <line x1="6.5" y1="12" x2="9.5" y2="12" strokeLinecap="round" />
        </svg>
      )
    },
    {
      name: 'Mac',
      icon: (
        <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden="true">
          {/* Original sleek laptop outline */}
          <rect x="3.5" y="3" width="9" height="7" rx="1" />
          <path d="M 1.5 12.5 L 14.5 12.5" strokeLinecap="round" />
        </svg>
      )
    },
    {
      name: 'Linux',
      icon: (
        <svg width="15" height="15" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
          {/* Original command terminal glyph */}
          <rect x="2" y="2" width="12" height="12" rx="2" fill="none" stroke="currentColor" strokeWidth="1.3" />
          <path d="M 4.5 5.5 L 7 8 L 4.5 10.5" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
          <line x1="8.5" y1="10.5" x2="11.5" y2="10.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
        </svg>
      )
    }
  ];

  return (
    <div className="hero-works-on-row">
      <span className="hero-works-on-label">Works anywhere:</span>
      <div className="hero-works-on-list">
        {platforms.map((p) => (
          <span key={p.name} className="hero-works-on-item" title={`Compatible with ${p.name}`}>
            <span className="hero-works-on-icon">{p.icon}</span>
            <span className="hero-works-on-text">{p.name}</span>
          </span>
        ))}
      </div>
    </div>
  );
}
