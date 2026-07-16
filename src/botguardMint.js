/**
 * Zero-browser BotGuard token mint.
 * Loads bfkj interpreter + dynamic program from Google identifier HTML
 * inside the Chrome fingerprint env (src/env.js).
 *
 * Prefers evaluating the live gstatic AccountsSignInUi bundle (same script
 * Chrome loads) so window.botguard matches production init, then falls back
 * to ds:4 interpreter string only.
 */
import {
  createFingerprintEnv,
  CHROME_UA,
  WINDOW_METRICS,
  SCREEN_PROPS,
  chromeOtzValue,
} from './env.js';
import { fetch as ufetch, getGlobalDispatcher } from 'undici';

/**
 * Extract BotGuard pack from identifier HTML (ds:4 AF_initDataCallback).
 * @param {string} html
 * @returns {{ view: string, interpreter: string, program: string, globalName: string, hash?: string }}
 */
export function extractBotguardPack(html) {
  if (!html || typeof html !== 'string') throw new Error('extractBotguardPack: html required');

  // Walk all AF_initDataCallback ds:N blobs for bfkj pack.
  // Live chrome-devtools: bfkj may sit under ds:3 (accountchooser) or ds:4
  // (identifier). Prefer longest program string (real attestation program).
  const candidates = [];
  const keys = ['ds:4', 'ds:3', 'ds:2', 'ds:1', 'ds:5', 'ds:0'];
  for (const key of keys) {
    const marker = "key: '" + key + "'";
    let idx = 0;
    while (true) {
      const start = html.indexOf(marker, idx);
      if (start < 0) break;
      const chunk = html.slice(start, start + 300000);
      const dataStart = chunk.indexOf('data:');
      if (dataStart < 0) {
        idx = start + 5;
        continue;
      }
      const dataPart = chunk.slice(dataStart + 5);
      const end = dataPart.indexOf(', sideChannel');
      if (end <= 0) {
        idx = start + 5;
        continue;
      }
      try {
        const data = Function('return (' + dataPart.slice(0, end) + ')')();
        const walk = (node, viewHint) => {
          if (!node) return;
          if (Array.isArray(node)) {
            if (node[0] === 'bfkj') {
              const interpreter = node[1]?.[5];
              const program = node[4];
              const globalName = node[5] || 'botguard';
              if (typeof interpreter === 'string' && typeof program === 'string' && program.length > 500) {
                candidates.push({
                  view:
                    typeof viewHint === 'string'
                      ? viewHint
                      : typeof data?.[3] === 'string'
                        ? data[3]
                        : 'identity-signin-identifier',
                  interpreter,
                  program,
                  globalName,
                  hash: typeof node[3] === 'string' ? node[3] : undefined,
                  key,
                  programLen: program.length,
                });
              }
            }
            for (const c of node) walk(c, viewHint);
          }
        };
        walk(data, data?.[3]);
      } catch {
        /* next */
      }
      idx = start + 5;
    }
  }
  if (candidates.length) {
    // Live chrome-devtools: natural mint uses AOa-prefixed program from ds:3/ds:4
    // (~35k, ~2996B bang tokens with AAAA marker). Prefer AOa/EOa over bare pOa
    // or longest-only ranking — longest pOa programs mint ~1600B without AAAA
    // and MI always returns gf.uicd under both hosts when program is wrong-shaped.
    const prefixRank = (p) => {
      if (typeof p !== 'string') return 0;
      // path_c_oracle / path_c_proto_hits / hook_bg_timeout_m: chrome cold TL
      // consistently uses pOa-prefixed programs (~36k). Prefer pOa over EOa —
      // EOa mints bang+AAAA under jsdom but MI stays gf.uicd even when chrome
      // TL baseline is pOa. AOa still highest if present (once-TL lucky pack).
      // mint_accept_once residual: unknown prefixes like "BODE" (rank was 20)
      // could beat short pOa via programLen — demote unknowns to 0.
      // Live 2026-07-15 identifier packs are oOa-prefixed (~36.8k) only —
      // demoting oOa to rank 5 forced fallbacks / wrong selection when pOa/AOa
      // vanished. Chrome natural MI still TL on oOa (mcp_req260 / mcp_mi_68).
      if (p.startsWith('AOa')) return 100;
      if (p.startsWith('pOa')) return 96;
      if (p.startsWith('oOa')) return 94;
      if (p.startsWith('EOa')) return 90;
      // 2026-07-15 chrome-devtools live identifier pack: kOR* (~36.7k) mints
      // bang+AAAA prev≈49 body≈52 at snap@120ms — keep above unknown size-sort.
      if (p.startsWith('kOR') || p.startsWith('kOa')) return 88;
      if (p.startsWith('uOa')) return 70;
      if (p.startsWith('vOY') || p.startsWith('vOa')) return 40;
      // ZOV* packs observed as chrome-cold mint failures (nLog empty) and
      // marker 004c uicd — keep rank 0 so size-only sort cannot promote them
      // over a sole live oOa when preferred pool is empty.
      if (p.startsWith('ZOV') || p.startsWith('ZOVx') || p.startsWith('ZOVC')) return 0;
      return 0;
    };
    // Prefer ds:3/ds:4 (identifier / accountchooser live packs) over ds:0-2
    const keyRank = (k) =>
      k === 'ds:3' ? 30 : k === 'ds:4' ? 28 : k === 'ds:2' ? 10 : 0;
    // path_c TL baseline was pOa (~36k). Live packs rotate:
    // oOa (chrome natural TL 2026-07-15) / AOa / pOa preferred;
    // EOa is often the *only* live identifier pack (probe_live_programs) —
    // keep it in preferred so we do not fall into unknown size-sort.
    const preferred = candidates.filter(
      (c) =>
        typeof c.program === 'string' &&
        (c.program.startsWith('pOa') ||
          c.program.startsWith('AOa') ||
          c.program.startsWith('oOa') ||
          c.program.startsWith('EOa') ||
          c.program.startsWith('kOR') ||
          c.program.startsWith('kOa'))
    );
    const known = candidates.filter((c) => prefixRank(c.program) > 0);
    const pool = preferred.length
      ? preferred
      : known.length
        ? known
        : candidates;
    pool.sort((a, b) => {
      const pr = prefixRank(b.program) - prefixRank(a.program);
      if (pr) return pr;
      const kr = keyRank(b.key) - keyRank(a.key);
      if (kr) return kr;
      // Prefer ~36k path_c size over huge outliers
      const sizeScore = (len) => Math.abs(len - 36000);
      const sr = sizeScore(a.programLen) - sizeScore(b.programLen);
      if (sr) return sr;
      return b.programLen - a.programLen;
    });
    const best = pool[0];
    return {
      view: best.view,
      interpreter: best.interpreter,
      program: best.program,
      globalName: best.globalName,
      hash: best.hash,
    };
  }

  // Fallback regex for interpreter only
  const m = html.match(
    /identity-signin-identifier",\["bfkj",\[null,null,null,null,null,"((?:\\.|[^"\\])*)"\]/
  );
  if (!m) throw new Error('extractBotguardPack: bfkj interpreter not found');
  const interpreter = JSON.parse('"' + m[1] + '"');
  const ds2 = html.match(/key: 'ds:2'[\s\S]{0,300}?data:(\[[\s\S]*?\]), sideChannel/);
  let program = '';
  if (ds2) {
    try {
      program = String(Function('return (' + ds2[1] + ')')()[0] || '');
    } catch {
      program = '';
    }
  }
  return {
    view: 'identity-signin-identifier',
    interpreter,
    program,
    globalName: 'botguard',
  };
}

/**
 * Extract WIZ tokens from identifier HTML / URL.
 */
export function extractWizContext(html, pageUrl) {
  const at = (html.match(/"SNlM0e":"([^"]+)"/) || [])[1];
  const fSid = (html.match(/"FdrFJe":"([^"]+)"/) || [])[1];
  const bl = (html.match(/"cfb2h":"([^"]+)"/) || [])[1];
  const dshHtml = (html.match(/"Qzxixc":"([^"]+)"/) || [])[1];
  let dsh = dshHtml;
  let rart;
  let cont;
  let client_id;
  let nonce;
  let state;
  let redirect_uri;
  try {
    const u = new URL(pageUrl);
    dsh = u.searchParams.get('dsh') || dsh;
    rart = u.searchParams.get('rart');
    cont = u.searchParams.get('continue');
    client_id = u.searchParams.get('client_id');
    nonce = u.searchParams.get('nonce');
    state = u.searchParams.get('state');
    redirect_uri = u.searchParams.get('redirect_uri');
  } catch {
    /* ignore */
  }
  return {
    at,
    fSid: fSid != null ? String(fSid) : undefined,
    bl,
    dsh,
    rart,
    continue: cont,
    client_id,
    nonce,
    state,
    redirect_uri,
    pageUrl,
  };
}

function callMint(bg, program, label) {
  return new Promise((resolve) => {
    const t = setTimeout(() => resolve({ label, err: 'timeout' }), 12000);
    try {
      if (!bg || typeof bg.a !== 'function') {
        clearTimeout(t);
        return resolve({ label, err: 'no botguard.a' });
      }
      const ret = bg.a(
        program,
        function (asyncSnap) {
          if (typeof asyncSnap === 'function') {
            try {
              asyncSnap(
                (tok) => {
                  clearTimeout(t);
                  resolve(tokenResult(label, 'async', tok));
                },
                [null, null, null, null]
              );
            } catch (e) {
              clearTimeout(t);
              resolve({ label, err: e.message, via: 'async-throw' });
            }
          }
        },
        true,
        null,
        () => {},
        [[], []]
      );
      if (Array.isArray(ret) && typeof ret[0] === 'function') {
        try {
          const s = ret[0]((tok) => {
            clearTimeout(t);
            resolve(tokenResult(label, 'sync-cb', tok));
          });
          if (typeof s === 'string') {
            clearTimeout(t);
            resolve(tokenResult(label, 'sync-ret', s));
          }
        } catch {
          /* wait async */
        }
      }
    } catch (e) {
      clearTimeout(t);
      resolve({ label, err: e.message });
    }
  });
}

function tokenResult(label, via, tok) {
  const full = String(tok ?? '');
  // Program-echo / FNL noise is not an attestation token.
  // Live chrome-devtools natural mint: ~2996–4348B bang tokens with AAAA.
  // Upper bound was 4000 and rejected valid long chrome-pair mints (4036/4348).
  const bang =
    full.startsWith('!') &&
    full.length >= 800 &&
    full.length <= 6000 &&
    !full.startsWith('!uOa') &&
    !full.startsWith('!EOa') &&
    !full.startsWith('!pOa') &&
    !/^!FNL/.test(full);
  return {
    label,
    via,
    full,
    len: full.length,
    bang,
    head: full.slice(0, 64),
    r52: bang ? decodeR52(full) : null,
  };
}

/**
 * Decode first 0x52 attestation field (path_c residual metric).
 * Chrome natural TL (2026-07-15): prev≈43, next≈36, bodyLen≈30 after 6801077e004b.
 * Structural codec: src/bgTokenCodec.js (pure-calc research).
 */
export function decodeR52(tok) {
  if (!tok?.startsWith('!')) return null;
  try {
    let b = tok.slice(1).replace(/-/g, '+').replace(/_/g, '/');
    while (b.length % 4) b += '=';
    const buf = Buffer.from(b, 'base64');
    // Chrome natural r52at ~95–110; thrash / overshoot can land later.
    // Widen scan so residual tokens with mid-swallowed field still report struct.
    for (let i = 80; i < Math.min(buf.length - 8, 220); i++) {
      if (buf[i] !== 0x52) continue;
      const next = buf.readUInt32BE(i + 1);
      if (next <= 0 || next > 4000) continue;
      const prev = buf.readUInt32BE(i - 4);
      if (prev <= 0 || prev > 800) continue;
      const payload = buf.subarray(i + 5, Math.min(i + 5 + next, buf.length));
      // Wire layout residual (2026-07-15): chrome TL fieldStart≈48–52
      // (prev field begins at mid end). jsdom thrash fieldStart≪48 means
      // prev length swallowed mid bytes → always uicd even if prev "looks" ok.
      const fieldStart = i - 4 - prev;
      // preRLen = r52at - 52 when r52at ≥ 52; overshoot = prev - preRLen
      // fieldStart = 48 - overshoot (mid swallow when overshoot > 0)
      const preRLen = i >= 52 ? i - 4 - 48 : null;
      const overshoot =
        preRLen != null && prev != null ? prev - preRLen : null;
      return {
        prev,
        next,
        bodyLen: Math.max(0, payload.length - 6),
        hasAAAA: tok.includes('AAAA'),
        marker: payload.subarray(0, 6).toString('hex'),
        // pure-calc residual metric: chrome natural afterR52 ≈ 1700+, compact ≈ 1100
        afterR52: Math.max(0, buf.length - (i + 5 + next)),
        bytes: buf.length,
        r52at: i,
        fieldStart,
        preRLen,
        overshoot,
        // chrome oauth oracle fieldStart=52; body_ops TL fieldStart=48
        chromeFieldLayout: fieldStart >= 46 && fieldStart <= 56,
      };
    }
  } catch {
    /* ignore */
  }
  return null;
}

/** chrome natural TL targets (lower score = better).
 *  2026-07-15 acc2 oracle: len≈2584 prev=27 body=38 next=44
 *  older natural_89: len≈1753 prev=43 body=30 next=36
 *  Prefer current natural band (~2500–2700) over compact 1600 thrash. */
const BG_LEN_TARGET = () => Number(process.env.BOTGUARD_LEN_TARGET || 2580);
const BG_BODY_TARGET = () => Number(process.env.BOTGUARD_R52_BODY_TARGET || 36);
const BG_NEXT_TARGET = () => Number(process.env.BOTGUARD_R52_NEXT_TARGET || 42);
const BG_PREV_TARGET = () => Number(process.env.BOTGUARD_R52_PREV_TARGET || 30);

/**
 * Score a bang token for chrome-like MI acceptance (lower is better).
 * @param {string} tok
 * @returns {number}
 */
export function scoreBgToken(tok) {
  const full = String(tok ?? '');
  const r = decodeR52(full);
  const len = full.length;
  // Prefer chrome-cold TL shape: AAAA + marker + prev 24–48 + body 24–40.
  // Length alone is weak: chrome cold TL can be ~1600–1800 chars (afterR52~1100);
  // natural submit can be ~2500 with afterR52~1750 — both can TL.
  // Heavily weight prev/body/fieldStart (digest content proxy) over afterR52 length.
  let dist = 0;
  if (len >= 1500 && len <= 2800) dist += Math.abs(len - 1700) / 20;
  else if (len < 1500) dist += 80;
  else dist += Math.abs(len - 2500) / 15;
  const aaaaBonus = full.includes('AAAA') ? -40 : 30;
  const shortPenalty = len < 1200 ? 200 : 0;
  let r52Score = 0;
  if (r) {
    if (r.marker === '6801077e004b' || r.marker === '6801077e004c') r52Score -= 20;
    else r52Score += 40;
    const bl = r.bodyLen ?? 0;
    // chrome natural TL body≈28–38; purecalc live TL (pad1) often body 14–20 with
    // layout+mid630 — do NOT hard-penalize that band (historically buried TL under
    // thrash body≥24 fullGate that still uicd).
    if (bl >= 24 && bl <= 40) r52Score -= 50 + Math.abs(bl - BG_BODY_TARGET());
    else if (bl >= 16 && bl < 24) r52Score -= 10; // purecalc joint TL band (pad1 i=49 body=16)
    else if (bl >= 12 && bl < 16) r52Score += 5; // purecalc TL also hit body=14 (pad1 i=31)
    else if (bl > 40 && bl <= 48) r52Score += Math.abs(bl - BG_BODY_TARGET()) * 2;
    else if (bl > 0 && bl < 12) r52Score += 120;
    else if (bl > 48 && bl <= 80) r52Score += 50;
    else if (bl > 80) r52Score += 160;
    r52Score += Math.abs((r.next ?? 0) - BG_NEXT_TARGET()) * 2;
    if (r.hasAAAA) r52Score -= 15;
    if (r.prev != null) {
      // chrome natural TL: prev=27–43; chrome oracle kOR prev=49 still bang-ok.
      // jsdom thrash often 60–80. Prefer tight band for chromeFieldLayout.
      if (r.prev >= 24 && r.prev <= 48) r52Score -= 80;
      else if (r.prev > 48 && r.prev <= 56) r52Score -= 15;
      else if (r.prev >= 16 && r.prev < 24) r52Score -= 10;
      else if (r.prev > 56 && r.prev <= 70) r52Score += 50;
      else r52Score += 120 + Math.abs(r.prev - BG_PREV_TARGET());
    }
    // fieldStart (wire): chrome TL/oauth ≈48–52. fieldStart≪48 ⇒ prev swallowed
    // mid prefix (same-prog residual). Stronger than raw prev alone.
    // Weight layout hard — multi-snap often has one near-layout candidate buried
    // under a thrash snap with "better" bodyLen score.
    // Live chrome mid8 = cd00063054b16310 (2026-07-16 same-prog oracle).
    // Hist chrome TL used cd00067082979e50. Both are content-honest mid chrome.
    // Other cd0006xx tails are wrong-family (rare).
    let midChrome = false;
    let midFamilyWrong = false;
    try {
      if (full.startsWith('!')) {
        let b = full.slice(1).replace(/-/g, '+').replace(/_/g, '/');
        while (b.length % 4) b += '=';
        const raw = Buffer.from(b, 'base64');
        if (raw.length >= 13) {
          const mid8 = raw.subarray(5, 13).toString('hex');
          if (
            mid8 === 'cd00063054b16310' ||
            mid8 === 'cd00067082979e50'
          )
            midChrome = true;
          else if (mid8.startsWith('cd0006')) midFamilyWrong = true;
        }
      }
    } catch {
      /* ignore */
    }
    // Live chrome natural TL (2026-07-16 intercept): fs=63 prev=28 body=28
    // mid630 marker 004c — chromeFieldLayout FALSE. Do NOT force layout as
    // primary rank; natural TL prefers tight prev + body~28 + mid chrome.
    // fullGate (fs46-49 body16-19) still uicd this window.
    if (r.fieldStart != null) {
      const naturalTl =
        midChrome &&
        r.prev != null &&
        r.prev >= 24 &&
        r.prev <= 40 &&
        (r.bodyLen ?? 0) >= 24 &&
        (r.bodyLen ?? 0) <= 40;
      if (naturalTl) r52Score -= 240; // live chrome natural TL shape
      else if (r.chromeFieldLayout && midChrome && (r.bodyLen ?? 0) >= 24)
        r52Score -= 180; // layout + mid + body≥24 (better than short fullGate)
      else if (r.chromeFieldLayout && midChrome)
        r52Score -= 100; // fullGate short body — framing only
      else if (r.chromeFieldLayout && midFamilyWrong)
        r52Score -= 40;
      else if (r.chromeFieldLayout) r52Score -= 60;
      else if (r.fieldStart >= 40 && r.fieldStart < 46 && midChrome)
        r52Score -= 120; // hist purecalc TL band
      else if (r.fieldStart >= 40 && r.fieldStart < 46) r52Score -= 50;
      else if (r.fieldStart >= 56 && r.fieldStart <= 70 && midChrome)
        r52Score -= 90; // live natural TL fieldStart band (~63)
      else if (r.fieldStart >= 30 && r.fieldStart < 40) r52Score += 10;
      else if (r.fieldStart < 30) r52Score += 90 + (48 - r.fieldStart);
      else if (r.fieldStart > 70) r52Score += 40;
    }
    if (r.overshoot != null) {
      // live natural TL overshoot ≈ -15 (prev short of preR); chrome cold ≤0
      if (r.overshoot <= -8) r52Score -= 50; // natural TL undershoot
      else if (r.overshoot <= 0) r52Score -= 40;
      else if (r.overshoot <= 4) r52Score -= 20;
      else if (r.overshoot <= 10) r52Score += 10;
      else r52Score += 20 + r.overshoot;
    }
    // mid prefix — explicit bonus/penalty (after layout so joint ranks)
    if (midChrome) r52Score -= 80;
    else if (midFamilyWrong) r52Score += 50; // family but non-chrome tail
    else r52Score += 80;
    // afterR52 length is weak signal — mild preference only
    if (r.afterR52 != null) {
      if (r.afterR52 >= 1000 && r.afterR52 <= 1900) r52Score -= 5;
      else if (r.afterR52 < 800) r52Score += 20;
    }
  } else {
    r52Score += 60;
  }
  return dist + shortPenalty + aaaaBonus + r52Score;
}

/**
 * Rank bang tokens for multi-candidate MI (best first).
 * @param {string[]} tokens
 * @param {number} [limit]
 * @returns {{ token: string, score: number, r52: object|null }[]}
 */
export function rankBgTokenCandidates(tokens, limit = 8) {
  const seen = new Set();
  const rows = [];
  for (const t of tokens || []) {
    if (typeof t !== 'string' || !t.startsWith('!') || seen.has(t)) continue;
    if (t.length < 800 || t.length > 6000) continue;
    const r52 = decodeR52(t);
    // Drop thrash snaps (body collapsed) — multi_mi 6×same prev body 6–10 all uicd.
    // pure-calc in-VM grow may briefly inflate body when next is misread; allow
    // up to 320 for chrome-band stream candidates (still require AAAA+marker).
    if (r52 && (r52.bodyLen < 12 || r52.bodyLen > 320)) continue;
    seen.add(t);
    rows.push({ token: t, score: scoreBgToken(t), r52 });
  }
  // If everything thrash-filtered, fall back to raw ranking so mint still returns
  if (!rows.length) {
    for (const t of tokens || []) {
      if (typeof t !== 'string' || !t.startsWith('!') || seen.has(t)) continue;
      if (t.length < 800 || t.length > 6000) continue;
      seen.add(t);
      rows.push({ token: t, score: scoreBgToken(t), r52: decodeR52(t) });
    }
  }
  rows.sort((a, b) => a.score - b.score);
  // prev/bodyLen describe framing, not token identity. Different ciphertexts
  // with the same framing can carry different host digests, so preserve them.
  return rows.slice(0, Math.max(1, limit));
}

/**
 * chrome r52_body_writers / chrome_tl_body_capture: cold mint emits
 * layout vector twice (+ optional browserinfo/f.mt), reads dpr×4 / ua×4.
 * Pure interpreter jsdom skips gstatic layout emitter → bloated 0x52 body.
 *
 * layout_size_ab: synthetic layout shrinks body 250→15–20 (over-compact, still
 * uicd). chrome TL bodyLen≈28–36. So emit layout carefully:
 *  - default: layout×2 only (chrome json layout hits) + host read pad
 *  - OPENCODE_MINT_STREAMZ=1 also emits browserinfo/f.mt (can over-compact)
 *  - OPENCODE_MINT_LAYOUT_EMIT=0 disables entirely
 *
 * @param {object} win
 * @param {{ streamz?: boolean, reads?: boolean, layoutN?: number }} [opts]
 */
/**
 * Pad host property reads toward chrome cold mint counts without injecting
 * JSON (which over-compacts the 0x52 body). Safe default ON.
 */
function padChromeHostReads(win) {
  // Default OFF (OPENCODE_MINT_HOST_PAD=0 via applyPureCalcEnvDefaults).
  // Screen/dpr/doc thrash here historically inflated prev past chrome 24–48.
  // Opt-in OPENCODE_MINT_HOST_PAD=1 for research only.
  if (!win || process.env.OPENCODE_MINT_HOST_PAD !== '1') return;
  try {
    void win.navigator?.webdriver;
    void win.navigator?.cookieEnabled;
    void win.isSecureContext;
    // Do NOT thrash screen/dpr/doc/userAgent/Date/rAF here.
  } catch {
    /* ignore */
  }
}

/**
 * Chrome-missing host collect fills that enter R52 body (reg 313 path).
 * body_host_reads same-prog deltas (chrome → jsdom):
 *   nav.userAgent 4→1, screen w/h 2→1, dpr 4→3, innerW/H 3→2.
 * Call ONCE just before first asyncSnap so digests land in the sealed body
 * without pre-mint thrash (HOST_PAD_EXTRA Date×7 historically bloated prev).
 * Opt-out: OPENCODE_MINT_COLLECT_PAD=0.
 */
function padChromeCollectMissing(win) {
  if (!win || process.env.OPENCODE_MINT_COLLECT_PAD === '0') return;
  if (win.__fpCollectPadDone) return;
  win.__fpCollectPadDone = true;
  try {
    // Minimal chrome-missing collect fills only (2026-07-16 layout restore):
    // UA×3 toward chrome ×4 + cookieEnabled×1 (body_host_reads chrome×1 pure×0).
    // Extra screen/dpr/dims/outer historically co-moved with prev thrash
    // (fieldStart≪46) when BG program rotated — keep off default.
    // Full chrome-count pad: OPENCODE_MINT_COLLECT_PAD_FULL=1.
    void win.navigator?.userAgent;
    void win.navigator?.userAgent;
    void win.navigator?.userAgent;
    void win.navigator?.cookieEnabled;
    const padFull =
      process.env.OPENCODE_MINT_COLLECT_PAD_FULL === '1' ||
      process.env.OPENCODE_MINT_COLLECT_PAD_FULL === 'true';
    if (padFull) {
      void win.screen?.width;
      void win.screen?.height;
      void win.devicePixelRatio;
      void win.innerWidth;
      void win.innerHeight;
      void win.outerWidth;
      void win.outerHeight;
    }
    // Research thrash (kills layout): OPENCODE_MINT_COLLECT_PAD_EXTRA=1
    const padExtra =
      process.env.OPENCODE_MINT_COLLECT_PAD_EXTRA === '1' ||
      process.env.OPENCODE_MINT_COLLECT_PAD_EXTRA === 'true';
    if (padExtra) {
      void win.devicePixelRatio;
      void win.innerWidth;
      void win.innerHeight;
      try {
        void win.Math?.random?.();
        void win.Math?.random?.();
      } catch {
        /* ignore */
      }
      void win.navigator?.languages;
      void win.navigator?.language;
      void win.navigator?.deviceMemory;
      void win.navigator?.hardwareConcurrency;
    }
  } catch {
    /* ignore */
  }
}

/**
 * Force chrome-like host surfaces BG probes during cold mint
 * (body_host_reads tags: canvas/webgl/span/a/audio/video).
 * Run once before snaps so asyncSnap ciphertext can include them.
 * Does NOT inject JSON layout (over-compacts r52 body).
 */
function primeChromeCollectSurfaces(win) {
  // chrome_body_ops TL:true: BG itself creates canvas/webgl/span/a/audio/video
  // once during host collect @~3058. Pre-priming invents extra create.* hits
  // (chrome_host_during_mint: canvas×4 under multi-snap) and thrash body.
  // Default OFF. Opt-in OPENCODE_MINT_SURFACE_PRIME=1.
  if (!win?.document || process.env.OPENCODE_MINT_SURFACE_PRIME !== '1') return;
  if (win.document.__fpSurfacePrimed) return;
  win.document.__fpSurfacePrimed = true;
  try {
    const doc = win.document;
    // canvas 2d + webgl (env.js fixtures supply chrome-like pixels)
    try {
      const c = doc.createElement('canvas');
      c.width = 220;
      c.height = 30;
      const ctx2d = c.getContext?.('2d');
      if (ctx2d) {
        try {
          ctx2d.fillStyle = '#f60';
          ctx2d.fillRect(0, 0, 10, 10);
          void ctx2d.getImageData?.(0, 0, 10, 10);
        } catch {
          /* ignore */
        }
      }
      void c.getContext?.('webgl');
      void c.getContext?.('experimental-webgl');
    } catch {
      /* ignore */
    }
    // font / DOM probes
    try {
      const span = doc.createElement('span');
      span.textContent = 'mmmmmmmmmmlli';
      span.style.cssText =
        'position:absolute;left:-9999px;font:11px monospace';
      (doc.body || doc.documentElement).appendChild(span);
      void span.offsetWidth;
      void span.offsetHeight;
      try {
        span.remove?.();
      } catch {
        /* ignore */
      }
    } catch {
      /* ignore */
    }
    try {
      const a = doc.createElement('a');
      a.href = 'https://accounts.google.com/';
      void a.hostname;
      void a.protocol;
    } catch {
      /* ignore */
    }
    try {
      const audio = doc.createElement('audio');
      void audio.canPlayType?.('audio/mpeg');
      void audio.canPlayType?.('audio/ogg; codecs="vorbis"');
    } catch {
      /* ignore */
    }
    try {
      const video = doc.createElement('video');
      void video.canPlayType?.('video/mp4; codecs="avc1.42E01E"');
    } catch {
      /* ignore */
    }
    try {
      void win.visualViewport?.scale;
    } catch {
      /* ignore */
    }
  } catch {
    /* ignore */
  }
}

function emitChromeLayoutSurfaces(win, opts = {}) {
  // OPENCODE_MINT_LAYOUT_EMIT=0 disables. Default path schedules this late
  // (~2.2s, chrome_layout_stack). Immediate/early inject over-compacts body.
  if (!win || process.env.OPENCODE_MINT_LAYOUT_EMIT === '0') return;
  try {
    const dpr = Number(win.devicePixelRatio) || WINDOW_METRICS.devicePixelRatio;
    const sw = Number(win.screen?.width) || SCREEN_PROPS.width;
    const sh = Number(win.screen?.height) || SCREEN_PROPS.height;
    const iw = Number(win.innerWidth) || WINDOW_METRICS.innerWidth;
    const ih = Number(win.innerHeight) || WINDOW_METRICS.innerHeight;
    // chrome cold: [9,1,1.5,[null,2160,3840],[null,904,1525],[1,1,null,1],[0,0,0]]
    const layout = [
      9,
      1,
      dpr,
      [null, sh * dpr, sw * dpr],
      [null, ih, iw],
      [1, 1, null, 1],
      [0, 0, 0],
    ];
    const doReads = opts.reads !== false;
    if (doReads) {
      try {
        void win.devicePixelRatio;
        void win.devicePixelRatio;
        void win.innerWidth;
        void win.innerHeight;
        void win.outerWidth;
        void win.outerHeight;
        void win.navigator?.userAgent;
        void win.navigator?.plugins;
        void win.navigator?.webdriver;
      } catch {
        /* ignore */
      }
    }
    try {
      const js = win.JSON?.stringify?.bind(win.JSON);
      if (typeof js !== 'function') return;
      const n = Number(opts.layoutN ?? 2);
      for (let i = 0; i < n; i++) js(layout);
      const streamz =
        opts.streamz === true || process.env.OPENCODE_MINT_STREAMZ === '1';
      if (streamz) {
        js([
          0,
          'xK4gQc',
          2,
          'POST',
          0,
          'V1GM4b',
          2,
          '/v3/signin/_/AccountsSignInUi/browserinfo',
          0,
          'OWXEXe',
        ]);
        js([0, 'IE0Oi', 2, '4', 0, 'cESSm', 2, 'f.mt', 0, 'OWXEXe']);
      }
    } catch {
      /* ignore */
    }
    if (process.env.OPENCODE_MINT_HOST_PAD_EXTRA === '1') {
      // r52_body_writers: natural Chrome reads these surfaces more often
      // during the first snapshot than the interpreter-only path.
      void win.navigator?.userAgent;
      void win.navigator?.userAgent;
      void win.navigator?.userAgent;
      void win.devicePixelRatio;
      void win.screen?.width;
      void win.screen?.height;
      void win.navigator?.cookieEnabled;
      void win.performance?.now?.();
      void win.performance?.now?.();
      if (typeof win.Date?.now === 'function') {
        for (let i = 0; i < 7; i++) win.Date.now();
      }
      try {
        win.setTimeout?.(() => {}, 30000);
      } catch {
        /* ignore */
      }
    }
  } catch {
    /* ignore */
  }
}

/**
 * Mint BotGuard attestation token inside fingerprint env.
 *
 * Critical (verified against live Chrome):
 * - Use FULL program from ds:4 (with `uOa`/`EOa` prefix).
 * - Prefer **async** snapshot; sync-ret often returns `FNL~` noise — ignore non-bang.
 * - **Must set #identifierId value to the account email before snap** — tokens
 *   minted with empty/partial email get gf.uicd on MI613e (session-order A/B).
 * - Match natural a() signature: (prog, cb, true, undefined, h, [[],[]], "", false, fns)
 *
 * @param {{ interpreter: string, program: string, globalName?: string, pageUrl?: string, email?: string }} pack
 * @returns {Promise<{ token: string|null, tokenCandidates: string[], attempts: object[], bang: boolean }>}
 */
/**
 * Pull external AccountsSignInUi script URL from identifier HTML (same one Chrome loads).
 */
export function extractAccountsSignInUiScriptUrl(html) {
  if (!html) return null;
  const m = html.match(
    /<script[^>]+src=["'](https:\/\/www\.gstatic\.com\/_\/mss\/boq-identity\/[^"']+)["']/i
  );
  return m ? m[1] : null;
}

async function fetchText(url, { cookie, referer } = {}) {
  const headers = {
    'User-Agent': CHROME_UA,
    Accept: '*/*',
    'Accept-Language': 'zh-CN,zh;q=0.9',
    Referer: referer || 'https://accounts.google.com/',
  };
  if (cookie) headers.Cookie = cookie;
  const init = { headers, dispatcher: getGlobalDispatcher() };
  const res = await ufetch(url, init);
  if (!res.ok) throw new Error('fetch ' + url.slice(0, 80) + ' HTTP ' + res.status);
  return res.text();
}

/**
 * AccountsSignInUi gstatic throws Error("ib") unless yga/xga see a valid
 * base-js URL: xga requires (/_/js/)|(/_/ss/) AND /k= in the URL string.
 * yga reads _.ia._F_jsUrl or #base-js script/link src|href.
 * scripts/_gstatic_xga_fix.mjs: with markers, gstatic evalOk=true (8/8).
 */
function installGstaticBaseJsMarkers(win, gstaticUrl) {
  if (!win || !gstaticUrl) return;
  try {
    win._F_jsUrl = gstaticUrl;
  } catch {
    /* ignore */
  }
  try {
    if (!win._) win._ = {};
    if (!win._.ia) win._.ia = {};
    win._.ia._F_jsUrl = gstaticUrl;
  } catch {
    /* ignore */
  }
  try {
    let el = win.document.getElementById('base-js');
    if (!el) {
      el = win.document.createElement('script');
      el.id = 'base-js';
      // Do NOT set el.src — that triggers ResourceLoader load → onJsLoad →
      // performance.now (perf_now_stack / path_c_host_hits chrome×0 jsdom×1).
      // yga reads #base-js src OR _.ia._F_jsUrl; markers above cover URL check.
      try {
        el.setAttribute('data-src', gstaticUrl);
      } catch {
        /* ignore */
      }
      try {
        (win.document.head || win.document.body).appendChild(el);
      } catch {
        /* ignore */
      }
    } else {
      try {
        // Clear any loadable src left on the shell element
        try {
          el.removeAttribute('src');
        } catch {
          /* ignore */
        }
        el.setAttribute('data-src', gstaticUrl);
      } catch {
        /* ignore */
      }
    }
  } catch {
    /* ignore */
  }
}

export async function mintBotguardToken(pack) {
  if (!pack?.interpreter) throw new Error('mintBotguardToken: interpreter required');
  const program = pack.program || '';
  const globalName = pack.globalName || 'botguard';
  const pageUrl = pack.pageUrl || 'https://accounts.google.com/v3/signin/identifier';
  const email = pack.email || '';

  // Mint DOM: default FAST shell (~1–5KB). LIVE 2026-07-17: FULL_HTML=0 mean
  // mint ~220ms + n20 TL=20/20; FULL_HTML=1 mean ~650ms (jsdom parse thrash).
  // Full 1.2MB identifier HTML is research opt-in only:
  //   OPENCODE_MINT_FULL_HTML=1
  // Program/interpreter already extracted from HTML before this runs.
  let htmlOpt;
  let gstaticUrl = null;
  const fullHtml =
    process.env.OPENCODE_MINT_FULL_HTML === '1' ||
    process.env.OPENCODE_MINT_FULL_HTML === 'true';
  if (pack.html && typeof pack.html === 'string' && pack.html.length > 500) {
    gstaticUrl = extractAccountsSignInUiScriptUrl(pack.html);
  }
  if (fullHtml && pack.html && typeof pack.html === 'string' && pack.html.length > 500) {
    // Strip external script tags so jsdom doesn't hang on resource loads;
    // KEEP #base-js shell for yga/xga markers (no loadable src).
    htmlOpt = pack.html.replace(
      /<script\b([^>]*)\bsrc\s*=\s*(["'])([^"']*)\2([^>]*)>\s*<\/script>/gi,
      (full, pre, q, src, post) => {
        const attrs = String(pre) + String(post);
        if (/\bid\s*=\s*["']base-js["']/i.test(attrs) || /\bid\s*=\s*["']base-js["']/i.test(full)) {
          return (
            '<script' +
            pre +
            ' id="base-js" data-src=' +
            q +
            (gstaticUrl || src) +
            q +
            post +
            '></script>'
          );
        }
        return '';
      }
    );
  } else {
    // Minimal accounts-like shell: identifier input + base-js marker only.
    const gEsc = (gstaticUrl || '').replace(/&/g, '&amp;').replace(/"/g, '&quot;');
    htmlOpt =
      '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">' +
      '<title>Sign in - Google Accounts</title>' +
      (gEsc
        ? '<script id="base-js" data-src="' + gEsc + '"></script>'
        : '') +
      '</head><body>' +
      '<form id="gaia_loginform">' +
      '<input type="text" id="identifierId" name="identifier" ' +
      'autocomplete="username webauthn" class="whsOnd zHQkBf" jsname="YPqjbf" ' +
      'aria-label="邮箱或电话号码" value="" data-initial-value="">' +
      '</form></body></html>';
  }

  const { window } = await createFingerprintEnv({
    url: pageUrl,
    userAgent: CHROME_UA,
    html: htmlOpt,
  });
  try {
    if (pack.windowRef && typeof pack.windowRef === 'object') {
      pack.windowRef.current = window;
      pack.windowRef.pageUrl = pageUrl;
    }
  } catch {
    /* ignore */
  }

  // Research: env-vector probe (docs/BOTGUARD_SEAL_REVERSE.md W1).
  // OPENCODE_ENV_VECTOR=1 — install after fingerprint, before mid-block + interpreter.
  // Probe first so mid-block is OUTER wrap: armKill can re-stub contentWindow
  // after the probe's per-iframe contentWindow wrap (inner wrap was overwriting kill).
  let envVector = null;
  try {
    if (
      process.env.OPENCODE_ENV_VECTOR === '1' ||
      process.env.OPENCODE_ENV_VECTOR === 'true' ||
      pack.envVector === true
    ) {
      const { installEnvVectorProbe } = await import('./envVectorProbe.js');
      envVector = installEnvVectorProbe(window, { force: true });
      // Re-install TAGNAME CAP OUTER so hard-empty wins over probe wraps
      // (env_vector residual: tagName×8 while CAP=0 claimed).
      try {
        window.document.__fpTagNameCap = false;
        const { installGetElementsByTagNameCap: reCap } = await import(
          './env.js'
        ).catch(() => ({}));
        // env.js may not export installGetElementsByTagNameCap — re-apply via
        // createFingerprintEnv is already done; force via document method wrap.
        if (process.env.OPENCODE_TAGNAME_CAP === '0' || process.env.OPENCODE_TAGNAME_CAP == null) {
          const doc = window.document;
          const empty = (() => {
            try {
              return Document.prototype.getElementsByTagName.call(
                doc,
                '__fp_empty_tag_cap__'
              );
            } catch {
              return [];
            }
          })();
          const hardEmpty = function getElementsByTagName() {
            return empty;
          };
          hardEmpty.__fpTagNameCapFn = true;
          try {
            Document.prototype.getElementsByTagName = hardEmpty;
          } catch {
            /* ignore */
          }
          try {
            doc.getElementsByTagName = hardEmpty.bind(doc);
          } catch {
            /* ignore */
          }
        }
      } catch {
        /* ignore */
      }
    }
  } catch {
    envVector = null;
  }

  // Always re-assert TAGNAME CAP=0 hard-empty OUTER (even without ENV_VECTOR).
  // Probe / mid-block / invm wraps can bury the original CAP install.
  try {
    if (
      process.env.OPENCODE_TAGNAME_CAP == null ||
      process.env.OPENCODE_TAGNAME_CAP === '0'
    ) {
      const doc = window.document;
      // Static empty HTMLCollection-like: never call through live prototype
      // (would recurse after we replace getElementsByTagName).
      const empty = {
        length: 0,
        item: () => null,
        namedItem: () => null,
        *[Symbol.iterator]() {},
      };
      const hardEmpty = function getElementsByTagName() {
        return empty;
      };
      hardEmpty.__fpTagNameCapFn = true;
      try {
        Document.prototype.getElementsByTagName = hardEmpty;
      } catch {
        /* ignore */
      }
      try {
        doc.getElementsByTagName = hardEmpty.bind(doc);
      } catch {
        /* ignore */
      }
    }
  } catch {
    /* ignore */
  }

  // settimeout0 residual: BG load path rebinds T → setTimeout(fn,0) even when
  // outer idle is rIC (st0×3 fixed vs chrome×0). OUTER remaps after probe/TAGNAME:
  //   OPENCODE_ST0_RIC=1  → delay0 → rIC({timeout:4})  [hurts fullGate A/B]
  //   OPENCODE_ST0_MS=1   → delay0 → setTimeout(fn,1)  [product default via applyPureCalcEnvDefaults]
  // ST0_RIC default OFF; ST0_MS default ON (product). Must run when ENV_VECTOR=0.
  try {
    const st0RicOn =
      process.env.OPENCODE_ST0_RIC === '1' ||
      process.env.OPENCODE_ST0_RIC === 'true';
    const st0Ms =
      process.env.OPENCODE_ST0_MS != null &&
      process.env.OPENCODE_ST0_MS !== '' &&
      process.env.OPENCODE_ST0_MS !== '0' &&
      process.env.OPENCODE_ST0_MS !== 'false'
        ? Math.max(1, Number(process.env.OPENCODE_ST0_MS) || 1)
        : 0;
    if ((st0RicOn || st0Ms > 0) && typeof window.setTimeout === 'function') {
      const oST = window.setTimeout.bind(window);
      window.setTimeout = function (cb, ms, ...rest) {
        const zero =
          ms == null ||
          ms === 0 ||
          ms === '0' ||
          (typeof ms === 'number' && !Number.isFinite(ms));
        if (zero && typeof cb === 'function') {
          if (st0RicOn && typeof window.requestIdleCallback === 'function') {
            try {
              return window.requestIdleCallback(
                () => {
                  try {
                    cb();
                  } catch {
                    /* ignore */
                  }
                },
                { timeout: 4 }
              );
            } catch {
              /* fall through */
            }
          }
          if (st0Ms > 0) return oST(cb, st0Ms, ...rest);
        }
        return oST(cb, ms, ...rest);
      };
    }
  } catch {
    /* ignore */
  }

  // pure-calc in-VM afterR52 stream growth (chrome band ≥1600).
  // Installed before interpreter/iframe so bscframe seal arrays are hooked.
  let pureCalcGrow = null;
  if (pack.pureCalcInVmGrow) {
    try {
      const { installInVmAfterR52Grow } = await import('./bgPureCalcMint.js');
      pureCalcGrow = installInVmAfterR52Grow(window, {
        targetAfter:
          pack.pureCalcTargetAfter ||
          Number(process.env.OPENCODE_PURECALC_TARGET_AFTER || 1750),
      });
    } catch {
      pureCalcGrow = null;
    }
  }

  // path_c / block_mid_iframe residual (fix2b): OUTER createElement wrap after
  // env probe so mid armKill contentWindow stub wins. Default ON.
  // OPENCODE_BLOCK_MID_IFRAME=0 disables.
  try {
    if (process.env.OPENCODE_BLOCK_MID_IFRAME !== '0') {
      installBlockMidIframe(window);
    }
  } catch {
    /* ignore */
  }

  // body residual: dense multi-snap thrash create.canvas/span ×13 vs chrome ×1
  // (body_arm_dense env). Cap host surfaces after first real create so later
  // snaps reuse the same element — digests stay chrome-cold shaped.
  // Opt-out: OPENCODE_SURFACE_CREATE_CAP=0. Cap N via same env (default 1).
  try {
    installSurfaceCreateCap(window);
  } catch {
    /* ignore */
  }

  // prev overshoot residual (2026-07-16): multi-snap re-read dims/nav/fts into
  // prev length (live prev~54 vs hist TL 43 → fs 37). Soft-cap opt-in only —
  // default OFF (hist dual did not need it; live window still thrash with it).
  // Opt-in: OPENCODE_HOST_READ_CAP=1.
  try {
    if (
      process.env.OPENCODE_HOST_READ_CAP === '1' ||
      process.env.OPENCODE_HOST_READ_CAP === 'true'
    ) {
      installHostReadSoftCap(window);
    }
  } catch {
    /* ignore */
  }

  // cookieEnabled: only via padChromeHostReads (HOST_PAD) or COLLECT_PAD_FULL.
  // Unconditional post-probe touch was co-moving with prev overshoot this window
  // (live prev~54 vs hist TL 43). Leave cookie to BG host-collect path only.

  // Natural Chrome exposes only OTZ to page JavaScript; __Host-GAPS/NID are
  // HttpOnly and appear in request headers but not document.cookie. Do not
  // leak the HTTP cookie jar into the BotGuard fingerprint realm.
  const otzMatch =
    typeof pack.cookie === 'string' && pack.cookie.length
      ? pack.cookie.match(/(?:^|;\s*)OTZ=([^;]*)/)
      : null;
  const mintCookie = 'OTZ=' + (otzMatch?.[1] || chromeOtzValue());
  if (mintCookie) {
    try {
      for (const part of mintCookie.split(';')) {
        const t = part.trim();
        if (!t) continue;
        try {
          window.document.cookie = t + '; path=/';
        } catch {
          /* ignore */
        }
      }
    } catch {
      /* ignore */
    }
  }

  const body = window.document.body;

  // Identifier form — live DOM after real Chrome typing (dom_after_type.json):
  //   type="text", autocomplete="username webauthn", data-initial-value=<email>,
  //   class="whsOnd zHQkBf", jsname="YPqjbf", selection at end, focused.
  // set-value alone leaves data-initial-value="" → MI gf.uicd.
  let identifierInput = window.document.querySelector('#identifierId');
  if (!identifierInput) {
    identifierInput = window.document.createElement('input');
    identifierInput.id = 'identifierId';
    identifierInput.type = 'text';
    identifierInput.name = 'identifier';
    identifierInput.autocomplete = 'username webauthn';
    identifierInput.className = 'whsOnd zHQkBf';
    identifierInput.setAttribute('jsname', 'YPqjbf');
    identifierInput.setAttribute('aria-label', '邮箱或电话号码');
    body.appendChild(identifierInput);
  }

  // Full gstatic AccountsSignInUi is opt-in (OPENCODE_MINT_GSTATIC=1).
  // Default is interpreter-only: gstatic often schedules async Error("je") that
  // escapes jsdom and crashes the Node process even after xga/base-js markers
  // (passive_body_probe / shipped_mint_accept). Markers still applied so opt-in
  // loads past Error("ib") (yga/xga URL check — scripts/_gstatic_xga_fix.mjs).
  let loadVia = 'none';
  const tryGstatic =
    !!gstaticUrl && process.env.OPENCODE_MINT_GSTATIC === '1';
  if (gstaticUrl) {
    try {
      installGstaticBaseJsMarkers(window, gstaticUrl);
    } catch {
      /* ignore */
    }
  }
  if (tryGstatic) {
    const onUnhandled = (reason) => {
      const msg = String(reason?.message || reason || '');
      if (/^(ib|je|gb|hb)/.test(msg) || /gstatic|boq-identity/i.test(msg)) {
        /* swallow gstatic async noise */
      }
    };
    try {
      process.on('uncaughtException', onUnhandled);
      process.on('unhandledRejection', onUnhandled);
    } catch {
      /* ignore */
    }
    try {
      const bundle = await fetchText(gstaticUrl, {
        cookie: pack.cookie,
        referer: pageUrl,
      });
      if (bundle && bundle.length > 1000) {
        const preamble =
          'try{this._F_jsUrl=' +
          JSON.stringify(gstaticUrl) +
          ';if(!this._)this._={};if(!this._.ia)this._.ia={};this._.ia._F_jsUrl=' +
          JSON.stringify(gstaticUrl) +
          ';}catch(e){}\n';
        try {
          try {
            window.addEventListener?.('error', function (ev) {
              try {
                ev.preventDefault?.();
                ev.stopPropagation?.();
              } catch {
                /* ignore */
              }
              return true;
            });
          } catch {
            /* ignore */
          }
          window.eval(preamble + bundle);
          loadVia = 'gstatic';
        } catch {
          loadVia = 'gstatic_fail';
        }
      }
    } catch {
      loadVia = 'gstatic_fetch_fail';
    } finally {
      try {
        process.off('uncaughtException', onUnhandled);
        process.off('unhandledRejection', onUnhandled);
      } catch {
        /* ignore */
      }
    }
  }

  if (!window[globalName]?.a && !window.botguard?.a) {
    try {
      window.eval(pack.interpreter);
      loadVia =
        loadVia === 'gstatic'
          ? 'gstatic+interpreter'
          : loadVia.startsWith('gstatic')
            ? loadVia + '+interpreter'
            : 'interpreter';
    } catch (e) {
      return {
        token: null,
        tokenCandidates: [],
        bang: false,
        attempts: [{ err: 'interpreter eval: ' + e.message, loadVia }],
      };
    }
  }

  const bg = window[globalName] || window.botguard;
  if (!bg || typeof bg.a !== 'function') {
    return {
      token: null,
      tokenCandidates: [],
      bang: false,
      attempts: [{ err: 'botguard.a missing after eval', loadVia }],
    };
  }

  /**
   * Set identifier email for BotGuard. Critical: data-initial-value must equal
   * final email (empty data-initial-value → MI gf.uicd).
   * Default is set-value (lucky once-TL path). Char-by-char typing is opt-in
   * via OPENCODE_MINT_TYPE_EMAIL=1 (slower; not required for bang/AAAA).
   */
  async function typeEmailIntoIdentifier(addr) {
    if (!addr || !identifierInput) return;
    const typeChars = process.env.OPENCODE_MINT_TYPE_EMAIL === '1';
    try {
      identifierInput.focus?.();
      identifierInput.dispatchEvent(new window.Event('focus', { bubbles: true }));
    } catch {
      /* ignore */
    }
    // bg.f is optional — lucky once-TL keys were [m,bg,a,AOa_] without f
    try {
      if (typeof bg.f === 'function' && process.env.OPENCODE_MINT_CALL_F !== '0')
        bg.f(() => {});
    } catch {
      /* ignore */
    }
    if (!typeChars) {
      identifierInput.value = addr;
      identifierInput.setAttribute('data-initial-value', addr);
      try {
        identifierInput.setSelectionRange?.(addr.length, addr.length);
        identifierInput.dispatchEvent(new window.Event('input', { bubbles: true }));
        identifierInput.dispatchEvent(new window.Event('change', { bubbles: true }));
      } catch {
        /* ignore */
      }
      return;
    }
    try {
      identifierInput.value = '';
      identifierInput.setAttribute('data-initial-value', '');
    } catch {
      /* ignore */
    }
    for (let i = 0; i < addr.length; i++) {
      const ch = addr[i];
      const partial = addr.slice(0, i + 1);
      identifierInput.value = partial;
      identifierInput.setAttribute('data-initial-value', partial);
      try {
        const opts = {
          key: ch,
          code: /[a-zA-Z]/.test(ch)
            ? 'Key' + ch.toUpperCase()
            : /[0-9]/.test(ch)
              ? 'Digit' + ch
              : ch,
          keyCode: ch.charCodeAt(0),
          which: ch.charCodeAt(0),
          charCode: ch.charCodeAt(0),
          bubbles: true,
          cancelable: true,
        };
        identifierInput.dispatchEvent(new window.KeyboardEvent('keydown', opts));
        identifierInput.dispatchEvent(new window.KeyboardEvent('keypress', opts));
        identifierInput.dispatchEvent(
          new (window.InputEvent || window.Event)('input', {
            bubbles: true,
            data: ch,
            inputType: 'insertText',
          })
        );
        identifierInput.dispatchEvent(new window.KeyboardEvent('keyup', opts));
      } catch {
        try {
          identifierInput.dispatchEvent(new window.Event('input', { bubbles: true }));
        } catch {
          /* ignore */
        }
      }
      try {
        identifierInput.setSelectionRange?.(partial.length, partial.length);
      } catch {
        /* ignore */
      }
      await new Promise((r) => setTimeout(r, 12 + ((i * 3) % 8)));
      try {
        body.dispatchEvent(
          new window.MouseEvent('mousemove', {
            clientX: 80 + i * 3,
            clientY: 120 + (i % 7),
            bubbles: true,
          })
        );
      } catch {
        /* ignore */
      }
    }
    identifierInput.value = addr;
    identifierInput.setAttribute('data-initial-value', addr);
    try {
      identifierInput.setSelectionRange?.(addr.length, addr.length);
      identifierInput.dispatchEvent(new window.Event('change', { bubbles: true }));
    } catch {
      /* ignore */
    }
  }

  // 2) Email AFTER BotGuard is loaded (order matches real page)
  if (email) {
    await typeEmailIntoIdentifier(email);
  }

  // Host read pad + surface prime (no JSON inject by default).
  // body_host_reads: chrome creates canvas/webgl/span/a/audio/video during mint.
  try {
    padChromeHostReads(window);
  } catch {
    /* ignore */
  }
  try {
    primeChromeCollectSurfaces(window);
  } catch {
    /* ignore */
  }
  // chrome_body_ops TL:true: real Fe layout @t≈2513 then snap host collect
  // @3045. Synthetic layout+streamz often over-compacts body — default OFF.
  // Opt-in: OPENCODE_MINT_LAYOUT_EMIT=late|immediate|1
  try {
    const mode = process.env.OPENCODE_MINT_LAYOUT_EMIT || '0';
    if (mode === 'immediate' || mode === '1') {
      emitChromeLayoutSurfaces(window, {
        layoutN: 2,
        reads: true,
        streamz: true,
      });
    } else if (mode === 'late') {
      const lateMs = Number(process.env.OPENCODE_MINT_LAYOUT_MS || 2510);
      setTimeout(() => {
        try {
          emitChromeLayoutSurfaces(window, {
            layoutN: 2,
            reads: true,
            streamz: process.env.OPENCODE_MINT_STREAMZ !== '0',
          });
        } catch {
          /* ignore */
        }
      }, lateMs);
    }
  } catch {
    /* ignore */
  }

  // chrome_body_ops / body_host_reads timer shape during mint:
  //   chrome stVals ≈ [16000, 5500, 30000, 30000]
  //   jsdom thrash often ends with setTimeout.0 (missing rIC) and only one 30000
  // Book chrome-like idle timers (no-op). env_vector_spec W1 #3.
  // Default ON for purecalc (protocolLoginZero sets TIMER_PAD=1); set
  // OPENCODE_MINT_TIMER_PAD=0 to disable. Not length pad — schedule shape only.
  try {
    if (process.env.OPENCODE_MINT_TIMER_PAD !== '0') {
      const st = window.setTimeout?.bind(window);
      if (typeof st === 'function') {
        // Exact chrome cold band (body_host_reads / env_vector_spec stVals).
        st(() => {}, 16000);
        st(() => {}, 5500);
        st(() => {}, 30000);
        st(() => {}, 30000);
      }
    }
  } catch {
    /* ignore */
  }

  // Natural Chrome reaches `complete` before the first BotGuard snapshot.
  // Keep this opt-in because setting it during environment bootstrap changes
  // the interpreter's DOMContentLoaded branch and historically produced FNL~.
  if (process.env.OPENCODE_MINT_READY_COMPLETE === '1') {
    try {
      Object.defineProperty(window.document, 'readyState', {
        configurable: true,
        get: () => 'complete',
      });
    } catch {
      /* ignore */
    }
  }

  const attempts = [];
  const tokenCandidates = [];
  const seenTokenCandidates = new Set();
  const rememberToken = (res) => {
    if (!res?.bang || typeof res.full !== 'string' || seenTokenCandidates.has(res.full)) {
      return;
    }
    seenTokenCandidates.add(res.full);
    tokenCandidates.push(res.full);
  };

  /**
   * BotGuard collects signals over time. Warm-up then snap.
   * Prefer async bang token; also poll ret[0] as backup (jsdom sometimes
   * delays asyncSnap registration).
   * Live chrome-devtools natural mint on this host: ~2996B bang tokens
   * (path_c re-mint often ~1600-1700). Prefer longer tokens closer to 3000.
   * Compact chrome TL: r52 next≈34–47 bodyLen≈28–36 after 6801077e004b.
   */
  // Default: fast path (~0.6–1s after push.15). Late/long collect is opt-in:
  //   BOTGUARD_COLLECT_MS=3800 or OPENCODE_MINT_DEEP=1
  const deep =
    process.env.OPENCODE_MINT_DEEP === '1' ||
    process.env.OPENCODE_MINT_DEEP === 'true';
  const COLLECT_MS = Number(
    process.env.BOTGUARD_COLLECT_MS || (deep ? 3800 : 600)
  );

  function attemptA(prog, label) {
    return new Promise((resolve) => {
      let settled = false;
      const finish = (result) => {
        if (settled) return;
        if (result.bang) {
          settled = true;
          clearTimeout(t);
          resolve(result);
        } else if (result.err === 'timeout' || result.force) {
          settled = true;
          clearTimeout(t);
          resolve(result);
        } else {
          attempts.push(result);
        }
      };
      // Hard wall: deep hunt multi-second; else COLLECT + last-snap slack.
      // Multi-snap offsets up to 1200 need headroom past COLLECT alone.
      // OPENCODE_MINT_HARD_MS overrides the ceiling.
      const hardEnv = Number(process.env.OPENCODE_MINT_HARD_MS || 0);
      const snapOffMax = (() => {
        const raw = process.env.OPENCODE_MINT_SNAP_OFFSETS;
        if (!raw) return Number(process.env.OPENCODE_MINT_SNAP_AFTER_15_MS || 100) + 120;
        return raw
          .split(',')
          .map((x) => Number(x.trim()))
          .filter((n) => Number.isFinite(n))
          .reduce((a, b) => Math.max(a, b), 0);
      })();
      // Product single-snap: hard wall snap+slack, not COLLECT+400 (was ~950ms floor).
      const firstOnlyHard =
        process.env.OPENCODE_MINT_FIRST_SNAP_ONLY === '1' ||
        process.env.OPENCODE_MINT_FIRST_SNAP_ONLY === 'true';
      const hardWall = deep
        ? Math.max(18000, COLLECT_MS + 12000)
        : hardEnv > 0
          ? hardEnv
          : firstOnlyHard
            ? Math.max(snapOffMax + 500, COLLECT_MS + 200, 700)
            : Math.max(COLLECT_MS + 400, snapOffMax + 400, 600);
      const t = setTimeout(() => {
        finish({ label, err: 'timeout', force: true });
      }, hardWall);

      try {
        let asyncSnapFn = null;
        // Natural Chrome AccountsSignInUi signature (live hook):
        // a(program, cb, true, undefined, h, [[],[]], "", false, [fn,fn,fn,fn])
        const emptyFns = [() => {}, () => {}, () => {}, () => {}];
        const ret = bg.a(
          prog,
          function (asyncSnap) {
            if (typeof asyncSnap === 'function') asyncSnapFn = asyncSnap;
          },
          true,
          undefined,
          () => {},
          [[], []],
          '',
          false,
          emptyFns
        );

        // chrome_snap_timeline (2026-07-14): first asyncSnap @t≈138ms after f.W
        // yields bodyLen≈39 prev≈29 TL:true. Later snaps thrash → bodyLen 3–7.
        // F() assigns G.f early and queues W while M pending; on push.15 M()
        // delivers W(q,n). chrome_body_ops calls f at a-start (queued).
        // Strategy: (1) poll for bg.f ASAP after a() and call f×2 to QUEUE W
        // before bsc completes; (2) also call on push.15 if not yet delivered;
        // (3) FIRST snap ~80ms after push.15 (not 3200ms).
        const earlyF = process.env.OPENCODE_MINT_EARLY_F !== '0';
        let saw15At = 0;
        try {
          let fCalls = 0;
          let saw15 = false;
          const maxF = Number(process.env.OPENCODE_MINT_F_COUNT || 2);
          const callF = () => {
            if (fCalls >= maxF || typeof bg.f !== 'function') return false;
            try {
              bg.f(() => {});
              fCalls++;
              return true;
            } catch {
              return false;
            }
          };
          if (process.env.OPENCODE_MINT_CALL_F === '1' || earlyF) {
            // Poll for G.f after a() — F installs it early; queue W while M pending
            let polls = 0;
            const pollF = () => {
              polls++;
              if (fCalls >= maxF) return;
              if (typeof bg.f === 'function') {
                callF();
                if (fCalls < maxF) setTimeout(() => callF(), 1);
                return;
              }
              // delay≥1 — never book setTimeout.0 on googleish surface
              // (settimeout0_residual; EARLY_F research path only)
              if (polls < 40) setTimeout(pollF, 1);
            };
            Promise.resolve().then(pollF);
            try {
              const ap = window.Array?.prototype?.push;
              if (typeof ap === 'function' && !ap.__fpEarlyF) {
                const orig = ap;
                window.Array.prototype.push = function (...args) {
                  const r = orig.apply(this, args);
                  try {
                    if (
                      !saw15 &&
                      args[0] === 15 &&
                      typeof bg.f === 'function'
                    ) {
                      saw15 = true;
                      saw15At = Date.now();
                      // Ensure f delivered (if poll missed queue window)
                      Promise.resolve().then(() => {
                        if (fCalls < maxF) {
                          callF();
                          setTimeout(() => callF(), 1);
                        }
                      });
                    }
                  } catch {
                    /* ignore */
                  }
                  return r;
                };
                window.Array.prototype.push.__fpEarlyF = true;
              }
            } catch {
              /* ignore */
            }
            setTimeout(() => {
              if (!saw15 && fCalls < maxF) {
                callF();
                setTimeout(() => callF(), 1);
              }
            }, 800);
          }
        } catch {
          /* optional */
        }

        // Live chrome-devtools mint on identifier: ~2996B. Prefer longer.
        // path_c TL tokens are often ~1600–1700B compact r52; natural submit
        // is ~2600B. Prefer compact AAAA with chrome-like r52 bodyLen (~28–36).
        // layout inject alone can shrink body to 15–20 and still uicd — score
        // toward chrome_tl_body_capture bodyLen≈28–36 / next≈34–47.
        let bestBang = null;
        // Prefer multi-snap collection for MI candidate ranking unless forced off.
        // Early-finish only on chrome-tight band (prev 36–48) so we do not lock
        // onto inflated prev=60–80 tokens that always uicd.
        const collectAll = process.env.OPENCODE_MINT_ALL_CANDIDATES === '1';
        const multiCand = process.env.OPENCODE_MINT_MULTI !== '0';
        const scoreBang = (res) => {
          const viaBias =
            res.via === 'async' || String(res.label).includes('async') ? 0 : 30;
          return scoreBgToken(res.full) + viaBias;
        };
        const consider = (tok, via) => {
          const res = tokenResult(label + '/' + via, via, tok);
          if (res.bang) {
            rememberToken(res);
            if (!bestBang || scoreBang(res) < scoreBang(bestBang)) bestBang = res;
            const r = res.r52;
            // Chrome natural TL band: prev 24–48 (acc2 oracle prev=27 body=38;
            // older natural_89 prev=43 body=30). Safe early finish only here.
            // Prefer chrome-cold TL band: prev 24–48, body 24–40 (not thrash prev 50–70).
            // chrome oracle 2026-07-15: prev=49 body=52 next=58 (kOR pack);
            // chrome_body_ops TL: prev=43 body=37. Allow slightly wider band.
            // Prefer finish only when framing is content-honest (mid chrome).
            // Early finish on layout-without-mid (cd000630…) locked wrong seals
            // (joint residual 2026-07-16 dense n250: layoutN=30 layoutMidN=0).
            const midOk =
              res.full?.startsWith?.('!') &&
              (() => {
                try {
                  let b = res.full.slice(1).replace(/-/g, '+').replace(/_/g, '/');
                  while (b.length % 4) b += '=';
                  const raw = Buffer.from(b, 'base64');
                  if (raw.length < 13) return false;
                  const mid8 = raw.subarray(5, 13).toString('hex');
                  // live chrome + hist chrome mid8
                  return (
                    mid8 === 'cd00063054b16310' ||
                    mid8 === 'cd00067082979e50'
                  );
                } catch {
                  return false;
                }
              })();
            // Product LIVE (2026-07-17): TL often body 14–18 without AAAA on
            // single snap@150. Requiring AAAA+body≥16 forced full finishMs wait
            // (~COLLECT+80) even when seal was MI-ready. Early finish on mid
            // chrome + body≥12 + prev band (matches MI pool filter).
            const chromeTight =
              r &&
              (r.marker === '6801077e004b' || r.marker === '6801077e004c') &&
              r.bodyLen >= 12 &&
              r.bodyLen <= 64 &&
              r.next >= 18 &&
              r.next <= 80 &&
              r.prev != null &&
              r.prev >= 24 &&
              r.prev <= 70 &&
              midOk;
            // Early finish only on tight band — loose finish was locking thrash seals.
            if (
              !collectAll &&
              via.startsWith('async') &&
              chromeTight &&
              res.len >= 1400 &&
              res.len <= 3200
            ) {
              finish(res);
            }
          } else {
            attempts.push(res);
          }
        };

        // Layout-on-15 disabled by default (OPENCODE_MINT_LAYOUT_EMIT=0).
        // Opt-in: OPENCODE_MINT_LAYOUT_ON_15=1 re-emits once after bsc success.
        try {
          if (process.env.OPENCODE_MINT_LAYOUT_ON_15 === '1') {
            const ap = window.Array?.prototype?.push;
            if (typeof ap === 'function' && !ap.__fpLayout15) {
              const orig = ap;
              let layout15 = false;
              window.Array.prototype.push = function (...args) {
                const r = orig.apply(this, args);
                try {
                  if (!layout15 && args[0] === 15) {
                    layout15 = true;
                    Promise.resolve().then(() => {
                      try {
                        emitChromeLayoutSurfaces(window, {
                          layoutN: 1,
                          reads: false,
                          streamz: false,
                        });
                      } catch {
                        /* ignore */
                      }
                    });
                  }
                } catch {
                  /* ignore */
                }
                return r;
              };
              window.Array.prototype.push.__fpLayout15 = true;
            }
          }
        } catch {
          /* ignore */
        }

        // chrome_snap_timeline TL:true: first asyncSnap @t≈138ms bodyLen=39
        // prev=29. Second snap @225 already bodyLen=7 (over-compact).
        // async_band_hunt jsdom: first useful snap ~240–250 bodyLen 16–21 AAAA
        // then collapses. Strategy: ONE primary snap soon after push.15
        // (+OPENCODE_MINT_SNAP_AFTER_15_MS default 20), one backup +80ms.
        // Prefer asyncSnap only (ret0 path over-compacts differently).
        const snapOnce = (via) => {
          if (settled) return;
          try {
            if (typeof asyncSnapFn === 'function') {
              asyncSnapFn((tok) => {
                consider(tok, via);
                if (!collectAll && !settled && bestBang) {
                  const r = bestBang.r52;
                  // Early finish only with mid chrome (see consider() chromeTight)
                  let midOk = false;
                  try {
                    const f = bestBang.full || '';
                    if (f.startsWith('!')) {
                      let b = f.slice(1).replace(/-/g, '+').replace(/_/g, '/');
                      while (b.length % 4) b += '=';
                      const raw = Buffer.from(b, 'base64');
                      if (raw.length >= 13) {
                        const mid8 = raw.subarray(5, 13).toString('hex');
                        midOk =
                          mid8 === 'cd00063054b16310' ||
                          mid8 === 'cd00067082979e50';
                      }
                    }
                  } catch {
                    midOk = false;
                  }
                  if (
                    r &&
                    midOk &&
                    (r.marker === '6801077e004b' ||
                      r.marker === '6801077e004c') &&
                    r.bodyLen >= 12 &&
                    r.bodyLen <= 64 &&
                    r.prev != null &&
                    r.prev >= 24 &&
                    r.prev <= 70
                  ) {
                    finish(bestBang);
                  }
                }
              }, [null, null, null, null]);
              return;
            }
          } catch (e) {
            attempts.push({ label, err: e.message, via: via + '-throw' });
          }
          try {
            if (Array.isArray(ret) && typeof ret[0] === 'function') {
              const s = ret[0](() => {});
              if (typeof s === 'string') consider(s, via + '-ret0');
            }
          } catch {
            /* ignore */
          }
        };

        // chrome natural first useful snap ~140ms after f.W body≈30.
        // Fast default: early band only. Deep/late snaps: OPENCODE_MINT_DEEP=1
        // or OPENCODE_MINT_SNAP_OFFSETS=120,220,520,2000,2800,3400
        const after15 = Number(process.env.OPENCODE_MINT_SNAP_AFTER_15_MS || 100);
        const forceSnapMs = process.env.OPENCODE_MINT_SNAP_MS
          ? Number(process.env.OPENCODE_MINT_SNAP_MS)
          : 0;
        const snapOffsets = (() => {
          if (forceSnapMs > 0) return [forceSnapMs, forceSnapMs + 120];
          const raw = process.env.OPENCODE_MINT_SNAP_OFFSETS;
          if (raw) {
            return raw
              .split(',')
              .map((x) => Number(x.trim()))
              .filter((n) => Number.isFinite(n) && n >= 0);
          }
          if (deep) {
            // chrome_body_ops TL: layout@2500 host-collect@3058 bodyLen=37 prev=43.
            // Early after15 snaps (100–500ms) thrash body to 12–16. Late-only.
            return multiCand
              ? [3100, 3200, 3400, 3600, 3800]
              : [3100, 3400];
          }
          // Fast: chrome oracle cold first snap @~120ms body≈52; multi snaps
          // thrash body (chrome_host_during_mint t100→t2000 body 13→9).
          // Default one primary + one short backup only.
          return multiCand
            ? [after15, after15 + 100]
            : [after15, after15 + 80];
        })();
        // chrome_body_ops TL:true: canvas/webgl/span/a/audio/video are created
        // BY BotGuard during host collect @~3058 (once), not pre-primed by us.
        // primeChromeCollectSurfaces before every snap made create.canvas×4+
        // (chrome_host_during_mint) and thrash bodyLen 52→12. Default: do NOT
        // re-prime on snap. Opt-in OPENCODE_MINT_PRIME_ON_SNAP=1 for research.
        const primeOnSnap = process.env.OPENCODE_MINT_PRIME_ON_SNAP === '1';
        let snapFired = 0;
        // Multi-snap re-entry can re-fold host collect into prev (overshoot).
        // Default OFF (hist dual used multi). Opt-in FIRST_SNAP_ONLY=1 research.
        const firstSnapOnly =
          process.env.OPENCODE_MINT_FIRST_SNAP_ONLY === '1' ||
          process.env.OPENCODE_MINT_FIRST_SNAP_ONLY === 'true';
        const runSnap = (via) => {
          // Once before first snap: chrome-missing collect reads into body path.
          if (firstSnapOnly && snapFired >= 1) return;
          snapFired++;
          try {
            padChromeCollectMissing(window);
          } catch {
            /* ignore */
          }
          if (primeOnSnap) {
            try {
              primeChromeCollectSurfaces(window);
            } catch {
              /* ignore */
            }
          }
          snapOnce(via);
        };
        // Shared: true once push.15 scheduled snap offsets (or forceSnapMs path).
        // Early fallbacks must NOT fire after that — they thrash bodyLen 12–16.
        let snap15Scheduled = false;
        if (forceSnapMs > 0) {
          snap15Scheduled = true;
          for (let si = 0; si < snapOffsets.length; si++) {
            const ms = snapOffsets[si];
            setTimeout(() => runSnap('async' + (si ? si + 1 : '')), ms);
          }
        } else {
          try {
            const ap = window.Array?.prototype?.push;
            if (typeof ap === 'function' && !ap.__fpSnap15) {
              const orig = ap;
              window.Array.prototype.push = function (...args) {
                const r = orig.apply(this, args);
                try {
                  if (!snap15Scheduled && args[0] === 15) {
                    snap15Scheduled = true;
                    for (let si = 0; si < snapOffsets.length; si++) {
                      const ms = snapOffsets[si];
                      const via = 'async' + (si ? si + 1 : '');
                      setTimeout(() => runSnap(via), ms);
                    }
                  }
                } catch {
                  /* ignore */
                }
                return r;
              };
              window.Array.prototype.push.__fpSnap15 = true;
            }
          } catch {
            /* ignore */
          }
          // Fallback ONLY if push.15 never scheduled.
          // chrome_body_ops TL: host collect @~3058 after layout @~2500.
          // Early 250/400ms always-on fallbacks thrash body → uicd.
          const minOff = snapOffsets.length
            ? snapOffsets.reduce((a, b) => Math.min(a, b), Infinity)
            : 0;
          const fb1 = deep
            ? Math.max(Number.isFinite(minOff) ? minOff : 2800, 2500)
            : Math.max(Number.isFinite(minOff) ? minOff : 120, 120);
          const fb2 = deep ? fb1 + 200 : fb1 + 100;
          setTimeout(() => {
            if (!snap15Scheduled) runSnap('async-fallback');
          }, fb1);
          setTimeout(() => {
            if (!snap15Scheduled) runSnap('async-fallback2');
          }, fb2);
        }

        // Finish shortly after last scheduled snap (not a fixed multi-second pad).
        // Deep: wait late band (~3.4s+). Fast: maxSnap + small slack (early finish
        // on chromeTight already returns sooner when collectAll is off).
        // Product FIRST_SNAP_ONLY: seal is ready ~snap+50–150ms; do not wait
        // full COLLECT_MS+80 (~630) when early finish missed thrash body.
        const maxSnapOff = snapOffsets.reduce((a, b) => Math.max(a, b), 0);
        const finishMs = deep
          ? multiCand
            ? Math.max(COLLECT_MS + 400, maxSnapOff + 400, 4200)
            : Math.max(COLLECT_MS + 300, maxSnapOff + 300, 3600)
          : firstSnapOnly
            ? Math.max(maxSnapOff + 180, 400)
            : Math.max(
                maxSnapOff + 120,
                COLLECT_MS + 80,
                multiCand ? 400 : 280
              );
        setTimeout(() => {
          if (settled) return;
          if (bestBang) finish(bestBang);
          else if (typeof asyncSnapFn !== 'function') {
            try {
              if (Array.isArray(ret) && typeof ret[0] === 'function') {
                const s = ret[0](() => {});
                if (typeof s === 'string') consider(s, 'final-ret0');
              }
            } catch {
              /* ignore */
            }
            if (bestBang) finish(bestBang);
            else finish({ label, err: 'no asyncSnap', force: true });
          } else {
            snapOnce('final');
            setTimeout(() => {
              if (settled) return;
              if (bestBang) finish(bestBang);
              else finish({ label, err: 'no bang token', force: true });
            }, multiCand ? 200 : 80);
          }
        }, finishMs);
      } catch (e) {
        finish({ label, err: e.message, force: true });
      }
    });
  }

  // Prefer full program as extracted from ds:4 (with uOa/EOa/pOa prefix intact).
  // Do NOT double-prefix.
  const variants = [];
  if (program) {
    variants.push(['full', program]);
  }

  for (const [label, prog] of variants) {
    const r = await attemptA(prog, label);
    attempts.push(r);
    if (r.bang && r.full) {
      rememberToken(r);
      const ranked = rankBgTokenCandidates(
        [r.full, ...tokenCandidates],
        Number(process.env.OPENCODE_MINT_CANDIDATE_LIMIT || 8)
      );
      const best = ranked[0]?.token || r.full;
      const envSnap =
        typeof envVector?.snapshot === 'function' ? envVector.snapshot() : null;
      try {
        pureCalcGrow?.dispose?.();
      } catch {
        /* ignore */
      }
      return {
        token: best,
        tokenCandidates: ranked.map((x) => x.token),
        rankedCandidates: ranked,
        bang: true,
        attempts,
        loadVia,
        pureCalcGrowN:
          typeof pureCalcGrow?.growN === 'function' ? pureCalcGrow.growN() : null,
        envVector: envSnap,
      };
    }
  }

  // Fallback: uOa_ / EOa_ with stripped program + async only
  for (const name of ['uOa_', 'EOa_']) {
    if (typeof bg[name] !== 'function' || !program) continue;
    const prog = /^(uOa|EOa|pOa)/.test(program) ? program.slice(3) : program;
    const r = await new Promise((resolve) => {
      let settled = false;
      const t = setTimeout(() => {
        if (!settled) {
          settled = true;
          resolve({ label: name, err: 'timeout' });
        }
      }, 15000);
      try {
        bg[name](
          prog,
          function (asyncSnap) {
            if (typeof asyncSnap === 'function') {
              asyncSnap((tok) => {
                if (settled) return;
                const res = tokenResult(name + '/async', 'async', tok);
                if (res.bang) {
                  settled = true;
                  clearTimeout(t);
                  resolve(res);
                }
              }, [null, null, null, null]);
            }
          },
          true,
          body,
          () => {},
          [[], []]
        );
      } catch (e) {
        if (!settled) {
          settled = true;
          clearTimeout(t);
          resolve({ label: name, err: e.message });
        }
      }
    });
    attempts.push(r);
    if (r.bang && r.full) {
      rememberToken(r);
      const envSnapFb =
        typeof envVector?.snapshot === 'function' ? envVector.snapshot() : null;
      return {
        token: r.full,
        tokenCandidates: [r.full, ...tokenCandidates.filter((t) => t !== r.full)],
        bang: true,
        attempts,
        envVector: envSnapFb,
      };
    }
  }

  const envSnapFail =
    typeof envVector?.snapshot === 'function' ? envVector.snapshot() : null;
  return {
    token: null,
    tokenCandidates,
    bang: false,
    attempts,
    envVector: envSnapFail,
    diagnostic: attempts.map((a) => ({
      label: a.label,
      via: a.via,
      bang: a.bang,
      len: a.len,
      head: a.head,
      err: a.err,
      types: a.types,
    })),
  };
}

/**
 * Suppress blank mid iframes BG creates on jsdom after first bscframe.
 * chrome cold: createElement.iframe×2 (bsc + optional early retry / late snap).
 * jsdom residual: iframe×4, contentWindow×8 — extra blank mids thrash digest.
 *
 * Policy (env residual fix4 — no provisional cw):
 *   - Hard cap by create index: iframeN > MAX_EARLY (2) → armKill immediately.
 *     (fix3b bug: earlyKept stayed 1 when blanks were settle-killed, so 3rd/4th
 *     kept re-entering settle and thrashing cw for ~4ms each.)
 *   - 2nd early may settle once for chrome retry (real bsc/http src).
 *   - Pending blanks: swallow append/insert until real src or kill.
 *   - Never provisional-stub contentWindow before settle (killed R52 marker).
 *   - Late snap iframe (~3s) never blocked (age ≥ KILL_MS).
 *   - Never suppress create() itself.
 */
function installBlockMidIframe(win) {
  if (!win?.document || win.document.__fpBlockMidIframe) return;
  win.document.__fpBlockMidIframe = true;
  const t0 = Date.now();
  // Window for blank-mid kill. Snap iframe is ~3s — keep well below that.
  const KILL_MS = Math.max(
    800,
    Number(process.env.OPENCODE_BLOCK_MID_MS || 1200) || 1200
  );
  // Chrome early mint attaches ≤2 iframes; extras are blank mids.
  // purecalc applyPureCalcEnvDefaults sets MAX_EARLY=1 (cw×3 band).
  // Unset → 2 (historical chrome retry path). Explicit 1 = first live only.
  const MAX_EARLY = Math.max(
    1,
    Number(
      process.env.OPENCODE_BLOCK_MID_MAX_EARLY != null
        ? process.env.OPENCODE_BLOCK_MID_MAX_EARLY
        : 2
    ) || 2
  );
  let iframeN = 0;
  /** Early iframes we allowed to stay live (not mid-blocked). */
  let earlyKept = 0;
  let bscSeen = false;
  /** At most one post-bsc settle slot (chrome retry); rest armKill on create. */
  let postBscSettleUsed = false;
  /**
   * Shared dead sink for creates beyond MAX_EARLY.
   * Returning the same killed iframe avoids new host surfaces + probe thrash
   * (create×4/cw×8 residual). Do not provisional-stub live bsc frames.
   */
  let sharedDead = null;

  const isBscSrc = (v) => /bscframe/i.test(String(v ?? ''));

  const hasRealSrc = (el) => {
    try {
      const s = String(el.src || el.getAttribute?.('src') || '').trim();
      if (!s || s === 'about:blank') return false;
      return isBscSrc(s) || /^https?:/i.test(s) || s.startsWith('/');
    } catch {
      return false;
    }
  };

  // Track bscframe src; refuse navigation on blocked mids.
  // Pending blank that gains real src: clear pending so append can attach.
  try {
    const proto = win.HTMLIFrameElement?.prototype;
    const desc = proto && Object.getOwnPropertyDescriptor(proto, 'src');
    if (desc?.set && !desc.set.__fpMidBsc) {
      const os = desc.set;
      const set = function (v) {
        if (isBscSrc(v)) bscSeen = true;
        if (this.__fpMidBlocked) return;
        const ret = os.call(this, v);
        if (this.__fpMidPending && hasRealSrc(this)) {
          this.__fpMidPending = false;
        }
        return ret;
      };
      set.__fpMidBsc = true;
      Object.defineProperty(proto, 'src', {
        configurable: true,
        enumerable: true,
        get: desc.get,
        set,
      });
    }
  } catch {
    /* ignore */
  }

  const killEl = (el) => {
    try {
      if (el.parentNode) el.parentNode.removeChild(el);
    } catch {
      /* ignore */
    }
  };

  const makeBlankCwStub = () => {
    let stub;
    try {
      stub = typeof win.Object === 'function' ? new win.Object() : {};
    } catch {
      stub = {};
    }
    try {
      stub.location = { href: 'about:blank' };
    } catch {
      /* ignore */
    }
    return stub;
  };

  // NOTE: Do NOT provisional-stub contentWindow before settle.
  // Live A/B: armProvisionalCw dropped R52 framing (marker absent / r52 null).

  const armKill = (el) => {
    if (el.__fpMidBlocked) return;
    el.__fpMidBlocked = true;
    el.__fpMidPending = false;
    // Dead mid only: own-property blank cw so thrash does not walk jsdom child.
    // Never applied to live bsc (those never armKill).
    try {
      let cwOnce = null;
      Object.defineProperty(el, 'contentWindow', {
        configurable: true,
        enumerable: true,
        get() {
          if (cwOnce) return cwOnce;
          cwOnce = makeBlankCwStub();
          return cwOnce;
        },
      });
    } catch {
      /* ignore */
    }
    try {
      const obs = new win.MutationObserver(() => killEl(el));
      obs.observe(win.document.documentElement, {
        childList: true,
        subtree: true,
      });
      // Host setTimeout — never book setTimeout.0 on googleish surface.
      const rawST =
        typeof setTimeout === 'function' ? setTimeout : win.setTimeout;
      rawST(() => {
        try {
          obs.disconnect();
        } catch {
          /* ignore */
        }
      }, Math.min(KILL_MS + 800, 2500));
      try {
        queueMicrotask(() => killEl(el));
      } catch {
        /* ignore */
      }
      rawST(() => killEl(el), 1);
      rawST(() => killEl(el), 5);
      rawST(() => killEl(el), 20);
    } catch {
      /* ignore */
    }
    try {
      Object.defineProperty(el, 'src', {
        configurable: true,
        set() {},
        get() {
          return '';
        },
      });
    } catch {
      /* ignore */
    }
  };

  // Swallow append of armKill'd mids only.
  // Do NOT swallow __fpMidPending: BG order is create → append → src; swallowing
  // blank pending prevents bsc attach and drops R52 marker (fix4 live residual).
  try {
    const np = win.Node?.prototype;
    if (np?.appendChild && !np.appendChild.__fpMidBlockAppend) {
      const oa = np.appendChild;
      const wrap = function appendChild(child) {
        if (child?.__fpMidBlocked) return child;
        return oa.call(this, child);
      };
      wrap.__fpMidBlockAppend = true;
      np.appendChild = wrap;
    }
  } catch {
    /* ignore */
  }
  try {
    const np = win.Node?.prototype;
    if (np?.insertBefore && !np.insertBefore.__fpMidBlockInsert) {
      const oi = np.insertBefore;
      const wrap = function insertBefore(child, ref) {
        if (child?.__fpMidBlocked) return child;
        return oi.call(this, child, ref);
      };
      wrap.__fpMidBlockInsert = true;
      np.insertBefore = wrap;
    }
  } catch {
    /* ignore */
  }

  // Probe (envVector) wraps document.createElement INNER; we are OUTER.
  // Prefer Document.prototype so sharedDead init does not bump probe counts
  // (create.iframe / per-el contentWindow) — chrome cold create×2 only.
  const rawCreate = (() => {
    try {
      const proto = win.Document?.prototype?.createElement;
      if (typeof proto === 'function') return proto.bind(win.document);
    } catch {
      /* fall through */
    }
    return win.document.createElement.bind(win.document);
  })();
  const oce = win.document.createElement.bind(win.document);

  const getSharedDead = () => {
    if (!sharedDead) {
      try {
        sharedDead = rawCreate('iframe');
      } catch {
        sharedDead = oce('iframe');
      }
      armKill(sharedDead);
    }
    return sharedDead;
  };

  // fix5: after first live keep, next blank create goes to sharedDead
  // immediately (no 4ms settle window for cw thrash). Real bsc src still
  // arrives on the first kept frame via src setter (bscSeen + hasRealSrc).
  // Second early create only settles if it already has real src sync, else dead.
  win.document.createElement = function createElement(tag, ...rest) {
    if (String(tag).toLowerCase() === 'iframe') {
      const age = Date.now() - t0;
      // Late snap iframe (~3s chrome_body_ops) — never block; always real create.
      if (age >= KILL_MS) {
        iframeN++;
        return oce(tag, ...rest);
      }

      // Hard cap: after MAX_EARLY early creates, reuse one dead sink via raw
      // create (no probe bump). Never provisional-stub live bsc.
      if (iframeN >= MAX_EARLY && earlyKept >= 1) {
        iframeN++;
        return getSharedDead();
      }

      iframeN++;
      const el = oce(tag, ...rest);

      // Already kept MAX_EARLY live frames — kill further early creates.
      if (earlyKept >= MAX_EARLY) {
        armKill(el);
        return el;
      }

      // After first live keep: only accept a 2nd if it already has real src
      // (rare sync path). Blank post-bsc creates → sharedDead immediately
      // (fix5: no settle thrash; chrome cold cw×3 not ×4–8).
      //
      // DO NOT hard-kill all blanks when bscSeen without settle — live cwfix6
      // (immediate armKill on bscSeen) dropped R52 (fieldStart null). Keep
      // one microtask+1ms settle for create→append→src same-turn path.
      if (earlyKept >= 1) {
        if (hasRealSrc(el)) {
          earlyKept++;
          return el;
        }
        // One deferred settle only when bsc already seen and not used —
        // BG sometimes create→append→src within same turn.
        if (bscSeen && !postBscSettleUsed) {
          postBscSettleUsed = true;
          const settle = () => {
            if (el.__fpMidBlocked || el.__fpMidSettled) return;
            el.__fpMidSettled = true;
            if (hasRealSrc(el)) {
              earlyKept++;
              return;
            }
            armKill(el);
          };
          try {
            queueMicrotask(settle);
          } catch {
            settle();
          }
          try {
            const rawST =
              typeof setTimeout === 'function' ? setTimeout : win.setTimeout;
            // 1ms only — was 4ms; shorten thrash window (cw@create+7ms residual)
            rawST(settle, 1);
          } catch {
            /* ignore */
          }
          return el;
        }
        armKill(el);
        return el;
      }

      // First early iframe before bsc: keep live (will take bsc).
      if (!bscSeen && earlyKept === 0) {
        earlyKept++;
        return el;
      }
      if (!bscSeen) {
        // Extra pre-bsc blanks → kill (chrome cold does not keep them).
        armKill(el);
        return el;
      }
      earlyKept++;
      return el;
    }
    return oce(tag, ...rest);
  };
}

/**
 * Cap createElement for chrome-cold host surfaces (canvas/span/a/audio/video).
 * chrome body_host_reads / env_vector_single140: each tag ×1 during mint.
 * Dense multi-snap purecalc re-enters collect and hits canvas×13 (body_arm_dense).
 *
 * After CAP returns shared element for that tag. iframe untouched (block_mid).
 *
 * Default OFF (OPENCODE_SURFACE_CREATE_CAP=0): CAP=1 joint n100 killed
 * fullGate/lm (2d+webgl dual create needs ≥2 canvases under env.js exclusivity).
 * Research: OPENCODE_SURFACE_CREATE_CAP=2.
 *
 * Also installs once-only host-read freeze after first full surface collect
 * (OPENCODE_HOST_COLLECT_ONCE default ON): multi-snap re-entry was sealing
 * outer/inner/languages/plugins/fts ×8 into prev (overshoot ~11, fs≪46).
 * Opt-out: OPENCODE_HOST_COLLECT_ONCE=0.
 */
export function installSurfaceCreateCap(win) {
  if (!win?.document) return;
  const rawCap = process.env.OPENCODE_SURFACE_CREATE_CAP;
  const capOn = !(rawCap == null || rawCap === '0' || rawCap === 'false');
  if (capOn && !win.document.__fpSurfaceCreateCap) {
    win.document.__fpSurfaceCreateCap = true;

    const capN = Math.max(1, Number(rawCap) || 1);
    /** @type {Record<string, number>} */
    const caps = {
      canvas: capN,
      span: capN,
      a: capN,
      audio: capN,
      video: capN,
    };
    /** @type {Record<string, number>} */
    const counts = {};
    /** @type {Record<string, Element[]>} */
    const pool = {};
    const oce = win.document.createElement.bind(win.document);
    win.document.createElement = function createElement(tag, ...rest) {
      const t = String(tag || '').toLowerCase();
      if (caps[t] != null) {
        counts[t] = (counts[t] || 0) + 1;
        if (!pool[t]) pool[t] = [];
        if (counts[t] > caps[t] && pool[t].length) {
          // Reuse last real surface (most recent 2d/webgl-ready canvas).
          return pool[t][pool[t].length - 1];
        }
        const el = oce(tag, ...rest);
        if (pool[t].length < caps[t]) pool[t].push(el);
        return el;
      }
      return oce(tag, ...rest);
    };
  }

  // Opt-in freeze of host re-reads after first collect (research).
  // Default OFF — live A/B 2026-07-16 dual n40 HOST_COLLECT_ONCE=1 still lmN=0
  // and Function.toString wrap risk. OPENCODE_HOST_COLLECT_ONCE=1 to enable.
  if (
    process.env.OPENCODE_HOST_COLLECT_ONCE === '1' ||
    process.env.OPENCODE_HOST_COLLECT_ONCE === 'true'
  ) {
    installHostCollectOnce(win);
  }
}

/**
 * After BG's first host-collect wave (canvas+webgl+span seen), freeze navigator
 * / screen / dim getters to last values so later asyncSnap re-entry does not
 * inflate prev (overshoot). Does not block first-pass digests.
 * Default OFF. Opt-in: OPENCODE_HOST_COLLECT_ONCE=1.
 */
function installHostCollectOnce(win) {
  if (!win) return;
  if (win.__fpHostCollectOnce) return;
  win.__fpHostCollectOnce = true;

  let collectDone = false;
  let sawCanvas = false;
  let sawSpan = false;
  let sawGl = false;
  const freezeAt = Number(process.env.OPENCODE_HOST_COLLECT_FREEZE_MS || 200);

  const mark = () => {
    if (collectDone) return;
    if (sawCanvas && sawSpan && sawGl) {
      collectDone = true;
      try {
        freezeHostReads(win);
      } catch {
        /* ignore */
      }
    }
  };

  // Watch createElement for surface wave (outer wrap after surface cap).
  try {
    const oce = win.document.createElement.bind(win.document);
    win.document.createElement = function createElement(tag, ...rest) {
      const el = oce(tag, ...rest);
      const t = String(tag || '').toLowerCase();
      if (t === 'canvas') {
        sawCanvas = true;
        try {
          const og = el.getContext?.bind(el);
          if (typeof og === 'function' && !el.__fpGlMark) {
            el.__fpGlMark = true;
            el.getContext = function (type, ...a) {
              const ctx = og(type, ...a);
              const ty = String(type || '').toLowerCase();
              if (ty.includes('webgl') || ty === '2d') {
                sawGl = true;
                mark();
              }
              return ctx;
            };
          }
        } catch {
          /* ignore */
        }
      }
      if (t === 'span') {
        sawSpan = true;
        mark();
      }
      return el;
    };
  } catch {
    /* ignore */
  }

  // Safety: freeze after freezeAt ms from install even if wave incomplete
  // (avoids never-freezing when BG skips surfaces).
  try {
    const st =
      typeof win.__fpRawSetTimeout === 'function'
        ? win.__fpRawSetTimeout.bind(win)
        : typeof setTimeout === 'function'
          ? setTimeout
          : win.setTimeout?.bind(win);
    st?.(() => {
      if (!collectDone) {
        collectDone = true;
        try {
          freezeHostReads(win);
        } catch {
          /* ignore */
        }
      }
    }, freezeAt);
  } catch {
    /* ignore */
  }
}

/**
 * Soft-cap host property re-reads toward chrome cold bands so multi-snap
 * re-entry does not inflate prev length (overshoot).
 * chrome cold: outer×2, inner×3, dpr×4, fts×3, languages×1, plugins×1.
 * After capN reads, return last value (still first-pass digests land).
 * Default ON. Opt-out: OPENCODE_HOST_READ_CAP=0.
 */
function installHostReadSoftCap(win) {
  if (!win || process.env.OPENCODE_HOST_READ_CAP === '0') return;
  if (win.__fpHostReadSoftCap) return;
  win.__fpHostReadSoftCap = true;

  const softCap = (obj, prop, maxN) => {
    if (!obj || maxN < 1) return;
    let desc;
    let cur = obj;
    while (cur && !desc) {
      try {
        desc = Object.getOwnPropertyDescriptor(cur, prop);
      } catch {
        return;
      }
      if (!desc) cur = Object.getPrototypeOf(cur);
    }
    if (!desc || (typeof desc.get !== 'function' && desc.value === undefined))
      return;
    let n = 0;
    let last;
    const rawGet =
      typeof desc.get === 'function'
        ? desc.get
        : function () {
            return desc.value;
          };
    try {
      Object.defineProperty(obj, prop, {
        configurable: true,
        enumerable: desc.enumerable !== false,
        get() {
          n++;
          if (n > maxN && last !== undefined) return last;
          try {
            last = rawGet.call(this);
          } catch (e) {
            if (last !== undefined) return last;
            throw e;
          }
          return last;
        },
      });
    } catch {
      /* ignore */
    }
  };

  // Dims (chrome outer×2 inner×3 dpr×4 — allow slight headroom)
  softCap(win, 'outerWidth', 2);
  softCap(win, 'outerHeight', 2);
  softCap(win, 'innerWidth', 3);
  softCap(win, 'innerHeight', 3);
  softCap(win, 'devicePixelRatio', 4);
  try {
    const scr = win.screen;
    if (scr) {
      softCap(scr, 'width', 2);
      softCap(scr, 'height', 2);
      softCap(scr, 'availWidth', 1);
      softCap(scr, 'availHeight', 1);
      softCap(scr, 'availLeft', 1);
      softCap(scr, 'availTop', 1);
      softCap(scr, 'colorDepth', 1);
      softCap(scr, 'pixelDepth', 1);
    }
  } catch {
    /* ignore */
  }
  try {
    const nav = win.navigator;
    if (nav) {
      softCap(nav, 'languages', 1);
      softCap(nav, 'language', 1);
      softCap(nav, 'plugins', 1);
      softCap(nav, 'mimeTypes', 1);
      softCap(nav, 'deviceMemory', 1);
      softCap(nav, 'hardwareConcurrency', 1);
      softCap(nav, 'maxTouchPoints', 1);
      // UA: collect pad + BG — allow 4 (chrome cold)
      softCap(nav, 'userAgent', 4);
      softCap(nav, 'cookieEnabled', 1);
      softCap(nav, 'webdriver', 1);
    }
  } catch {
    /* ignore */
  }

  // Function.toString chrome ×3 — cap further thrash
  try {
    const fpts = Function.prototype.toString;
    if (typeof fpts === 'function' && !fpts.__fpSoftCap) {
      let n = 0;
      let last = '';
      const wrapped = function toString(...args) {
        n++;
        if (n > 3 && last) return last;
        last = fpts.apply(this, args);
        return last;
      };
      wrapped.__fpSoftCap = true;
      Function.prototype.toString = wrapped;
    }
  } catch {
    /* ignore */
  }

  // contentWindow soft-cap per-iframe (chrome ~1–2 gets per frame; cold total ×3).
  // Global shared lastCw broke multi-frame; per-el cap keeps realm identity.
  // Research knob: OPENCODE_CW_SOFTCAP tunes how many live gets each iframe may
  // perform before we hand back the last real realm again. Default 2 keeps the
  // current shipped behavior; lower values are oracle-only experiments.
  try {
    const proto = win.HTMLIFrameElement?.prototype;
    if (proto) {
      const CW_SOFTCAP = Math.max(
        0,
        Number(
          process.env.OPENCODE_CW_SOFTCAP != null
            ? process.env.OPENCODE_CW_SOFTCAP
            : 2
        ) || 2
      );
      const desc = Object.getOwnPropertyDescriptor(proto, 'contentWindow');
      if (desc?.get && !desc.get.__fpCwSoftCap) {
        const og = desc.get;
        const get = function () {
          if (this.__fpMidBlocked) {
            // dead mid: own blank stub already installed by armKill
            return og.call(this);
          }
          this.__fpCwGetN = (this.__fpCwGetN || 0) + 1;
          if (
            CW_SOFTCAP > 0 &&
            this.__fpCwGetN > CW_SOFTCAP &&
            this.__fpCwLast != null
          ) {
            return this.__fpCwLast;
          }
          const cw = og.call(this);
          if (cw) this.__fpCwLast = cw;
          return cw;
        };
        get.__fpCwSoftCap = true;
        Object.defineProperty(proto, 'contentWindow', {
          configurable: true,
          enumerable: true,
          get,
        });
      }
    }
  } catch {
    /* ignore */
  }
}

/** Freeze dim/nav/screen getters to last-read values (after first collect). */
function freezeHostReads(win) {
  if (!win || win.__fpHostReadsFrozen) return;
  win.__fpHostReadsFrozen = true;

  const freezeGetter = (obj, prop) => {
    if (!obj) return;
    let desc;
    try {
      desc = Object.getOwnPropertyDescriptor(obj, prop);
    } catch {
      return;
    }
    // Walk prototype chain for screen/nav props
    let cur = obj;
    while (cur && !desc) {
      try {
        desc = Object.getOwnPropertyDescriptor(cur, prop);
      } catch {
        break;
      }
      if (!desc) cur = Object.getPrototypeOf(cur);
    }
    if (!desc) return;
    let last;
    let has = false;
    const read = () => {
      try {
        if (typeof desc.get === 'function') return desc.get.call(obj);
        return desc.value;
      } catch {
        return last;
      }
    };
    try {
      last = read();
      has = true;
    } catch {
      /* ignore */
    }
    try {
      Object.defineProperty(obj, prop, {
        configurable: true,
        enumerable: desc.enumerable !== false,
        get() {
          if (!has) {
            last = read();
            has = true;
            return last;
          }
          // After freeze: always return first successful value
          if (win.__fpHostReadsFrozen) return last;
          last = read();
          return last;
        },
      });
    } catch {
      /* ignore */
    }
  };

  // Dims — multi-snap re-read ×8 vs chrome ×2–3; freeze after first collect.
  for (const p of [
    'innerWidth',
    'innerHeight',
    'outerWidth',
    'outerHeight',
    'devicePixelRatio',
  ]) {
    freezeGetter(win, p);
  }
  try {
    const scr = win.screen;
    if (scr) {
      for (const p of [
        'width',
        'height',
        'availWidth',
        'availHeight',
        'availLeft',
        'availTop',
        'colorDepth',
        'pixelDepth',
      ]) {
        freezeGetter(scr, p);
      }
    }
  } catch {
    /* ignore */
  }
  try {
    const nav = win.navigator;
    if (nav) {
      for (const p of [
        'userAgent',
        'languages',
        'language',
        'plugins',
        'mimeTypes',
        'deviceMemory',
        'hardwareConcurrency',
        'maxTouchPoints',
        'webdriver',
        'cookieEnabled',
      ]) {
        freezeGetter(nav, p);
      }
    }
  } catch {
    /* ignore */
  }

  // Function.prototype.toString thrash ×24 vs chrome ×3 — after freeze, return
  // a stable native-looking string for already-seen functions only via cache.
  try {
    const fpts = Function.prototype.toString;
    if (typeof fpts === 'function' && !fpts.__fpCollectFreeze) {
      const cache = new WeakMap();
      const wrapped = function toString(...args) {
        try {
          if (win.__fpHostReadsFrozen && cache.has(this)) {
            return cache.get(this);
          }
        } catch {
          /* fall through */
        }
        const s = fpts.apply(this, args);
        try {
          if (typeof this === 'function') cache.set(this, s);
        } catch {
          /* ignore */
        }
        return s;
      };
      wrapped.__fpCollectFreeze = true;
      Function.prototype.toString = wrapped;
    }
  } catch {
    /* ignore */
  }
}

/**
 * Convenience: html → mint
 * @param {string} html
 * @param {string} pageUrl
 * @param {{ email?: string }} [opts]
 */
export async function mintFromIdentifierHtml(html, pageUrl, opts = {}) {
  const pack = extractBotguardPack(html);
  pack.pageUrl = pageUrl;
  if (opts.email) pack.email = opts.email;
  const wiz = extractWizContext(html, pageUrl);
  const mint = await mintBotguardToken(pack);
  return { pack, wiz, mint };
}
