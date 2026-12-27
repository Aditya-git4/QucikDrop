/**
 * Browser environment helpers inspired by AlterSend's web storage guards.
 * Detects embedded WebViews (where WebRTC, downloads, clipboard, and wake-lock often break)
 * and coarse-pointer touch devices where multi-file ZIP downloads are much more reliable.
 */

const NAMED_IN_APP_PATTERNS = [
  { name: 'WhatsApp', pattern: /WhatsApp/i },
  { name: 'Instagram', pattern: /Instagram/i },
  { name: 'Facebook', pattern: /FBAN|FBAV/i },
  { name: 'TikTok', pattern: /TikTok|musical_ly/i },
  { name: 'Snapchat', pattern: /Snapchat/i },
  { name: 'Line', pattern: /Line\//i },
  { name: 'WeChat', pattern: /MicroMessenger/i },
  { name: 'KakaoTalk', pattern: /KAKAOTALK/i },
  { name: 'X', pattern: /Twitter/i }
];

const ANDROID_WEBVIEW = /; wv\)/;
const IOS = /iPhone|iPad|iPod/;
const IOS_THIRD_PARTY = /CriOS|FxiOS|EdgiOS|OPiOS|GSA|DuckDuckGo/i;
const REAL_SAFARI = /Version\/\d/;

function hasInjectedTelegramWebView() {
  if (typeof window === 'undefined') return false;
  return typeof window.TelegramWebviewProxy !== 'undefined';
}

/**
 * Return the detected in-app browser name, or null when running in a standard browser.
 * @param {string} [uaOverride]
 * @returns {string | null}
 */
export function getInAppBrowserName(uaOverride) {
  const ua = typeof uaOverride === 'string'
    ? uaOverride
    : (typeof navigator !== 'undefined' ? navigator.userAgent || '' : '');

  if (!ua && !hasInjectedTelegramWebView()) return null;
  if (uaOverride === undefined && hasInjectedTelegramWebView()) return 'Telegram';

  for (const entry of NAMED_IN_APP_PATTERNS) {
    if (entry.pattern.test(ua)) return entry.name;
  }

  if (ANDROID_WEBVIEW.test(ua)) return 'an in-app browser';

  const isUnbrandedIosWebView = IOS.test(ua) && !IOS_THIRD_PARTY.test(ua) && !REAL_SAFARI.test(ua);
  if (isUnbrandedIosWebView) return 'an in-app browser';

  return null;
}

/**
 * Check whether the page is running inside an embedded social/chat app WebView.
 * @param {string} [uaOverride]
 * @returns {boolean}
 */
export function isInAppBrowser(uaOverride) {
  return getInAppBrowserName(uaOverride) !== null;
}

/**
 * Check whether the primary input pointer is coarse (phone/tablet).
 * @returns {boolean}
 */
export function isTouchDevice() {
  if (typeof matchMedia === 'undefined') return false;
  return matchMedia('(pointer: coarse)').matches;
}

/**
 * Recommend bundling multiple received files into a single ZIP on touch devices
 * (mobile browsers often block or drop rapid sequential downloads).
 * @param {number} fileCount
 * @param {boolean} [forceZip=false]
 * @returns {boolean}
 */
export function shouldPreferZip(fileCount, forceZip = false) {
  return fileCount > 1 && (isTouchDevice() || forceZip);
}
