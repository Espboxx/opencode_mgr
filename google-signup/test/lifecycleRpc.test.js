import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  RPC,
  GENDER,
  lifecycleBatchUrl,
  lifecycleBatchBody,
  parseLifecycleWrb,
  buildSubmitNameParams,
  buildSubmitBirthdayParams,
  buildSubmitUsernameParams,
  lifecycleStepUrl,
} from '../src/lifecycleRpc.js';

test('buildSubmitNameParams chrome shape', () => {
  assert.deepEqual(buildSubmitNameParams('Alex', 'Rivera'), [
    'Alex',
    'Rivera',
    null,
    null,
    null,
    [],
    null,
    1,
  ]);
});

test('lifecycleBatchUrl includes rpcids and TL', () => {
  const u = lifecycleBatchUrl({
    rpcid: RPC.submitName,
    fSid: '-123',
    bl: 'boq_x',
    dsh: 'S-1:2',
    TL: 'AEtok',
    sourcePath: '/lifecycle/steps/signup/name',
    reqid: 100001,
  });
  assert.ok(u.includes('rpcids=E815hb'));
  assert.ok(u.includes('TL=AEtok'));
  assert.ok(u.includes('AccountLifecyclePlatformSignupUi'));
  assert.ok(u.includes('rt=c'));
});

test('lifecycleBatchBody encodes f.req + at', () => {
  const body = lifecycleBatchBody(
    RPC.submitName,
    buildSubmitNameParams('A', 'B'),
    'AT:1'
  );
  assert.ok(body.includes('f.req='));
  assert.ok(body.includes('at='));
  assert.ok(decodeURIComponent(body).includes('E815hb'));
  assert.ok(decodeURIComponent(body).includes('A'));
});

test('parseLifecycleWrb extracts next step from E815hb sample', () => {
  const sample = `)]}'

145
[["wrb.fr","E815hb","[[[[\\"steps/signup/birthdaygender\\"]]]]",null,null,null,"generic"],["di",428]]
25
[["e",4,null,null,181]]
`;
  const p = parseLifecycleWrb(sample, 'E815hb');
  assert.equal(p.next, 'steps/signup/birthdaygender');
});

test('RPC ids match chrome capture', () => {
  assert.equal(RPC.submitName, 'E815hb');
  assert.equal(RPC.nameProbe, 'MjyMj');
  assert.equal(RPC.enterBirthdayGender, 'ink9M');
  assert.equal(RPC.submitBirthdayGender, 'eOY7Bb');
  assert.equal(RPC.enterUsername, 'xdYwpe');
  assert.equal(RPC.submitUsername, 'NHJMOd');
  assert.equal(RPC.enterPassword, 'dOJftd');
});

test('buildSubmitUsernameParams strips domain', () => {
  assert.deepEqual(buildSubmitUsernameParams('Foo.Bar@gmail.com')[0], 'foo.bar');
  assert.equal(buildSubmitUsernameParams('abc')[1], 1);
});

test('buildSubmitBirthdayParams chrome shape', () => {
  const p = buildSubmitBirthdayParams({
    year: 1998,
    month: 6,
    day: 15,
    gender: GENDER.male,
    bgToken: '<' + 'A'.repeat(100),
    recaptchaToken: '0cAFcWeA_test',
    continueUrl: 'https://accounts.google.com/ManageAccount?nc=1',
  });
  assert.deepEqual(p[0], [1998, 6, 15]);
  assert.equal(p[1], 1);
  assert.equal(p[6][2], 'https://accounts.google.com/ManageAccount?nc=1');
  assert.ok(String(p[7][0]).startsWith('<'));
  assert.deepEqual(p[7][5], ['0cAFcWeA_test', 1]);
});

test('parseLifecycleWrb extracts username step from eOY7Bb sample', () => {
  const sample = `)]}'

160
[["wrb.fr","eOY7Bb","[[[[\\"steps/signup/username\\"]]],null,null,null,false]",null,null,null,"generic"]]
`;
  const p = parseLifecycleWrb(sample, 'eOY7Bb');
  assert.equal(p.next, 'steps/signup/username');
});

test('lifecycleStepUrl builds path', () => {
  const u = lifecycleStepUrl('steps/signup/username', {
    TL: 'AE',
    dsh: 'S-1:2',
  });
  assert.ok(u.includes('/lifecycle/steps/signup/username'));
  assert.ok(u.includes('TL=AE'));
});
