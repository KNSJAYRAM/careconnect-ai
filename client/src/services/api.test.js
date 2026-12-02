/**
 * Frontend Unit Tests for API Error & Timeout Formatting
 * Note: Uses pure JS checks runnable directly via `node --test` without browser globals.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

// Polyfill minimal browser globals before importing api.js
globalThis.importMetaEnv = {};

test('getApiErrorMessage formats ECONNABORTED timeouts, backend JSON errors, and generic errors', async () => {
  // Stub window/localStorage minimally only for module initialization
  if (typeof globalThis.window === 'undefined') {
    globalThis.window = { location: { pathname: '/' } };
  }
  if (typeof globalThis.localStorage === 'undefined') {
    globalThis.localStorage = { getItem: () => null, removeItem: () => {} };
  }

  const { getApiErrorMessage } = await import('./api.js');

  const timeoutErr = { code: 'ECONNABORTED', isTimeout: true, userFriendlyMessage: 'Request timed out after 10 seconds. Please check your connection and try again.' };
  assert.equal(
    getApiErrorMessage(timeoutErr),
    'Request timed out after 10 seconds. Please check your connection and try again.'
  );

  const backendErr = { response: { status: 400, data: { message: 'Password must be at least 6 characters' } } };
  assert.equal(getApiErrorMessage(backendErr), 'Password must be at least 6 characters');

  const fallbackErr = {};
  assert.equal(getApiErrorMessage(fallbackErr, 'Fallback msg'), 'Fallback msg');
});
