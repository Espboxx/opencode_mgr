import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadSessions, saveSessions, isExpired } from '../src/sessionStore.js';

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
  const records = [{ email: 'a@b.c', password: 'p@', session: { accessToken: 'tk', expiresAt: 9999 } }];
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
  saveSessions(nested, [{ email: 'a@b.c', password: 'p' }]);
  assert.deepEqual(loadSessions(nested), [{ email: 'a@b.c', password: 'p' }]);
  rmSync(dir, { recursive: true, force: true });
});

test('isExpired null/undefined 视为过期', () => {
  assert.equal(isExpired(undefined), true);
  assert.equal(isExpired(null), true);
});
