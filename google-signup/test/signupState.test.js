import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  runSignup,
  generateAccountCandidate,
  toLineFormat,
  STAGES,
  NullPhoneProvider,
} from '../src/index.js';

test('STAGES includes phone and success terminals', () => {
  assert.ok(STAGES.includes('phone_required'));
  assert.ok(STAGES.includes('success'));
  assert.ok(STAGES.includes('failed'));
});

test('generateAccountCandidate produces line format', () => {
  const a = generateAccountCandidate({
    username: 'testuser1234',
    password: 'Secret!1',
  });
  assert.equal(a.email, 'testuser1234@gmail.com');
  assert.equal(toLineFormat(a), 'testuser1234@gmail.com----Secret!1');
});

test('dry-run stops at phone (NullPhoneProvider)', async () => {
  const r = await runSignup({
    live: false,
    phone: new NullPhoneProvider(),
    account: generateAccountCandidate({ username: 'dryrunuser99' }),
  });
  assert.equal(r.ok, false);
  assert.ok(r.hops.includes('fetch_signup_page'));
  assert.ok(r.hops.includes('phone_required'));
  assert.ok(r.hops.includes('failed'));
  assert.match(r.error || '', /phone provider/i);
});

test('dry-run hop order is stable prefix', async () => {
  const r = await runSignup({ live: false, phone: new NullPhoneProvider() });
  const prefix = [
    'fetch_signup_page',
    'extract_wiz_bg',
    'mint_botguard',
    'submit_account_form',
    'challenge_branch',
    'phone_required',
  ];
  for (let i = 0; i < prefix.length; i++) {
    assert.equal(r.hops[i], prefix[i], `hop ${i}`);
  }
});
