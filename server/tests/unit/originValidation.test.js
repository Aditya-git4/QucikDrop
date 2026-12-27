import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { isOriginAllowed } from '../../src/security/originValidation.js';

describe('originValidation', () => {
  const allowedList = ['https://quickdrop.example.com', 'http://localhost:5173'];

  it('allows exact matches in production', () => {
    assert.equal(isOriginAllowed('https://quickdrop.example.com', true, allowedList), true);
    assert.equal(isOriginAllowed('http://localhost:5173', true, allowedList), true);
  });

  it('allows same-origin matches in production and rejects spoofed Host + Origin', () => {
    const prodOrigins = ['https://qucikdrop.onrender.com'];

    // Own origin accepted in prod
    assert.equal(
      isOriginAllowed('https://qucikdrop.onrender.com', true, prodOrigins, 'qucikdrop.onrender.com'),
      true,
      'Own origin must be accepted in production'
    );

    // Spoofed Host header + matching Origin rejected in prod
    assert.equal(
      isOriginAllowed('https://evil.com', true, prodOrigins, 'evil.com'),
      false,
      'Spoofed Host + Origin must be rejected in production'
    );
    assert.equal(
      isOriginAllowed('https://evil.com', true, ['http://localhost:5173', 'http://localhost:5000'], 'evil.com'),
      false,
      'Spoofed Host + Origin must be rejected even with default local origins'
    );
    assert.equal(
      isOriginAllowed('https://malicious.com', true, prodOrigins, 'qucikdrop.onrender.com'),
      false,
      'Malicious origin with legitimate Host header must be rejected'
    );
  });

  it('rejects disallowed origins in production', () => {
    assert.equal(isOriginAllowed('https://malicious-site.com', true, allowedList), false);
    assert.equal(isOriginAllowed('http://localhost:3000', true, allowedList), false);
    assert.equal(isOriginAllowed(undefined, true, allowedList), false);
    // LAN origin rejected in prod
    assert.equal(isOriginAllowed('http://192.168.1.100:5173', true, allowedList), false);
  });

  it('allows local LAN origins and missing origins only during development', () => {
    assert.equal(isOriginAllowed('http://192.168.1.100:5173', false, allowedList), true);
    assert.equal(isOriginAllowed('http://10.0.0.5:5000', false, allowedList), true);
    assert.equal(isOriginAllowed('http://172.20.0.1:5173', false, allowedList), true);
    assert.equal(isOriginAllowed(undefined, false, allowedList), true);
  });
});
