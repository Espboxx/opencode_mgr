import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { parseAccounts } from '../src/accountParser.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

test('parseAccounts 解析块格式账号', () => {
  const text = readFileSync(join(__dirname, 'fixtures/accounts-sample.txt'), 'utf8');
  const accounts = parseAccounts(text);
  assert.equal(accounts.length, 2);
  assert.equal(accounts[0].email, 'alice@example.com');
  assert.equal(accounts[0].password, 'p@ss:w0rd');
  assert.equal(accounts[1].email, 'bob@example.com');
  assert.equal(accounts[1].password, 'mail4mmo@');
});

test('parseAccounts 跳过缺字段块', () => {
  const text = 'ID: only@example.com\n\nPass: orphan@';
  const accounts = parseAccounts(text);
  assert.equal(accounts.length, 0);
});

test('parseAccounts 空文本返回空数组', () => {
  assert.deepEqual(parseAccounts(''), []);
});
