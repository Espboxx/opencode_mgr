import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  extractSignupWiz,
  detectNameStep,
  isSignupTokenShape,
} from '../src/extract.js';

const SAMPLE = `
window.WIZ_global_data = {"FdrFJe":"12345","Qzxixc":"S-1:99","SNlM0e":"AT:1","cfb2h":"boq_x","Im6cmf":"/lifecycle/_/AccountLifecyclePlatformSignupUi","MUE6Ne":"identity-account-creation-evolution-ui"};
<input id="firstName" name="firstName" />
<input id="lastName" name="lastName" />
<button id="collectNameNext">Next</button>
<title>Create your Google Account</title>
`;

test('extractSignupWiz reads WIZ keys', () => {
  const w = extractSignupWiz(
    SAMPLE,
    'https://accounts.google.com/lifecycle/steps/signup/name?dsh=S-1:99&TL=AEtoken'
  );
  assert.equal(w.at, 'AT:1');
  assert.equal(w.fSid, '12345');
  assert.equal(w.bl, 'boq_x');
  assert.equal(w.dsh, 'S-1:99');
  assert.equal(w.TL, 'AEtoken');
  assert.ok(w.apiBase.includes('AccountLifecycle'));
});

test('detectNameStep finds fields', () => {
  const d = detectNameStep(SAMPLE);
  assert.equal(d.hasFirstName, true);
  assert.equal(d.hasLastName, true);
  assert.equal(d.hasCollectNameNext, true);
});

test('isSignupTokenShape accepts bang and angle', () => {
  assert.equal(isSignupTokenShape('!' + 'A'.repeat(900)), true);
  assert.equal(isSignupTokenShape('<' + 'B'.repeat(500)), true);
  assert.equal(isSignupTokenShape('short'), false);
  assert.equal(isSignupTokenShape(null), false);
});
