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

test('parseAccounts 行格式 user----pass 一行一个', () => {
  const text = [
    'alice@example.com----p@ss:w0rd',
    'bob@example.com----mail4mmo@',
    '# comment',
    '  carol@example.com----x----y  ', // password may contain ----
  ].join('\n');
  const accounts = parseAccounts(text);
  assert.equal(accounts.length, 3);
  assert.equal(accounts[0].email, 'alice@example.com');
  assert.equal(accounts[0].password, 'p@ss:w0rd');
  assert.equal(accounts[1].email, 'bob@example.com');
  assert.equal(accounts[1].password, 'mail4mmo@');
  // first ----+ is the separator; rest of line is password
  assert.equal(accounts[2].email, 'carol@example.com');
  assert.equal(accounts[2].password, 'x----y');
});

test('parseAccounts 行格式去重同 email', () => {
  const text = 'a@b.com----1\na@b.com----2\n';
  const accounts = parseAccounts(text);
  assert.equal(accounts.length, 1);
  assert.equal(accounts[0].password, '1');
});

test('parseAccountLines 只认行格式', async () => {
  const { parseAccountLines } = await import('../src/accountParser.js');
  const mixed = 'u@x.com----pw\n\nID: block@x.com\nPass: blockpw\n';
  const lines = parseAccountLines(mixed);
  assert.equal(lines.length, 1);
  assert.equal(lines[0].email, 'u@x.com');
});
