import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  getCopyableKey,
  inferAuthCookieExpiresAt,
  isExpired,
  loadSessions,
  newRecordId,
  parseAuthCookieInput,
  saveSessions,
  toPublicRecord,
} from '../src/sessionStore.js';

function tmpFile() {
  const dir = mkdtempSync(join(tmpdir(), 'sess-'));
  return { dir, path: join(dir, 'accounts.json') };
}

test('loadSessions 文件不存在返回空数组', () => {
  const { path, dir } = tmpFile();
  assert.deepEqual(loadSessions(path + '-nope'), []);
  rmSync(dir, { recursive: true, force: true });
});

test('saveSessions 后 loadSessions 读回一致', () => {
  const { path, dir } = tmpFile();
  const records = [{ id: 'acc_fixed', email: 'a@b.c', password: 'p@', session: { accessToken: 'tk', expiresAt: 9999 } }];
  saveSessions(path, records);
  const back = loadSessions(path);
  assert.deepEqual(back, records);
  rmSync(dir, { recursive: true, force: true });
});

test('isExpired 无 expiresAt 视为过期', () => {
  assert.equal(isExpired({ accessToken: 'x' }), true);
});

test('isExpired 未来时间未过期', () => {
  assert.equal(isExpired({ accessToken: 'x', expiresAt: Date.now() + 10000 }), false);
});

test('isExpired 过去时间过期', () => {
  assert.equal(isExpired({ accessToken: 'x', expiresAt: Date.now() - 1 }), true);
});

test('saveSessions 创建缺失的父目录', () => {
  const { dir, path } = tmpFile();
  const nested = join(dir, 'nested', 'accounts.json');
  saveSessions(nested, [{ id: 'acc_n', email: 'a@b.c', password: 'p' }]);
  assert.deepEqual(loadSessions(nested), [{ id: 'acc_n', email: 'a@b.c', password: 'p' }]);
  rmSync(dir, { recursive: true, force: true });
});

test('isExpired null/undefined 视为过期', () => {
  assert.equal(isExpired(undefined), true);
  assert.equal(isExpired(null), true);
});

test('toPublicRecord 剥离 password / session / 完整 key', () => {
  const pub = toPublicRecord({
    email: 'a@b.c',
    login: 'octocat',
    provider: 'github',
    password: 'secret',
    totpSecret: 'BASE32-DO-NOT-LEAK',
    emailPassword: 'mailbox-secret',
    otp: '123456',
    note: '备注',
    status: '在线',
    session: { authCookie: 'cookie-value', expiresAt: 999 },
    dashboard: {
      email: 'a@b.c',
      balance: 100,
      keys: [{ id: 'k1', name: 'n', key: 'sk-full-secret', keyDisplay: 'sk-…' }],
    },
  });
  assert.equal(pub.password, undefined);
  assert.equal(pub.totpSecret, undefined);
  assert.equal(pub.emailPassword, undefined);
  assert.equal(pub.otp, undefined);
  assert.equal(pub.session, undefined);
  assert.equal(pub.provider, 'github');
  assert.equal(pub.login, 'octocat');
  assert.equal(pub.hasSession, true);
  assert.equal(pub.sessionExpiresAt, 999);
  assert.equal(pub.note, '备注');
  assert.equal(pub.dashboard.keys[0].key, undefined);
  assert.equal(pub.dashboard.keys[0].keyDisplay, 'sk-…');
  assert.equal(pub.dashboard.keys[0].id, 'k1');
});

test('toPublicRecord 无 session 时 hasSession=false', () => {
  const pub = toPublicRecord({ email: 'x@y.z', status: '失败' });
  assert.equal(pub.hasSession, false);
  assert.equal(pub.sessionExpiresAt, undefined);
  assert.equal(pub.provider, 'google');
});

test('getCopyableKey 默认选择 Default API Key，也可按 id 精确选择', () => {
  const record = {
    dashboard: {
      keys: [
        { id: 'key_custom', name: 'Custom', key: 'sk-custom' },
        { id: 'key_default', name: 'Default API Key', key: 'sk-default' },
      ],
    },
  };
  assert.equal(getCopyableKey(record).key, 'sk-default');
  assert.equal(getCopyableKey(record, 'key_custom').key, 'sk-custom');
});

test('getCopyableKey 拒绝不存在或没有完整值的 key', () => {
  assert.throws(() => getCopyableKey(null), /账号不存在/);
  assert.throws(() => getCopyableKey({ dashboard: { keys: [] } }), /没有可复制/);
  assert.throws(
    () =>
      getCopyableKey(
        { dashboard: { keys: [{ id: 'key_1', keyDisplay: 'sk-…' }] } },
        'key_1'
      ),
    /完整 API Key 不可用/
  );
  assert.throws(
    () =>
      getCopyableKey(
        { dashboard: { keys: [{ id: 'key_1', key: 'sk-one' }] } },
        'key_missing'
      ),
    /API Key 不存在/
  );
});

test('loadSessions 为旧记录补齐 id 并写回', () => {
  const { path, dir } = tmpFile();
  saveSessions(path, [{ email: 'old@x.com', status: '在线' }]);
  // 手动去掉 id 模拟旧文件
  writeFileSync(path, JSON.stringify([{ email: 'old@x.com', status: '在线' }], null, 2));
  const back = loadSessions(path);
  assert.equal(back.length, 1);
  assert.ok(back[0].id && back[0].id.startsWith('acc_'));
  const again = loadSessions(path);
  assert.equal(again[0].id, back[0].id);
  rmSync(dir, { recursive: true, force: true });
});

test('newRecordId 唯一前缀', () => {
  const a = newRecordId();
  const b = newRecordId();
  assert.ok(a.startsWith('acc_'));
  assert.notEqual(a, b);
});

const SAMPLE_AUTH =
  'Fe26.2**852ad43e5dbe6ab15475dc5de39b58db1a760f68c613b26c67dfad9bd31e2f8d*dypAoOshwLHOgFsBfliGgg*FWk7CjPd23NYqMwcoH257VvvHrctJpIeOyEXqBTUhhnQh2Er9VJJvZhPVK49hoaAHXB5ixWZcy2vRJe31jwafrpesR2TR2e9gwW7Ye--SvjYFtIRazi7RFNf9k1WEeJ52A3lwWt58ZYRcuXClK11gXJpB8lXq1iy_HQVl2VONKdwn2pvlYgGJX4JqR7MKfMSDBR-AU-uolZbHPZ9q2nVzb_9G3grp4RuyXnCWIjLZEJnGy-ZxUc0_c3aBEp6U-vH28kx3JavoxADiunRui26My_3rg6-0jYn_t_QsTDSyMq8KZZ2CoPy4KMRwlm_tJHLQdXQRSI_7PpSU7oGeWim32svZkmN730AdcToFkuBfmA*1815917133947*05cf0d550afd0e45284bcd0e9875629161ec6b55ed46f7f23de88528bbe8f9c1*3AJVlxo1rSXFFIcL1qEBJ1lQSNDFO5UfDVdCGTFM-1E';

test('parseAuthCookieInput 纯值', () => {
  assert.equal(parseAuthCookieInput(SAMPLE_AUTH), SAMPLE_AUTH);
});

test('parseAuthCookieInput 从 Cookie 头提取 auth=', () => {
  const raw = `Cookie: oc_locale=zh; auth=${SAMPLE_AUTH}; path=/`;
  assert.equal(parseAuthCookieInput(raw), SAMPLE_AUTH);
});

test('parseAuthCookieInput 多 cookie 串', () => {
  const raw = `oc_locale=zh; auth=${SAMPLE_AUTH}; other=1`;
  assert.equal(parseAuthCookieInput(raw), SAMPLE_AUTH);
});

test('parseAuthCookieInput 空/无效抛错', () => {
  assert.throws(() => parseAuthCookieInput(''), /请粘贴 cookie/);
  assert.throws(() => parseAuthCookieInput('oc_locale=zh; foo=bar'), /未找到 auth/);
  assert.throws(() => parseAuthCookieInput('short'), /过短/);
});

test('inferAuthCookieExpiresAt 从 Fe26 时间戳段读取', () => {
  const exp = inferAuthCookieExpiresAt(SAMPLE_AUTH, { now: 1e12 });
  assert.equal(exp, 1815917133947);
});

test('inferAuthCookieExpiresAt 无时间戳时用 defaultTtl', () => {
  const now = 1_700_000_000_000;
  const exp = inferAuthCookieExpiresAt('plain-token-without-ts-xxxx', {
    now,
    defaultTtlMs: 1000,
  });
  assert.equal(exp, now + 1000);
});
