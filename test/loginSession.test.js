import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  isReusableSession,
  resolveLoginSession,
} from '../src/loginSession.js';

const cached = {
  authCookie: 'cached-auth',
  expiresAt: 2_000,
};

test('isReusableSession requires auth cookie and a future expiry', () => {
  assert.equal(isReusableSession(cached, 1_000), true);
  assert.equal(isReusableSession(cached, 2_000), false);
  assert.equal(isReusableSession({ expiresAt: 2_000 }, 1_000), false);
  assert.equal(
    isReusableSession({ authCookie: 'x', expiresAt: Number.NaN }, 1_000),
    false
  );
});

test('valid cached session skips protocol login', async () => {
  let freshCalls = 0;
  const result = await resolveLoginSession({
    session: cached,
    now: 1_000,
    validateCached: async () => ({ ok: true, workspaceId: 'wrk_1' }),
    loginFresh: async () => {
      freshCalls++;
      return { authCookie: 'fresh-auth', expiresAt: 3_000 };
    },
  });

  assert.equal(result.source, 'session');
  assert.equal(result.session, cached);
  assert.equal(result.validation.workspaceId, 'wrk_1');
  assert.equal(freshCalls, 0);
});

test('expired session skips validation and performs protocol login', async () => {
  let validateCalls = 0;
  let reason;
  const result = await resolveLoginSession({
    session: cached,
    now: 2_000,
    validateCached: async () => {
      validateCalls++;
      return { ok: true };
    },
    loginFresh: async (value) => {
      reason = value;
      return { authCookie: 'fresh-auth', expiresAt: 3_000 };
    },
  });

  assert.equal(result.source, 'protocol');
  assert.equal(result.session.authCookie, 'fresh-auth');
  assert.equal(reason.kind, 'expired');
  assert.equal(validateCalls, 0);
});

test('authoritative auth rejection falls back to protocol login', async () => {
  let reason;
  const result = await resolveLoginSession({
    session: cached,
    now: 1_000,
    validateCached: async () => ({
      ok: false,
      kind: 'auth',
      error: 'session expired or invalid',
    }),
    loginFresh: async (value) => {
      reason = value;
      return { authCookie: 'renewed-auth', expiresAt: 4_000 };
    },
  });

  assert.equal(result.source, 'protocol');
  assert.equal(result.session.authCookie, 'renewed-auth');
  assert.equal(reason.kind, 'auth');
});

test('network validation failure keeps cached session without OAuth fallback', async () => {
  let freshCalls = 0;
  const result = await resolveLoginSession({
    session: cached,
    now: 1_000,
    validateCached: async () => ({
      ok: false,
      kind: 'network',
      error: 'fetch failed',
    }),
    loginFresh: async () => {
      freshCalls++;
      return { authCookie: 'fresh-auth', expiresAt: 4_000 };
    },
  });

  assert.equal(result.source, 'session-unavailable');
  assert.equal(result.session, cached);
  assert.equal(result.validation.error, 'fetch failed');
  assert.equal(freshCalls, 0);
});

test('validation exception is classified as network failure', async () => {
  const result = await resolveLoginSession({
    session: cached,
    now: 1_000,
    validateCached: async () => {
      throw new Error('socket reset');
    },
    loginFresh: async () => {
      throw new Error('must not run');
    },
  });

  assert.equal(result.source, 'session-unavailable');
  assert.equal(result.validation.kind, 'network');
  assert.equal(result.validation.error, 'socket reset');
});

test('force login bypasses cached validation', async () => {
  let validateCalls = 0;
  let reason;
  const result = await resolveLoginSession({
    session: cached,
    force: true,
    now: 1_000,
    validateCached: async () => {
      validateCalls++;
      return { ok: true };
    },
    loginFresh: async (value) => {
      reason = value;
      return { authCookie: 'forced-auth', expiresAt: 4_000 };
    },
  });

  assert.equal(result.source, 'protocol');
  assert.equal(result.session.authCookie, 'forced-auth');
  assert.equal(reason.kind, 'forced');
  assert.equal(validateCalls, 0);
});

test('Electron routes re-login as force protocol and can open account browser', () => {
  const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  const renderer = readFileSync(
    new URL('../renderer/app.js', import.meta.url),
    'utf8'
  );
  const preload = readFileSync(
    new URL('../src/preload.js', import.meta.url),
    'utf8'
  );

  assert.ok(main.includes("from './loginSession.js'"));
  assert.match(
    main,
    /ipcMain\.handle\('login-one'[\s\S]{0,180}doLoginOne\(r, \{ force: true \}\)/
  );
  assert.match(
    main,
    /ipcMain\.handle\('login-protocol'[\s\S]{0,500}doLoginOne\(r, \{ force: true \}\)/
  );
  assert.ok(main.includes("open-account-browser"));
  assert.ok(main.includes('session.fromPartition'));
  assert.ok(preload.includes('openAccountBrowser'));
  assert.ok(renderer.includes('重新登录'));
  assert.ok(renderer.includes("data-act=\"open-browser\""));
  assert.ok(!renderer.includes('快速登录'));
});
