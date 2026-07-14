import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadSessions, saveSessions, isExpired, toPublicRecord, newRecordId } from '../src/sessionStore.js';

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
    password: 'secret',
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
  assert.equal(pub.session, undefined);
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
