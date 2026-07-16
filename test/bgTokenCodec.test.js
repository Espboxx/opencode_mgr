import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  bangToBuffer,
  decodeBangToken,
  findR52,
  scoreChromeLikeFraming,
  diffBangTokens,
  walkBangFields,
  finalizeBangFromReg154,
  invertFinalize,
  decodeBangWithFinalize,
  beSplit,
  F,
  mbaLoByte,
  mbaXorByte,
  appendPrevBe,
  overshootFromPrev,
} from '../src/bgTokenCodec.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Synthetic bang with 0x52 field at offset 95 (chrome natural layout).
function synthBang({ prev = 43, next = 36, bodyLen = 30 } = {}) {
  const buf = Buffer.alloc(200);
  buf[0] = 0xa8;
  buf[1] = 0xab;
  buf[2] = 0xa5;
  buf[3] = 0xab;
  buf[4] = 0xcf;
  // mid prefix chrome-like (live 2026-07-16)
  Buffer.from('cd00063054b16310', 'hex').copy(buf, 5);
  const at = 95;
  buf.writeUInt32BE(prev, at - 4);
  buf[at] = 0x52;
  buf.writeUInt32BE(next, at + 1);
  Buffer.from('6801077e004b', 'hex').copy(buf, at + 5);
  for (let i = 0; i < bodyLen; i++) buf[at + 11 + i] = (i * 7) & 0xff;
  const b64 = buf
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
  // inject AAAA marker in string for hasAAAA checks
  return '!' + b64.slice(0, 120) + 'AAAA' + b64.slice(120);
}

test('bangToBuffer decodes url-safe base64', () => {
  const tok = synthBang();
  const buf = bangToBuffer(tok);
  assert.ok(buf);
  assert.ok(buf.length >= 100);
});

test('findR52 locates prev/next/marker', () => {
  const tok = synthBang({ prev: 43, next: 36, bodyLen: 30 });
  const buf = bangToBuffer(tok);
  const r = findR52(buf);
  assert.ok(r);
  assert.equal(r.prev, 43);
  assert.equal(r.next, 36);
  assert.equal(r.marker, '6801077e004b');
  assert.equal(r.bodyLen, 30);
});

test('decodeBangToken reports chrome-like framing', () => {
  const tok = synthBang();
  const d = decodeBangToken(tok);
  assert.equal(d.ok, true);
  assert.equal(d.r52.prev, 43);
  assert.equal(d.r52.bodyLen, 30);
  assert.ok(d.midEqChromePrefix);
  // fieldStart = r52at - 4 - prev (AAAA inject may shift absolute r52at)
  const expectFs = d.r52.at - 4 - d.r52.prev;
  assert.equal(d.fieldStart, expectFs);
  assert.equal(d.r52.fieldStart, expectFs);
  assert.equal(d.chromeFieldLayout, expectFs >= 46 && expectFs <= 56);
  assert.equal(d.prevInBand, true);
  assert.equal(d.bodyInBand, true);
  // overshoot = prev - preRLen; clean when fieldStart ≈ 48
  assert.equal(typeof d.overshoot, 'number');
});

test('decodeBangToken flags mid-swallow when prev overshoots', () => {
  // Large prev forces fieldStart ≪ 48 regardless of AAAA shift
  const tok = synthBang({ prev: 80, next: 36, bodyLen: 30 });
  const d = decodeBangToken(tok);
  assert.ok(d.fieldStart != null);
  assert.ok(d.fieldStart < 40, 'fieldStart mid-swallow got ' + d.fieldStart);
  assert.equal(d.chromeFieldLayout, false);
  assert.equal(d.chromeColdFraming, false);
  assert.ok(d.overshoot > 0);
});

test('scoreChromeLikeFraming prefers natural body band', () => {
  const good = synthBang({ prev: 30, next: 42, bodyLen: 36 });
  const thrash = synthBang({ prev: 80, next: 12, bodyLen: 6 });
  assert.ok(scoreChromeLikeFraming(good) < scoreChromeLikeFraming(thrash));
  // fieldStart chrome layout beats mid-swallow even with similar body
  const layout = synthBang({ prev: 43, next: 36, bodyLen: 30 });
  const swallow = synthBang({ prev: 70, next: 36, bodyLen: 30 });
  assert.ok(scoreChromeLikeFraming(layout) < scoreChromeLikeFraming(swallow));
});

test('diffBangTokens reports byte delta', () => {
  const a = synthBang({ prev: 27, next: 36, bodyLen: 30 });
  const b = synthBang({ prev: 50, next: 20, bodyLen: 14 });
  const d = diffBangTokens(a, b);
  assert.equal(d.ok, true);
  assert.equal(typeof d.deltaBytes, 'number');
  assert.equal(d.prev.chrome, 27);
  assert.equal(d.prev.jsdom, 50);
});

test('walkBangFields returns afterR52 inventory', () => {
  // Build buffer with r52 + one trailing BE-length field
  const buf = Buffer.alloc(200);
  const at = 95;
  buf.writeUInt32BE(30, at - 4);
  buf[at] = 0x52;
  buf.writeUInt32BE(12, at + 1); // next=12 → marker6+body6
  Buffer.from('6801077e004b', 'hex').copy(buf, at + 5);
  const after = at + 5 + 12;
  buf.writeUInt32BE(8, after);
  for (let i = 0; i < 8; i++) buf[after + 4 + i] = 0xab;
  const b64 = buf
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
  const w = walkBangFields('!' + b64);
  assert.ok(w.r52);
  assert.equal(w.r52.prev, 30);
  assert.ok(w.afterR52Bytes >= 12);
});

test('finalizeBangFromReg154 + invertFinalize roundtrip (pre=final)', () => {
  const reg = Array.from({ length: 100 }, (_, i) => (i * 17 + 3) & 255);
  const bang = finalizeBangFromReg154(reg, 0x5a);
  const inv = invertFinalize(bang);
  assert.equal(inv.ok, true);
  assert.equal(inv.preludeOk, true);
  assert.equal(inv.r0, 0x5a);
  assert.equal(inv.r1, 0x5a ^ 3);
  assert.equal(inv.preAssembleLen, 100);
  assert.equal(inv.finalReg154Len, 100);
  assert.equal(inv.FU_hex, '0066'); // BE16(102)
  assert.equal(inv.assembledDelta, 0);
});

test('invertFinalize recovers preAssembleLen when FU snapshotted early', () => {
  // Simulate chrome: preAssemble=98, then assemble grows reg154 to 1280
  // mid at reg[3..] → u[5..] after 2-byte random + reg0
  const pre = 98;
  const regArr = Array.from({ length: 1280 }, (_, i) => (i * 9 + 1) & 255);
  regArr[0] = 0xa5;
  regArr[3] = 0xcd;
  regArr[4] = 0x00;
  regArr[5] = 0x06;
  regArr[6] = 0x70;
  regArr[7] = 0x82;
  regArr[8] = 0x97;
  regArr[9] = 0x9e;
  regArr[10] = 0x50;
  const bang = finalizeBangFromReg154(regArr, 0xc7, pre);
  const inv = invertFinalize(bang);
  assert.equal(inv.ok, true);
  assert.equal(inv.preAssembleLen, 98);
  assert.equal(inv.finalReg154Len, 1280);
  assert.equal(inv.assembledDelta, 1280 - 98);
  assert.equal(inv.FU_hex, '0064'); // BE16(100)
  assert.equal(inv.midAt, 5);
  assert.equal(inv.mid8, 'cd00067082979e50');
});

test('invertFinalize on live incomplete bsc mint (marker 0017)', () => {
  // Head from jsr_live_bang: preludeOk, pre=88, marker 0017
  const p = path.join(__dirname, '../research/zero_probe/jsr_live_bang.txt');
  if (!fs.existsSync(p)) return; // artifact optional
  const tok = fs.readFileSync(p, 'utf8').trim();
  const inv = invertFinalize(tok);
  assert.equal(inv.preludeOk, true);
  assert.equal(inv.preAssembleLen, 88);
  assert.equal(inv.markerTail, '0017');
  assert.equal(inv.markerComplete, false);
  assert.equal(inv.midAt, 5);
});

test('decodeBangWithFinalize pairs invert + structure', () => {
  const reg = Array.from({ length: 200 }, (_, i) => i & 255);
  // plant R52-ish at offset matching chrome after prelude shift is hard;
  // just check API shape
  const bang = finalizeBangFromReg154(reg, 1, 98);
  const both = decodeBangWithFinalize(bang);
  assert.equal(both.finalize.ok, true);
  assert.equal(both.finalize.preAssembleLen, 98);
  assert.equal(both.struct.ok, true);
});

test('beSplit / F is pure BE serializer (length-writer reverse)', () => {
  assert.deepEqual(beSplit(0, 4), [0, 0, 0, 0]);
  assert.deepEqual(beSplit(43, 4), [0, 0, 0, 43]);
  assert.deepEqual(beSplit(44, 4), [0, 0, 0, 44]);
  assert.deepEqual(beSplit(0x12345678, 4), [0x12, 0x34, 0x56, 0x78]);
  assert.deepEqual(F(256, 4), [0, 0, 1, 0]);
  assert.deepEqual(beSplit(0x64, 2), [0, 0x64]); // FU-style BE16
});

test('mbaLoByte and mbaXorByte match live N8 identities', () => {
  for (const h of [0, 2, 82, 255, 300]) {
    assert.equal(mbaLoByte(h), h & 255);
  }
  for (const [k, q] of [
    [0, 5],
    [0xff, 0x12],
    [0xab, 0xcd],
  ]) {
    assert.equal(mbaXorByte(k, q), (k ^ q) & 255);
  }
});

test('appendPrevBe writes F(prev,4) after 0x02', () => {
  const seal = [0xa5, 0, 0, 0xcd, 0, 6, /*…*/ 0x02];
  // trim to end with 02
  seal.length = 7;
  seal[6] = 2;
  appendPrevBe(seal, 44);
  assert.deepEqual(seal.slice(-5), [2, 0, 0, 0, 44]);
  appendPrevBe(seal, 0); // shouldn't happen; just API
});

test('overshootFromPrev matches chrome cold / thrash math', () => {
  const cold = overshootFromPrev(44);
  assert.equal(cold.preRLen, 43);
  assert.equal(cold.overshoot, 1);
  assert.equal(cold.fieldStart, 47);
  assert.equal(cold.chromeLayout, true);
  assert.equal(cold.chromeColdBand, true);

  const thrash = overshootFromPrev(74);
  assert.equal(thrash.overshoot, 31);
  assert.equal(thrash.fieldStart, 17);
  assert.equal(thrash.chromeLayout, false);
  assert.equal(thrash.chromeColdBand, false);
});
