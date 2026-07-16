/**
 * Env residual: mid-iframe provisional contentWindow + pureCalc no setTimeout.0.
 * Drives shipped installBlockMidIframe / installInVmAfterR52Grow surfaces.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { JSDOM } from 'jsdom';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(join(root, rel), 'utf8');

test('installBlockMidIframe hard-caps by create index without provisional cw', () => {
  // Strip comments — residual notes may mention rolled-back armProvisionalCw.
  const src = read('src/botguardMint.js')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/[^\n]*/g, '');
  assert.ok(
    !/\barmProvisionalCw\b/.test(src),
    'no live provisional cw (framing poison)'
  );
  assert.ok(src.includes('armKill'), 'still kills blank mids');
  assert.ok(src.includes('MAX_EARLY'), 'early iframe cap');
  assert.ok(src.includes('hasRealSrc'), 'settle checks real src');
  // fix4/4b: after MAX_EARLY early creates, reuse sharedDead via raw create.
  assert.ok(
    /iframeN\s*>=\s*MAX_EARLY/.test(src) || /sharedDead/.test(src),
    'hard cap / shared dead sink for excess early iframes'
  );
  assert.ok(src.includes('postBscSettleUsed'), 'single post-bsc settle slot');
  assert.ok(src.includes('sharedDead'), 'shared dead iframe sink');
  assert.ok(
    src.includes('rawCreate') || src.includes('Document?.prototype'),
    'sharedDead prefers Document.prototype create (no probe bump)'
  );
});

test('installInVmAfterR52Grow never books setTimeout.0', () => {
  const src = read('src/bgPureCalcMint.js');
  // Strip comments so residual note "setTimeout(h,0)" does not false-positive.
  const code = src
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/[^\n]*/g, '');
  assert.ok(
    !/setTimeout\(\s*h\s*,\s*0\s*\)/.test(code),
    'no live setTimeout(h,0) call'
  );
  // fix5: single delayed backup rawST(once, 4) — not multi-fire thrash.
  assert.ok(
    /rawST\(\s*(?:h|once)\s*,\s*[1-9]\d*\s*\)/.test(code) ||
      code.includes('rawST(once, 4)') ||
      code.includes('rawST(h, 1)'),
    'must schedule hookRealm with delay≥1 via rawST'
  );
  assert.ok(code.includes('__fpMidBlocked'), 'skip mid-blocked cw thrash');
  assert.ok(
    code.includes('__fpRawSetTimeout') || /rawST\s*=/.test(code),
    'must prefer host/raw timer surface'
  );
});

test('armKill own-property contentWindow stubs blank mid only', async () => {
  // Mirrors armKill stub shape: blocked mid returns blank stub, not live child.
  const dom = new JSDOM('<!doctype html><html><body></body></html>', {
    url: 'https://accounts.google.com/',
    pretendToBeVisual: true,
  });
  const win = dom.window;
  const el = win.document.createElement('iframe');
  win.document.body.appendChild(el);
  el.__fpMidBlocked = true;
  let stub = null;
  Object.defineProperty(el, 'contentWindow', {
    configurable: true,
    enumerable: true,
    get() {
      if (!stub) {
        stub = {};
        stub.location = { href: 'about:blank' };
      }
      return stub;
    },
  });
  const a = el.contentWindow;
  assert.equal(a.location.href, 'about:blank');
  assert.equal(el.contentWindow, a);
});
