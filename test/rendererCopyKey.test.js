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
  const detailCopies = dom.window.document.querySelectorAll(
    '#key-panel button[data-act="copy-key"]'
  );
  assert.equal(detailCopies.length, 2);
  detailCopies[0].click();
  await settle();
  assert.deepEqual(calls[1], ['acc_1', 'key_custom']);
});
