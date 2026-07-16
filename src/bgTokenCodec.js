/**
 * Pure structural codec for Google BotGuard bang tokens (`!…`).
 *
 * Does NOT mint tokens. Decodes wire framing for chrome/jsdom residual analysis
 * and future pure-calc reassembly research.
 *
 * Observed layout (2026-07-15, TL tokens):
 *   [0..5)   head checksum / brand
 *   [5..48)  mid shared prefix (cd0006…; live chrome 2026-07-16 = cd000630…)
 *   [48..r52-4) preR ciphertext
 *   [r52-4..r52) prev BE u32 (length of previous field)
 *   [r52]    tag 0x52
 *   [r52+1..+5) next BE u32 (payload length)
 *   [r52+5..+11) marker 6801077e004b / 004c
 *   [r52+11..) body + trailing fields
 *   AAAA / AgAAA appears in base64 around char index ~129
 */

/** Live chrome mid8 (same-prog oracle 2026-07-16). */
export const CHROME_MID8_LIVE = 'cd00063054b16310';
/** Historical chrome mid8 (TL dumps / fullGate era). */
export const CHROME_MID8_HIST = 'cd00067082979e50';

/**
 * @param {Buffer|Uint8Array|string} mid8 bytes[5..13) or hex string
 * @returns {boolean}
 */
export function isChromeMidPrefix(mid8) {
  const h =
    typeof mid8 === 'string'
      ? mid8.slice(0, 16).toLowerCase()
      : Buffer.from(mid8).subarray(0, 8).toString('hex');
  return h === CHROME_MID8_LIVE || h === CHROME_MID8_HIST;
}

/**
 * @param {string} tok bang token starting with !
 * @returns {Buffer|null}
 */
export function bangToBuffer(tok) {
  if (!tok || typeof tok !== 'string' || !tok.startsWith('!')) return null;
  try {
    let b = tok.slice(1).replace(/-/g, '+').replace(/_/g, '/');
    while (b.length % 4) b += '=';
    return Buffer.from(b, 'base64');
  } catch {
    return null;
  }
}

/**
 * Locate first plausible 0x52 attestation field near chrome natural offset.
 * @param {Buffer} buf
 * @returns {{ at: number, prev: number, next: number, payload: Buffer, marker: string, body: Buffer }|null}
 */
export function findR52(buf) {
  if (!buf || buf.length < 100) return null;
  for (let i = 80; i < Math.min(buf.length - 8, 160); i++) {
    if (buf[i] !== 0x52) continue;
    const next = buf.readUInt32BE(i + 1);
    if (next <= 0 || next > 4000) continue;
    if (i < 4) continue;
    const prev = buf.readUInt32BE(i - 4);
    if (prev <= 0 || prev > 500) continue;
    const end = Math.min(i + 5 + next, buf.length);
    const payload = buf.subarray(i + 5, end);
    if (payload.length < 6) continue;
    return {
      at: i,
      prev,
      next,
      payload,
      marker: payload.subarray(0, 6).toString('hex'),
      body: payload.subarray(6),
      bodyLen: Math.max(0, payload.length - 6),
    };
  }
  return null;
}

/**
 * Full structural decode of a bang token.
 * @param {string} tok
 */
export function decodeBangToken(tok) {
  const buf = bangToBuffer(tok);
  if (!buf) return { ok: false, err: 'not bang' };
  const r52 = findR52(buf);
  const hex = buf.toString('hex');
  const markerIdx = hex.indexOf('6801077e004');
  // fieldStart = r52at - 4 - prev; chromeFieldLayout ⇔ ∈ [46,56]
  // overshoot = prev - preRLen; fieldStart = 48 - overshoot (mid swallow when >0)
  const preRLen = r52 && r52.at >= 52 ? r52.at - 4 - 48 : null;
  const fieldStart =
    r52 && r52.prev != null ? r52.at - 4 - r52.prev : null;
  const overshoot =
    r52 && preRLen != null && r52.prev != null ? r52.prev - preRLen : null;
  const chromeFieldLayout =
    fieldStart != null && fieldStart >= 46 && fieldStart <= 56;
  const prevInBand =
    r52?.prev != null && r52.prev >= 24 && r52.prev <= 48;
  const bodyInBand =
    r52?.bodyLen != null && r52.bodyLen >= 16 && r52.bodyLen <= 48;
  const out = {
    ok: true,
    len: tok.length,
    bytes: buf.length,
    hasAAAA: tok.includes('AAAA'),
    aaaaAt: tok.indexOf('AAAA'),
    head5: buf.subarray(0, 5).toString('hex'),
    mid5_48: buf.subarray(5, Math.min(48, buf.length)).toString('hex'),
    // Live chrome cold (2026-07-16 same-prog oracle): mid8=cd00063054b16310.
    // Historical chrome TL era used cd00067082979e50 — accept both.
    midEqChromePrefix: isChromeMidPrefix(buf.subarray(5, 13)),
    r52: r52
      ? {
          at: r52.at,
          prev: r52.prev,
          next: r52.next,
          bodyLen: r52.bodyLen,
          marker: r52.marker,
          bodyHead: r52.body.subarray(0, 32).toString('hex'),
          fieldStart,
          chromeFieldLayout,
          overshoot,
        }
      : null,
    fieldStart,
    chromeFieldLayout,
    overshoot,
    prevInBand,
    bodyInBand,
    // Framing gate used by purecalc residual (criterion 2): R52 + layout + bands
    chromeColdFraming:
      !!r52 &&
      chromeFieldLayout &&
      prevInBand &&
      bodyInBand &&
      isChromeMidPrefix(buf.subarray(5, 13)),
    markerAt: markerIdx >= 0 ? markerIdx / 2 : -1,
    // bytes after first r52 payload (bulk residual vs chrome ~675B)
    afterR52Bytes: r52
      ? Math.max(0, buf.length - (r52.at + 5 + r52.next))
      : null,
    afterR52Head: r52
      ? buf
          .subarray(
            r52.at + 5 + r52.next,
            Math.min(buf.length, r52.at + 5 + r52.next + 48)
          )
          .toString('hex')
      : null,
    preRLen,
    preRHex:
      r52 && r52.at >= 52
        ? buf.subarray(48, r52.at - 4).toString('hex')
        : null,
    prevBeHex: r52 ? buf.subarray(r52.at - 4, r52.at).toString('hex') : null,
    tail16: buf.subarray(Math.max(0, buf.length - 16)).toString('hex'),
  };
  return out;
}

/**
 * Compare two bang tokens structurally (chrome oracle vs jsdom).
 * @param {string} chromeTok
 * @param {string} jsdomTok
 */
export function diffBangTokens(chromeTok, jsdomTok) {
  const c = decodeBangToken(chromeTok);
  const j = decodeBangToken(jsdomTok);
  if (!c.ok || !j.ok) return { ok: false, c, j };
  return {
    ok: true,
    deltaBytes: c.bytes - j.bytes,
    deltaLen: c.len - j.len,
    midEq: c.mid5_48 === j.mid5_48,
    midPrefixEq: c.midEqChromePrefix && j.midEqChromePrefix,
    r52AtEq: c.r52?.at === j.r52?.at,
    prev: { chrome: c.r52?.prev, jsdom: j.r52?.prev },
    bodyLen: { chrome: c.r52?.bodyLen, jsdom: j.r52?.bodyLen },
    afterR52: { chrome: c.afterR52Bytes, jsdom: j.afterR52Bytes },
    marker: { chrome: c.r52?.marker, jsdom: j.r52?.marker },
    chrome: c,
    jsdom: j,
  };
}

/**
 * Walk after-0x52 region.
 *
 * Empirical (encrypt_path_natural 2026-07-15): chrome afterR52 ≈ 1743B is a
 * **continuous ciphertext stream**, not a chain of BE-u32-tagged subfields
 * (field walker finds 0 hits). Still try tagged parse; always report stream stats.
 *
 * @param {string|Buffer} tokOrBuf
 * @returns {{ r52: object|null, fields: object[], stream: object|null, tail: object|null }}
 */
export function walkBangFields(tokOrBuf) {
  const buf =
    typeof tokOrBuf === 'string' ? bangToBuffer(tokOrBuf) : tokOrBuf;
  if (!buf) return { r52: null, fields: [], stream: null, tail: null };
  const r52 = findR52(buf);
  const fields = [];
  if (!r52) return { r52: null, fields, stream: null, tail: null };

  const streamAt = r52.at + 5 + r52.next;
  const end = buf.length;
  const streamBuf = buf.subarray(streamAt, end);

  // Best-effort tagged walk (usually empty on real tokens)
  let p = streamAt;
  let guard = 0;
  while (p < end - 5 && guard++ < 80) {
    let len = buf.readUInt32BE(p);
    let tag = null;
    let payloadAt = p + 4;
    if (len <= 0 || len > 4000 || payloadAt + len > end + 8) {
      tag = buf[p];
      len = buf.readUInt32BE(p + 1);
      payloadAt = p + 5;
      if (len <= 0 || len > 4000 || payloadAt + Math.min(len, 8) > end) {
        p++;
        continue;
      }
    }
    const payEnd = Math.min(payloadAt + len, end);
    const payload = buf.subarray(payloadAt, payEnd);
    fields.push({
      at: p,
      tag: tag == null ? null : '0x' + tag.toString(16).padStart(2, '0'),
      len,
      head: payload.subarray(0, Math.min(16, payload.length)).toString('hex'),
      fullyContained: payloadAt + len <= end,
    });
    p = payloadAt + len;
  }

  // Byte histogram / entropy of afterR52 stream (pure-calc fingerprint)
  const hist = new Array(256).fill(0);
  for (let i = 0; i < streamBuf.length; i++) hist[streamBuf[i]]++;
  let entropy = 0;
  const n = streamBuf.length || 1;
  for (let i = 0; i < 256; i++) {
    if (!hist[i]) continue;
    const pbit = hist[i] / n;
    entropy -= pbit * Math.log2(pbit);
  }

  const stream = {
    at: streamAt,
    len: streamBuf.length,
    head32: streamBuf.subarray(0, Math.min(32, streamBuf.length)).toString('hex'),
    tail16: streamBuf
      .subarray(Math.max(0, streamBuf.length - 16))
      .toString('hex'),
    entropyBits: Math.round(entropy * 1000) / 1000,
    // high entropy (~8) ⇒ compressed/encrypted blob, not structured tags
    likelyCipherstream: entropy > 7.2 && fields.length === 0,
  };

  const tail =
    p < end && fields.length
      ? {
          at: p,
          len: end - p,
          head: buf.subarray(p, Math.min(p + 32, end)).toString('hex'),
        }
      : streamBuf.length
        ? {
            at: streamAt,
            len: streamBuf.length,
            head: stream.head32,
          }
        : null;

  return {
    r52: {
      at: r52.at,
      prev: r52.prev,
      next: r52.next,
      bodyLen: r52.bodyLen,
      marker: r52.marker,
    },
    fields,
    stream,
    tail,
    afterR52Bytes: streamBuf.length,
  };
}

/**
 * Score how close a token is to chrome natural TL framing (lower better).
 * Pure metric — no network.
 */
export function scoreChromeLikeFraming(tok) {
  const d = decodeBangToken(tok);
  if (!d.ok || !d.r52) return 1e9;
  let s = 0;
  s += Math.abs((d.r52.prev ?? 0) - 30) * 2;
  s += Math.abs((d.r52.bodyLen ?? 0) - 36) * 3;
  s += Math.abs((d.r52.next ?? 0) - 42) * 2;
  // fieldStart residual: chrome TL ~48; mid-swallow (≪48) is hard fail signal
  if (d.chromeFieldLayout) s -= 80;
  else if (d.fieldStart != null) {
    if (d.fieldStart >= 40 && d.fieldStart < 46) s -= 10;
    else if (d.fieldStart < 40) s += 50 + (48 - d.fieldStart);
    else if (d.fieldStart > 56) s += 20;
  }
  if (d.r52.marker === '6801077e004b') s -= 20;
  else s += 40;
  if (d.hasAAAA) s -= 15;
  else s += 30;
  // natural TL ~1899–2000 bytes; compact thrash ~1220
  if (d.bytes >= 1800 && d.bytes <= 2100) s -= 40;
  else if (d.bytes >= 1600 && d.bytes < 1800) s += 10;
  else if (d.bytes < 1400) s += 80;
  else s += Math.abs(d.bytes - 1900) / 10;
  // pure-calc residual: chrome natural afterR52 ≥ 1600; compact ≤ 1200
  if (d.afterR52Bytes != null) {
    if (d.afterR52Bytes >= 1600) s -= 50;
    else if (d.afterR52Bytes >= 1300) s -= 15;
    else if (d.afterR52Bytes >= 500 && d.afterR52Bytes < 1200) s += 35;
    else if (d.afterR52Bytes < 200) s += 40;
  }
  return s;
}

// ---------------------------------------------------------------------------
// Finalize pure model (reversed 2026-07-16 from live interpreter)
// See research/zero_probe/seal_pipeline_pure.md
//
// w==4 (BEFORE assemble): FU = BE16(preAssembleLen + 2)
// w==86: append TLV / tag153(reg272) into reg154
// w==18:
//   u = random_bytes(2) || reg[154]
//   u[1] = u[0] ^ 3
//   u[3] = u[1] ^ FU[0]
//   u[4] = u[1] ^ FU[1]
//   bang = "!" + base64url(u)
// ---------------------------------------------------------------------------

/** @param {number} n @returns {[number, number]} */
export function be16(n) {
  return [(n >>> 8) & 255, n & 255];
}

/** @param {ArrayLike<number>|Buffer} bytes */
export function base64urlEncode(bytes) {
  return Buffer.from(bytes)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

/**
 * Pure finalize: wrap reg154 payload into bang token.
 * FU is snapshotted at pre-assemble time (not final length).
 *
 * @param {ArrayLike<number>} reg154 final reg154 after assemble
 * @param {number} [r0] first random prelude byte
 * @param {number} [preAssembleLen] if omitted, uses reg154.length (synthetic only)
 * @returns {string} bang token
 */
export function finalizeBangFromReg154(
  reg154,
  r0 = (Math.random() * 255) | 0,
  preAssembleLen
) {
  const arr = Array.from(reg154);
  const pre = preAssembleLen == null ? arr.length : preAssembleLen;
  const FU = be16(pre + 2);
  const u = [r0 & 255, 0, ...arr];
  u[1] = u[0] ^ 3;
  u[3] = u[1] ^ FU[0];
  u[4] = u[1] ^ FU[1];
  return '!' + base64urlEncode(u);
}

/**
 * Invert finalize layer of a bang token.
 * Recovers prelude + FU + preAssembleLen. reg154[1],reg154[2] destroyed by checksum.
 *
 * @param {string} tok
 */
export function invertFinalize(tok) {
  const buf = bangToBuffer(tok);
  if (!buf || buf.length < 5) return { ok: false, err: 'not bang' };
  const r0 = buf[0];
  const r1 = buf[1];
  const preludeOk = (r0 ^ 3) === r1;
  const FU0 = r1 ^ buf[3];
  const FU1 = r1 ^ buf[4];
  const fuVal = (FU0 << 8) | FU1;
  const preAssembleLen = fuVal - 2;
  const finalReg154Len = buf.length - 2;
  // marker family 6801077eXXXX
  let markerAt = -1;
  let markerTail = null;
  for (let i = 0; i < buf.length - 5; i++) {
    if (
      buf[i] === 0x68 &&
      buf[i + 1] === 0x01 &&
      buf[i + 2] === 0x07 &&
      buf[i + 3] === 0x7e
    ) {
      markerAt = i;
      markerTail =
        buf[i + 4].toString(16).padStart(2, '0') +
        buf[i + 5].toString(16).padStart(2, '0');
      break;
    }
  }
  return {
    ok: preludeOk,
    preludeOk,
    r0,
    r1,
    FU: [FU0, FU1],
    FU_hex:
      FU0.toString(16).padStart(2, '0') + FU1.toString(16).padStart(2, '0'),
    fuVal,
    preAssembleLen,
    finalReg154Len,
    assembledDelta: finalReg154Len - preAssembleLen,
    midAt: isChromeMidPrefix(buf.subarray(5, 13)) ? 5 : -1,
    mid8: buf.subarray(5, 13).toString('hex'),
    markerAt,
    markerTail,
    // full chrome path uses 004b/004c; incomplete local bsc often 0017
    markerComplete: markerTail === '004b' || markerTail === '004c',
    head5: buf.subarray(0, 5).toString('hex'),
    bytes: buf.length,
  };
}

/**
 * Decode bang with finalize invert + structural R52 (if present).
 * @param {string} tok
 */
export function decodeBangWithFinalize(tok) {
  const inv = invertFinalize(tok);
  const struct = decodeBangToken(tok);
  return { finalize: inv, struct };
}

// ---------------------------------------------------------------------------
// Length-writer pure model (reversed 2026-07-16 night)
// See research/zero_probe/LENGTH_WRITER_PURE.md
//
// gh(vm, width):
//   regId = C(vm,42); destReg = C(vm,47); value = M(regId,vm)
//   N8(3, F(value, width), destReg, vm)
//
// F is the BE serializer. Wire prev is exactly M(regId) at the gh call
// after 0x02 terminator — not buffer.length (always 93 at 0x52).
// ---------------------------------------------------------------------------

/**
 * Pure big-endian split (MBA-deobfuscated F).
 * Live: F(44,4) → [0,0,0,44]; F(0x12345678,4) → [0x12,0x34,0x56,0x78]
 *
 * @param {number} value
 * @param {number} [width=4]
 * @returns {number[]}
 */
export function beSplit(value, width = 4) {
  const v = value >>> 0;
  const w = width | 0;
  const out = new Array(w);
  for (let i = 0; i < w; i++) {
    out[i] = (v >>> ((w - 1 - i) * 8)) & 255;
  }
  return out;
}

/** Alias matching live interpreter symbol F. */
export const F = beSplit;

/**
 * MBA lo-byte identity used by N8 leading-byte path:
 * (H|255)+~H- -256-2*(~H&255) ≡ H & 255
 * @param {number} h
 */
export function mbaLoByte(h) {
  return ((h | 255) + ~h - -256 - 2 * (~h & 255)) & 255;
}

/**
 * MBA XOR identity used by N8 XOR-stream path (opcodes 357/245/339):
 * (K|q)+~K-(~K|q) ≡ K ^ q
 * @param {number} k
 * @param {number} q
 */
export function mbaXorByte(k, q) {
  return ((k | q) + ~k - (~k | q)) & 255;
}

/**
 * Plain N8 push (prev/next BE path — not XOR body opcodes).
 * @param {number[]} holder
 * @param {number[]} bytes from F(value,width)
 * @param {number} [leadingByte]
 */
export function n8PlainPush(holder, bytes, leadingByte) {
  if (leadingByte != null && leadingByte !== undefined) {
    holder.push(mbaLoByte(leadingByte));
  }
  for (const b of bytes) holder.push(b & 255);
  return holder;
}

/**
 * Overshoot math for chrome-layout tokens (r52at=95, mid ends @48).
 * @param {number} prev wire prev BE
 * @param {number} [r52at=95]
 * @param {number} [midEnd=48]
 */
export function overshootFromPrev(prev, r52at = 95, midEnd = 48) {
  const preRLen = r52at - 4 - midEnd; // 43 when defaults
  const overshoot = prev - preRLen;
  const fieldStart = midEnd - overshoot;
  return {
    prev,
    preRLen,
    overshoot,
    fieldStart,
    chromeLayout: fieldStart >= 46 && fieldStart <= 56,
    chromeColdBand: prev >= 43 && prev <= 46,
  };
}

/**
 * Emit wire prev field after 0x02 terminator (pure).
 * Does not invent the integer — caller supplies M(regId).
 *
 * @param {number[]} sealArray current seal bytes ending with 0x02
 * @param {number} prevLengthInteger value from M(regId)
 * @returns {number[]} same array with F(prev,4) appended
 */
export function appendPrevBe(sealArray, prevLengthInteger) {
  n8PlainPush(sealArray, beSplit(prevLengthInteger, 4));
  return sealArray;
}
