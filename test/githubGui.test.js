import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) =>
  readFileSync(new URL(path, import.meta.url), 'utf8');

test('GUI exposes a dedicated GitHub login action and provider fields', () => {
  const html = read('../renderer/index.html');
  const renderer = read('../renderer/app.js');

  assert.match(
    html,
    /id="btn-add-github"[^>]*>GitHub 登录<\/button>/
  );
  assert.ok(renderer.includes("'btn-add-github'"));
  assert.ok(
    renderer.includes("document.getElementById('btn-add-github').onclick")
  );
  assert.ok(renderer.includes('addGithubAccountsBulk'));
  assert.match(
    renderer,
    /账号----密码----密钥|邮箱----密码----邮箱密码|卡密列表/
  );
  assert.ok(renderer.includes('邮箱----密码----邮箱密码'));
});

test('main process dispatches fresh login from the record provider', () => {
  const main = read('../src/main.js');

  assert.ok(main.includes('function providerForRecord(record)'));
  assert.ok(main.includes('const provider = providerForRecord(record)'));
  assert.ok(main.includes("provider === 'github' ? 'github' : resolveLoginMode()"));
  assert.ok(main.includes("login: provider === 'github' ? login : undefined"));
  assert.match(
    main,
    /totpSecret:\s*provider === 'github' \? record\.totpSecret : undefined/
  );
  assert.ok(main.includes('otp: opts.otp'));
  assert.match(
    main,
    /providerForRecord\(r\) !== provider[\s\S]{0,220}loginForRecord\(r\)/
  );
  assert.ok(main.includes('parseGithubAccountLines'));
  assert.ok(main.includes("add-github-accounts-bulk"));
  assert.ok(main.includes('importGithubFromPaste'));
});

test('private GitHub 2FA values are stripped before renderer IPC', () => {
  const store = read('../src/sessionStore.js');
  assert.match(
    store,
    /const \{ password, totpSecret, emailPassword, otp, session, dashboard, \.\.\.rest \} =\s*record/
  );
});

test('preload exposes GitHub bulk paste IPC', () => {
  const preload = read('../src/preload.js');
  assert.ok(preload.includes('addGithubAccountsBulk'));
  assert.ok(preload.includes('add-github-accounts-bulk'));
});
