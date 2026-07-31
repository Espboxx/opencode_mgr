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

test('parseGithubAccountLines 解析 账号----密码----密钥', async () => {
  const { parseGithubAccountLines } = await import('../src/accountParser.js');
  const text = [
    's2t50yxiu0----KFYpuz8ktEYF!SKI----NTNPF32E3IPDS23V',
    'edzk3178je----jVSJkj7eB6m!eGph----AJRQ6HOK7OFAJGGV',
    '# skip',
    'only-two----password-only',
  ].join('\n');
  const accounts = parseGithubAccountLines(text);
  assert.equal(accounts.length, 3);
  assert.equal(accounts[0].login, 's2t50yxiu0');
  assert.equal(accounts[0].password, 'KFYpuz8ktEYF!SKI');
  assert.equal(accounts[0].totpSecret, 'NTNPF32E3IPDS23V');
  assert.equal(accounts[1].totpSecret, 'AJRQ6HOK7OFAJGGV');
  assert.equal(accounts[2].login, 'only-two');
  assert.equal(accounts[2].password, 'password-only');
  assert.equal(accounts[2].totpSecret, undefined);
});

test('parseGithubAccountLines 兼容卡密列表前缀', async () => {
  const {
    parseGithubAccountLines,
    stripGithubCardPrefix,
  } = await import('../src/accountParser.js');
  assert.equal(
    stripGithubCardPrefix('1. 卡密：user----pass----SECRET'),
    'user----pass----SECRET'
  );
  const text = [
    '【卡密列表】',
    '1. 卡密：l4revilzke----r6hl09vmRawB!SWw----3CUXYGOGRH2RFQ2M',
    '2. 卡密：edzk3178je----jVSJkj7eB6m!eGph----ajrq6hok7ofajggv',
  ].join('\n');
  const accounts = parseGithubAccountLines(text);
  assert.equal(accounts.length, 2);
  assert.equal(accounts[0].login, 'l4revilzke');
  assert.equal(accounts[0].password, 'r6hl09vmRawB!SWw');
  assert.equal(accounts[0].totpSecret, '3CUXYGOGRH2RFQ2M');
  // Base32 规范化为大写
  assert.equal(accounts[1].totpSecret, 'AJRQ6HOK7OFAJGGV');
});

test('parseGithubAccountLines 邮箱登录第三段为邮箱密码', async () => {
  const {
    parseGithubAccountLines,
    classifyGithubThirdField,
  } = await import('../src/accountParser.js');
  assert.deepEqual(classifyGithubThirdField('NTNPF32E3IPDS23V'), {
    totpSecret: 'NTNPF32E3IPDS23V',
  });
  assert.deepEqual(classifyGithubThirdField('adtwb44948'), {
    emailPassword: 'adtwb44948',
  });
  const accounts = parseGithubAccountLines(
    'toddwhite6343@outlook.com----adtwb44948----adtwb44948'
  );
  assert.equal(accounts.length, 1);
  assert.equal(accounts[0].login, 'toddwhite6343@outlook.com');
  assert.equal(accounts[0].password, 'adtwb44948');
  assert.equal(accounts[0].emailPassword, 'adtwb44948');
  assert.equal(accounts[0].totpSecret, undefined);
});
