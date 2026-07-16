import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildJarFetchHeaders,
  formatFetchError,
  resolveProxy,
  DEFAULT_PROXY,
} from '../src/httpJar.js';

test('formatFetchError surfaces undici cause code', () => {
  const cause = Object.assign(new Error('connect ECONNREFUSED 127.0.0.1:7897'), {
    code: 'ECONNREFUSED',
    address: '127.0.0.1',
    port: 7897,
    syscall: 'connect',
  });
  const err = Object.assign(new TypeError('fetch failed'), { cause });
  const s = formatFetchError(err, 'https://auth.opencode.ai/authorize');
  assert.match(s, /fetch failed/);
  assert.match(s, /ECONNREFUSED/);
  assert.match(s, /auth\.opencode\.ai/);
});

test('resolveProxy default is local clash port unless OPENCODE_NO_PROXY', () => {
  const prev = {
    NO: process.env.OPENCODE_NO_PROXY,
    P: process.env.OPENCODE_PROXY,
    H: process.env.HTTPS_PROXY,
    h: process.env.HTTP_PROXY,
  };
  try {
    delete process.env.OPENCODE_NO_PROXY;
    delete process.env.OPENCODE_PROXY;
    delete process.env.HTTPS_PROXY;
    delete process.env.HTTP_PROXY;
    delete process.env.https_proxy;
    delete process.env.http_proxy;
    assert.equal(resolveProxy(), DEFAULT_PROXY);
    process.env.OPENCODE_NO_PROXY = '1';
    assert.equal(resolveProxy(), null);
  } finally {
    for (const [k, v] of Object.entries({
      OPENCODE_NO_PROXY: prev.NO,
      OPENCODE_PROXY: prev.P,
      HTTPS_PROXY: prev.H,
      HTTP_PROXY: prev.h,
    })) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
});

test('Google navigation headers match the observed Chrome request shape', () => {
  const headers = buildJarFetchHeaders(
    'https://accounts.google.com/v3/signin/identifier',
    {},
    'GAPS=abc'
  );
  assert.equal(headers['accept-language'], 'zh-CN,zh;q=0.9');
  assert.equal(headers.cookie, 'GAPS=abc');
  assert.equal(headers['upgrade-insecure-requests'], '1');
  assert.equal(headers['sec-fetch-dest'], 'document');
  assert.equal(headers['sec-fetch-mode'], 'navigate');
  assert.equal(headers['sec-fetch-site'], 'none');
  assert.equal(headers['sec-fetch-user'], '?1');
  assert.equal(headers.priority, 'u=0, i');
  assert.equal(headers.referer, 'https://www.google.com/');
  assert.equal(headers['sec-ch-ua-platform'], '"Windows"');
  assert.match(headers['X-Chrome-ID-Consistency-Request'], /device_id=/);
});

test('non-Google navigation keeps the application language default', () => {
  const headers = buildJarFetchHeaders('https://auth.opencode.ai/authorize', {});
  assert.equal(headers['accept-language'], 'zh-CN,zh;q=0.9,en-US;q=0.8,en;q=0.7');
});
