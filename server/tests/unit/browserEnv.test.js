import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getInAppBrowserName, isInAppBrowser } from '../../../client/src/utils/browserEnv.js';

describe('browserEnv (in-app browser detection)', () => {
  it('detects common social and chat embedded WebViews', () => {
    assert.equal(getInAppBrowserName('Mozilla/5.0 WhatsApp/2.24.1'), 'WhatsApp');
    assert.equal(getInAppBrowserName('Mozilla/5.0 Instagram 312.0.0.0'), 'Instagram');
    assert.equal(getInAppBrowserName('Mozilla/5.0 [FBAN/FBIOS;FBAV/440.0]'), 'Facebook');
    assert.equal(getInAppBrowserName('Mozilla/5.0 TikTok 33.1'), 'TikTok');
    assert.equal(getInAppBrowserName('Mozilla/5.0 Linux; Android 14; Pixel 8; wv) AppleWebKit/537.36'), 'an in-app browser');
    assert.equal(isInAppBrowser('Mozilla/5.0 iPhone; CPU iPhone OS 17_0 like Mac OS X AppleWebKit/605.1.15'), true);
  });

  it('does not flag standard desktop or mobile browsers', () => {
    const chromeWin = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
    const safariIos = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1';
    const chromeIos = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/126.0.0.0 Mobile/15E148 Safari/604.1';
    const edgeWin = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36 Edg/126.0.0.0';

    assert.equal(isInAppBrowser(chromeWin), false);
    assert.equal(isInAppBrowser(safariIos), false);
    assert.equal(isInAppBrowser(chromeIos), false);
    assert.equal(isInAppBrowser(edgeWin), false);
  });
});
