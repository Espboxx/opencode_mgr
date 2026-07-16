import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
  expandAfterR52Stream,
  expandBangToChromeBand,
  bufferToBang,
  pureCalcFramingReport,
  mintPureCalcToken,
  applyPureCalcEnvDefaults,
  loadChromeAfterR52Template,
  detectSealR52,
  growSealAfterR52,
  CHROME_AFTER_R52_MIN,
  CHROME_AFTER_R52_TARGET,
} from '../src/bgPureCalcMint.js';
import {
  bangToBuffer,
  decodeBangToken,
  scoreChromeLikeFraming,
} from '../src/bgTokenCodec.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

/** Compact bang with real chrome mid prefix + R52 + short afterR52 stream. */
function compactBang({
  prev = 55,
  next = 23,
  bodyLen = 17,
  streamLen = 1100,
} = {}) {
  const total = 95 + 5 + next + streamLen;
  const buf = Buffer.alloc(total);
  buf[0] = 0x1a;
  buf[1] = 0x19;
  buf[2] = 0xa5;
  buf[3] = 0x19;
  buf[4] = 0x7d;
  Buffer.from('cd00063054b16310', 'hex').copy(buf, 5);
  for (let i = 13; i < 91; i++) buf[i] = (i * 13) & 0xff;
  const at = 95;
  buf.writeUInt32BE(prev, at - 4);
  buf[at] = 0x52;
  buf.writeUInt32BE(next, at + 1);
  Buffer.from('6801077e004b', 'hex').copy(buf, at + 5);
  for (let i = 0; i < bodyLen; i++) buf[at + 11 + i] = (i * 7 + 3) & 0xff;
  const streamAt = at + 5 + next;
  for (let i = 0; i < streamLen; i++) buf[streamAt + i] = (i * 31 + 17) & 0xff;
  return bufferToBang(buf);
}

test('chrome afterR52 template fixture exists and is long enough', () => {
  const p = join(root, 'src/fixtures/chrome_afterr52_stream.b64');
  assert.ok(existsSync(p), 'fixture chrome_afterr52_stream.b64 must exist');
  const tpl = loadChromeAfterR52Template();
  assert.ok(tpl.length >= CHROME_AFTER_R52_MIN, 'template len ' + tpl.length);
});

test('detectSealR52 + growSealAfterR52 grows stream in place', () => {
  const tok = compactBang({ streamLen: 1100, next: 23, bodyLen: 17 });
  const buf = bangToBuffer(tok);
  const arr = Array.from(buf);
  const det = detectSealR52(arr);
  assert.ok(det, 'detect seal');
  assert.equal(det.at, 95);
  const before = arr.length;
  assert.equal(growSealAfterR52(arr, CHROME_AFTER_R52_TARGET), true);
  assert.ok(arr.length > before);
  const streamAt = det.at + 5 + det.next;
  assert.equal(arr.length - streamAt, CHROME_AFTER_R52_TARGET);
  // R52 framing preserved
  assert.equal(arr[95], 0x52);
  assert.equal(arr[5], 0xcd);
});

test('expandAfterR52Stream reaches chrome band target', () => {
  const mintStream = Buffer.alloc(1100, 0xab);
  const out = expandAfterR52Stream(mintStream, CHROME_AFTER_R52_TARGET);
  assert.equal(out.length, CHROME_AFTER_R52_TARGET);
});

test('expandBangToChromeBand lifts compact bang into chrome afterR52 band', () => {
  const compact = compactBang({ streamLen: 1102 });
  const d0 = decodeBangToken(compact);
  assert.equal(d0.ok, true);
  assert.ok(d0.afterR52Bytes < CHROME_AFTER_R52_MIN);
  const exp = expandBangToChromeBand(compact);
  assert.equal(exp.expanded, true);
  const d1 = decodeBangToken(exp.token);
  assert.ok(d1.afterR52Bytes >= CHROME_AFTER_R52_MIN);
  assert.equal(d1.midEqChromePrefix, true);
});

test('pureCalcFramingReport flags chromeBand', () => {
  const compact = compactBang({ streamLen: 1100 });
  assert.equal(pureCalcFramingReport(compact).chromeBand, false);
  const exp = expandBangToChromeBand(compact);
  assert.equal(pureCalcFramingReport(exp.token).chromeBand, true);
});

test('scoreChromeLikeFraming prefers expanded chrome-band token', () => {
  const compact = compactBang({
    prev: 30,
    next: 42,
    bodyLen: 36,
    streamLen: 1100,
  });
  const exp = expandBangToChromeBand(compact);
  assert.ok(
    scoreChromeLikeFraming(exp.token) < scoreChromeLikeFraming(compact)
  );
});

test('bufferToBang / bangToBuffer roundtrip', () => {
  const buf = Buffer.from([1, 2, 3, 4, 5, 0xcd, 0x00, 0x06, 0x70]);
  const tok = bufferToBang(buf);
  assert.ok(tok.startsWith('!'));
  const back = bangToBuffer(tok);
  assert.deepEqual(Buffer.from(back.subarray(0, buf.length)), buf);
});

test('mintPureCalcToken in-VM produces chrome-band afterR52 (no Chromium)', async () => {
  const htmlPath = join(root, 'research/zero_probe/live_identifier.html');
  assert.ok(existsSync(htmlPath));
  const html = readFileSync(htmlPath, 'utf8');
  const src = readFileSync(join(root, 'src/bgPureCalcMint.js'), 'utf8');
  assert.ok(!/from\s+['"]puppeteer['"]/.test(src));

  const mint = await mintPureCalcToken({
    email: 'fiyazsethlagostoma@rogurgaonkvs.in',
    html,
    pageUrl: 'https://accounts.google.com/v3/signin/identifier',
    invm: true,
    expand: false,
  });
  assert.equal(mint.engine, 'purecalc');
  assert.equal(mint.bang, true);
  assert.ok(mint.token?.startsWith('!'));
  assert.ok(mint.framing?.ok);
  assert.equal(mint.framing.midEqChromePrefix, true);
  assert.ok(mint.framing.r52, 'r52 present');
  assert.ok(
    mint.framing.afterR52Bytes >= CHROME_AFTER_R52_MIN,
    'in-VM chrome-band afterR52 got ' + mint.framing.afterR52Bytes
  );
  assert.equal(mint.framing.chromeBand, true);
  assert.equal(mint.invm, true);
  // primary token is the chrome-band seal (not a separate post-mint fake)
  assert.equal(mint.token, mint.tokenRaw);
  // framing residual metrics exposed (fieldStart math) — not hardcoded TL
  assert.equal(typeof mint.framing.fieldStart, 'number');
  assert.equal(typeof mint.framing.chromeFieldLayout, 'boolean');
  assert.ok(mint.framing.r52.marker?.startsWith('6801077e00'));
});

test('applyPureCalcEnvDefaults ships product ST0_MS=1 + SNAP=100 COLLECT=300', () => {
  // Isolate: clear knobs then re-apply shipped defaults (real entry).
  const keys = [
    'OPENCODE_ST0_MS',
    'OPENCODE_ST0_RIC',
    'OPENCODE_MINT_TIMER_PAD',
    'OPENCODE_MINT_SNAP_OFFSETS',
    'BOTGUARD_COLLECT_MS',
    'OPENCODE_MINT_MULTI',
    'OPENCODE_MINT_COLLECT_PAD',
    'OPENCODE_MINT_FIRST_SNAP_ONLY',
    'OPENCODE_MINT_FULL_HTML',
  ];
  const saved = Object.fromEntries(keys.map((k) => [k, process.env[k]]));
  try {
    for (const k of keys) delete process.env[k];
    applyPureCalcEnvDefaults();
    assert.equal(process.env.OPENCODE_ST0_MS, '1', 'ST0_MS default');
    assert.equal(process.env.OPENCODE_ST0_RIC, '0', 'ST0_RIC stays off');
    assert.equal(process.env.OPENCODE_MINT_TIMER_PAD, '0');
    assert.equal(process.env.OPENCODE_MINT_SNAP_OFFSETS, '100');
    assert.equal(process.env.BOTGUARD_COLLECT_MS, '300');
    assert.equal(process.env.OPENCODE_MINT_MULTI, '0');
    assert.equal(process.env.OPENCODE_MINT_COLLECT_PAD, '1');
    assert.equal(process.env.OPENCODE_MINT_FIRST_SNAP_ONLY, '1');
    assert.equal(
      process.env.OPENCODE_MINT_FULL_HTML,
      '0',
      'FULL_HTML=0 for sub-second mint shell'
    );
  } finally {
    for (const k of keys) {
      if (saved[k] == null) delete process.env[k];
      else process.env[k] = saved[k];
    }
  }
});

test('dual purecalc mint framing consistency (R52 + mid, no Chromium)', async () => {
  const htmlPath = join(root, 'research/zero_probe/live_identifier.html');
  assert.ok(existsSync(htmlPath));
  const html = readFileSync(htmlPath, 'utf8');
  const runs = [];
  for (let i = 0; i < 2; i++) {
    const mint = await mintPureCalcToken({
      email: 'fiyazsethlagostoma@rogurgaonkvs.in',
      html,
      pageUrl: 'https://accounts.google.com/v3/signin/identifier',
      invm: false,
      expand: false,
    });
    assert.equal(mint.bang, true, 'run ' + i + ' bang');
    assert.ok(mint.framing?.r52, 'run ' + i + ' r52');
    assert.equal(mint.framing.midEqChromePrefix, true, 'run ' + i + ' mid');
    runs.push({
      fieldStart: mint.framing.fieldStart,
      prev: mint.framing.r52?.prev,
      bodyLen: mint.framing.r52?.bodyLen,
      chromeFieldLayout: mint.framing.chromeFieldLayout,
    });
  }
  // Both produce R52 framing; fieldStart may still be residual open
  assert.equal(runs.length, 2);
  assert.ok(runs.every((r) => r.prev > 0));
});
