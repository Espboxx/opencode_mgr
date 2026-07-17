import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  RPC,
  lifecycleBatchUrl,
  lifecycleBatchBody,
  parseLifecycleWrb,
  buildSubmitNameParams,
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
});
