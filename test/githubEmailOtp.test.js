import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  extractGithubDeviceVerificationCode,
  extractGithubDeviceVerificationCodes,
} from '../src/githubEmailOtp.js';

test('extractGithubDeviceVerificationCode parses GitHub device mail text', () => {
  const text = `
Hey nicholasbrown2061!
A sign in attempt requires further verification because we did not recognize your device.
Device: Chrome on Windows
Verification code: 276905
`;
  assert.equal(extractGithubDeviceVerificationCode(text), '276905');
  assert.deepEqual(
    extractGithubDeviceVerificationCodes(
      'Verification code: 111111\nVerification code: 222222'
    ),
    ['111111', '222222']
  );
});

test('GitHub login wires emailPassword and Outlook email-otp progress', () => {
  const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  const github = readFileSync(
    new URL('../src/protocolLoginGithub.js', import.meta.url),
    'utf8'
  );
  assert.ok(main.includes('emailPassword'));
  assert.ok(main.includes('github-email-otp'));
  assert.ok(github.includes('fetchGithubDeviceCodeFromOutlook'));
  assert.ok(github.includes('isVerifiedDeviceUrl'));
});
