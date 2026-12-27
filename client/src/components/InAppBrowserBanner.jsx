import React, { useState, useMemo } from 'react';
import { ExternalLink, Copy, Check, X } from 'lucide-react';
import { getInAppBrowserName } from '../utils/browserEnv.js';

/**
 * Dismissible warning shown only when QuickDrop is opened inside an embedded
 * chat/social WebView (WhatsApp, Instagram, Telegram, TikTok, etc.) where
 * WebRTC and file downloads frequently fail.
 */
export function InAppBrowserBanner() {
  const browserName = useMemo(() => getInAppBrowserName(), []);
  const [dismissed, setDismissed] = useState(false);
  const [copied, setCopied] = useState(false);

  if (!browserName || dismissed) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback: ignore if clipboard is blocked by the WebView
    }
  };

  return (
    <div className="inapp-browser-banner" role="alert">
      <ExternalLink size={15} strokeWidth={2} className="inapp-browser-icon" aria-hidden="true" />
      <span className="inapp-browser-text">
        You’re inside {browserName}. Open this link in Chrome, Safari, or Edge for reliable transfers and downloads.
      </span>
      <button
        type="button"
        className="inapp-browser-copy"
        onClick={handleCopy}
      >
        {copied ? <Check size={13} strokeWidth={2.5} /> : <Copy size={13} strokeWidth={2} />}
        <span>{copied ? 'Copied' : 'Copy link'}</span>
      </button>
      <button
        type="button"
        className="inapp-browser-close"
        onClick={() => setDismissed(true)}
        aria-label="Dismiss browser notice"
      >
        <X size={14} strokeWidth={2} />
      </button>
    </div>
  );
}
