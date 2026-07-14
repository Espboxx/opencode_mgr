import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildJarFetchHeaders } from '../src/httpJar.js';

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
