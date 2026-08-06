import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';

const html = readFileSync(new URL('../renderer/index.html', import.meta.url), 'utf8');
const script = readFileSync(new URL('../renderer/app.js', import.meta.url), 'utf8');

function settle() {
  return new Promise((resolve) => setImmediate(resolve));
}

test('账号行一键复制默认 Key，明细行按 Key ID 精确复制', async () => {
  const calls = [];
  const dom = new JSDOM(html, { runScripts: 'outside-only' });
  dom.window.setTimeout = () => 0;
  dom.window.api = {
    getLoginConfig: async () => ({ mode: 'purecalc', label: 'purecalc' }),
    getAccounts: async () => [
      {
        id: 'acc_1',
        email: 'user@example.com',
        status: '在线',
        dashboard: {
          subscribed: true,
          keys: [
            { id: 'key_custom', name: 'Custom', keyDisplay: 'sk-c…tom' },
            { id: 'key_default', name: 'Default API Key', keyDisplay: 'sk-d…ult' },
          ],
        },
      },
    ],
    copyKey: async (...args) => {
      calls.push(args);
      return { ok: true };
    },
    getAccountKeys: async (email) => ({
      email,
      keys: [
        {
          id: 'key_custom',
          name: 'Custom',
          key: 'sk-custom-full-12345678901234567890',
          keyDisplay: 'sk-c…tom',
        },
        {
          id: 'key_default',
          name: 'Default API Key',
          key: 'sk-default-full-12345678901234567890',
          keyDisplay: 'sk-d…ult',
        },
      ],
    }),
    onUpdate: () => {},
    onUpdateAll: () => {},
    onStatus: () => {},
  };

  dom.window.eval(script);
  await settle();
  await settle();

  const rowCopy = dom.window.document.querySelector(
    '#tbody button[data-act="copy-key"]'
  );
  assert.ok(rowCopy);
  assert.equal(rowCopy.dataset.keyId, 'key_default');
  rowCopy.click();
  await settle();
  assert.deepEqual(calls[0], ['acc_1', 'key_default']);
  assert.equal(rowCopy.textContent, '已复制');

  dom.window.document.querySelector('#tbody button[data-act="keys"]').click();
  await settle();
  await settle();

  // Keys 面板应展开在当前账号行下方（而不是页面底部 #key-panel）
  const openRow = dom.window.document.querySelector('#tbody tr[data-open-key]');
  assert.ok(openRow, 'Keys 面板应展开在当前账号行下方');
  assert.ok(!dom.window.document.querySelector('#key-panel'), '底部 #key-panel 已移除');
  const detailCopies = openRow.querySelectorAll('button[data-act="copy-key"]');
  assert.equal(detailCopies.length, 2);
  // 明细应显示完整 key（含 sk- 前缀、无脱敏省略号）
  const fullKeyCode = openRow.querySelector('td code');
  assert.ok(fullKeyCode.textContent.startsWith('sk-'), '应显示完整 key 而非脱敏');
  assert.ok(!fullKeyCode.textContent.includes('…'), '完整 key 不应含省略号');
  detailCopies[0].click();
  await settle();
  assert.deepEqual(calls[1], ['acc_1', 'key_custom']);
});
