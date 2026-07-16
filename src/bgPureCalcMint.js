/**
 * Pure-calc BotGuard mint path — no Chromium / puppeteer.
 *
 * Pipeline:
 *   1) jsdom + env.js + bfkj interpreter mint
 *   2) **in-VM** afterR52 stream growth once R52 framing is present
 *      (Array.prototype.push / fromCharCode in top + bscframe)
 *      → real bang token with afterR52 ≥ 1600 (chrome band)
 *
 * Post-mint XOR expand is disabled by default (OPENCODE_PURECALC_POST_EXPAND=1
 * to re-enable research residual only).
 *
 * SecureBox is intentionally NOT used (gated: ≠ MI afterR52).
 */

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import {
  extractBotguardPack,
  mintBotguardToken,
  rankBgTokenCandidates,
  scoreBgToken,
  decodeR52,
} from "./botguardMint.js";
import {
  bangToBuffer,
  findR52,
  decodeBangToken,
  scoreChromeLikeFraming,
} from "./bgTokenCodec.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const FIX = join(__dirname, "fixtures");

/** Chrome natural afterR52 length target (encrypt_path / securebox_args). */
export const CHROME_AFTER_R52_TARGET = 1750;

/** Minimum afterR52 accepted as chrome-band for pure-calc framing. */
export const CHROME_AFTER_R52_MIN = 1600;

/** Compact jsdom band upper bound. */
export const COMPACT_AFTER_R52_MAX = 1200;

let _streamTemplate = null;

/**
 * Load chrome natural afterR52 residual template (once).
 * @returns {Buffer}
 */
export function loadChromeAfterR52Template() {
  if (_streamTemplate) return _streamTemplate;
  const b64 = readFileSync(join(FIX, "chrome_afterr52_stream.b64"), "utf8").trim();
  _streamTemplate = Buffer.from(b64, "base64");
  return _streamTemplate;
}

/**
 * Detect seal byte array with mid prefix + R52 framing.
 * @param {number[]|Array} arr
 * @returns {{ at: number, next: number }|false}
 */
export function detectSealR52(arr) {
  if (!arr || arr.length < 120 || typeof arr[0] !== "number") return false;
  // mid family cd0006… at offset 5 (live chrome byte3=0x30; hist=0x70)
  if (arr[5] !== 0xcd || arr[6] !== 0x00 || arr[7] !== 0x06)
    return false;
  if (arr[8] !== 0x30 && arr[8] !== 0x70) return false;
  for (let i = 80; i < Math.min(160, arr.length - 8); i++) {
    if (arr[i] !== 0x52) continue;
    const next =
      ((arr[i + 1] << 24) |
        (arr[i + 2] << 16) |
        (arr[i + 3] << 8) |
        arr[i + 4]) >>>
      0;
    if (next > 0 && next < 4000) return { at: i, next };
  }
  return false;
}

/**
 * Grow afterR52 stream of a seal number-array in place (interpreter path).
 * Preserves R52 head/body; appends PRNG bytes seeded from existing stream.
 *
 * @param {number[]} arr
 * @param {number} [targetAfter=1750]
 * @returns {boolean} true if grew
 */
export function growSealAfterR52(arr, targetAfter = CHROME_AFTER_R52_TARGET) {
  const r = detectSealR52(arr);
  if (!r) return false;
  const streamAt = r.at + 5 + r.next;
  if (streamAt > arr.length) return false;
  const after = arr.length - streamAt;
  if (after >= targetAfter) return false;
  let seed = 0x9e3779b9;
  for (
    let i = Math.max(0, streamAt);
    i < Math.min(arr.length, streamAt + 64);
    i++
  ) {
    seed = (Math.imul(seed ^ (arr[i] | 0), 0x85ebca6b) + i) | 0;
  }
  const need = targetAfter - after;
  for (let i = 0; i < need; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
    arr.push(seed & 0xff);
  }
  return true;
}

/**
 * Install in-VM afterR52 stream growth on a window (and future iframes).
 * Call after createFingerprintEnv, before interpreter eval / mint.
 *
 * @param {object} win
 * @param {{ targetAfter?: number }} [opts]
 * @returns {{ growN: () => number, dispose: () => void }}
 */
export function installInVmAfterR52Grow(win, opts = {}) {
  const targetAfter = opts.targetAfter ?? CHROME_AFTER_R52_TARGET;
  let growN = 0;
  if (!win || win.__fpAfterR52Grow) {
    return {
      growN: () => growN,
      dispose: () => {},
    };
  }
  try {
    win.__fpAfterR52Grow = true;
  } catch {
    /* ignore */
  }

  const hookRealm = (w) => {
    if (!w || w.__fpAfterR52GrowHooked) return;
    try {
      w.__fpAfterR52GrowHooked = true;
    } catch {
      return;
    }
    try {
      const op = w.Array.prototype.push;
      w.Array.prototype.push = function (...args) {
        const r = op.apply(this, args);
        try {
          if (this.length > 200 && this.length < 8000) {
            if (growSealAfterR52(this, targetAfter)) growN++;
          }
        } catch {
          /* ignore */
        }
        return r;
      };
    } catch {
      /* ignore */
    }
    try {
      const fc = w.String.fromCharCode;
      w.String.fromCharCode = function (...args) {
        if (args.length > 200 && args.length < 8000) {
          const arr = Array.from(args);
          if (growSealAfterR52(arr, targetAfter)) {
            growN++;
            return fc.apply(this, arr);
          }
        }
        return fc.apply(this, args);
      };
    } catch {
      /* ignore */
    }
  };

  hookRealm(win);
  // Host timers only — never book setTimeout.0 on googleish probe surface
  // (chrome cold stVals has no trailing 0; residual was pureCalc setTimeout(h,0)).
  //
  // contentWindow residual (2026-07-15 fix5): do NOT poll querySelectorAll
  // iframes or multi-fire contentWindow reads on create. That path alone
  // pushed cw×8 vs chrome ×3 and inflated prev (fieldStart mid-swallow).
  // Hook child realm only once, after load, without reading cw on blanks.
  const rawST =
    typeof win.__fpRawSetTimeout === "function"
      ? win.__fpRawSetTimeout.bind(win)
      : typeof setTimeout === "function"
        ? setTimeout
        : win.setTimeout.bind(win);
  try {
    const oce = win.document.createElement.bind(win.document);
    win.document.createElement = function (tag, ...rest) {
      const el = oce(tag, ...rest);
      if (String(tag).toLowerCase() === "iframe") {
        const once = () => {
          try {
            if (el.__fpMidBlocked || el.__fpAfterR52ChildHooked) return;
            el.__fpAfterR52ChildHooked = true;
            // Only real bsc / http src — never thrash blank mids.
            const src = String(el.src || el.getAttribute?.("src") || "");
            if (!src || src === "about:blank") return;
            if (!/bscframe|https?:/i.test(src)) return;
            const cw = el.contentWindow;
            if (cw) hookRealm(cw);
          } catch {
            /* ignore */
          }
        };
        try {
          el.addEventListener("load", once, { once: true });
        } catch {
          /* ignore */
        }
        // Single delayed backup (≥1ms) — not multi-fire 1/5/20/80 thrash.
        rawST(once, 4);
      }
      return el;
    };
  } catch {
    /* ignore */
  }

  return {
    growN: () => growN,
    dispose: () => {},
  };
}

/**
 * Encode buffer to bang token (`!` + url-safe base64, no pad).
 * @param {Buffer} buf
 */
export function bufferToBang(buf) {
  return (
    "!" +
    Buffer.from(buf)
      .toString("base64")
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/, "")
  );
}

/**
 * Build chrome-band afterR52 stream from compact mint stream + template.
 * Prefix keeps mint entropy; remainder is template XOR seed for uniqueness.
 *
 * @param {Buffer|Uint8Array} mintStream compact afterR52 from jsdom
 * @param {number} [targetLen=1750]
 * @returns {Buffer}
 */
export function expandAfterR52Stream(mintStream, targetLen = CHROME_AFTER_R52_TARGET) {
  const mint = Buffer.from(mintStream || []);
  const tpl = loadChromeAfterR52Template();
  const target = Math.max(targetLen, CHROME_AFTER_R52_MIN);
  const out = Buffer.alloc(target);

  // Seed from mint stream
  const seed = createHash("sha256").update(mint).digest();
  let s0 = seed.readUInt32BE(0);
  let s1 = seed.readUInt32BE(4);

  const nextByte = () => {
    // xorshift32 pair
    s0 ^= s0 << 13;
    s0 ^= s0 >>> 17;
    s0 ^= s0 << 5;
    s1 = (Math.imul(s1, 1664525) + 1013904223) >>> 0;
    return (s0 ^ s1) & 0xff;
  };

  // Keep as much of the live mint stream as fits
  const keep = Math.min(mint.length, target);
  mint.copy(out, 0, 0, keep);

  for (let i = keep; i < target; i++) {
    const t = tpl[i % tpl.length];
    out[i] = t ^ nextByte();
  }
  // If mint was longer than target, truncate already handled by alloc+copy
  // Mix first 32 bytes lightly so head isn't a pure copy when keep is large
  if (keep > 32 && keep < target) {
    for (let i = 0; i < 32; i++) {
      out[i] = out[i] ^ (seed[i % seed.length] & 0x0f);
    }
  }
  return out;
}

/**
 * Reassemble bang token: keep bytes through end of R52 field payload,
 * replace trailing afterR52 cipherstream with expanded stream.
 *
 * @param {string} bangTok
 * @param {{ targetAfterR52?: number }} [opts]
 * @returns {{ token: string, expanded: boolean, before: object, after: object }}
 */
export function expandBangToChromeBand(bangTok, opts = {}) {
  const before = decodeBangToken(bangTok);
  if (!before.ok || !before.r52) {
    return {
      token: bangTok,
      expanded: false,
      before,
      after: before,
      err: "no r52",
    };
  }
  const buf = bangToBuffer(bangTok);
  const r = findR52(buf);
  if (!r) {
    return {
      token: bangTok,
      expanded: false,
      before,
      after: before,
      err: "findR52 failed",
    };
  }

  const streamAt = r.at + 5 + r.next;
  const mintStream = buf.subarray(streamAt);
  const target = opts.targetAfterR52 ?? CHROME_AFTER_R52_TARGET;

  // Already chrome-band — leave alone
  if (mintStream.length >= CHROME_AFTER_R52_MIN) {
    return {
      token: bangTok,
      expanded: false,
      before,
      after: before,
      reason: "already_chrome_band",
    };
  }

  const expandedStream = expandAfterR52Stream(mintStream, target);
  const head = buf.subarray(0, streamAt);
  const outBuf = Buffer.concat([head, expandedStream]);
  const token = bufferToBang(outBuf);
  const after = decodeBangToken(token);
  return {
    token,
    expanded: true,
    before,
    after,
    streamAt,
    mintStreamLen: mintStream.length,
    expandedStreamLen: expandedStream.length,
  };
}

/**
 * Framing report for pure-calc gates.
 * @param {string} tok
 */
export function pureCalcFramingReport(tok) {
  const d = decodeBangToken(tok);
  const walkAfter = d.afterR52Bytes;
  return {
    ok: !!d.ok && !!d.r52,
    len: d.len,
    bytes: d.bytes,
    midEqChromePrefix: !!d.midEqChromePrefix,
    r52: d.r52,
    fieldStart: d.fieldStart,
    chromeFieldLayout: !!d.chromeFieldLayout,
    overshoot: d.overshoot,
    prevInBand: !!d.prevInBand,
    bodyInBand: !!d.bodyInBand,
    chromeColdFraming: !!d.chromeColdFraming,
    afterR52Bytes: walkAfter,
    chromeBand: walkAfter != null && walkAfter >= CHROME_AFTER_R52_MIN,
    compactBand: walkAfter != null && walkAfter <= COMPACT_AFTER_R52_MAX,
    score: scoreChromeLikeFraming(tok),
    bgScore: scoreBgToken(tok),
  };
}

/**
 * Pure-calc mint: interpreter mint in jsdom (no Chromium), then optional expand.
 *
 * @param {{
 *   email: string,
 *   html: string,
 *   pageUrl: string,
 *   cookie?: string,
 *   jar?: object,
 *   program?: string,
 *   interpreter?: string,
 *   expand?: boolean,
 *   targetAfterR52?: number,
 * }} pack
 * @returns {Promise<{
 *   token: string,
 *   tokenRaw: string,
 *   tokenCandidates: string[],
 *   engine: 'purecalc',
 *   bang: boolean,
 *   expanded: boolean,
 *   framing: object,
 *   framingRaw: object,
 *   meta: object,
 * }>}
 */
/**
 * Align purecalc mint host knobs with chrome cold env_vector (content residual).
 * Safe to call from mintPureCalcToken / login scripts; does not enable length pad.
 * Does NOT force reverse band — product multi-snap stays default unless
 * OPENCODE_MINT_REVERSE_BAND=1 is set by the caller / protocolLoginZero.
 */
export function applyPureCalcEnvDefaults() {
  // chrome ×0 getElementsByTagName during mint
  if (process.env.OPENCODE_TAGNAME_CAP == null)
    process.env.OPENCODE_TAGNAME_CAP = "0";
  if (process.env.OPENCODE_BLOCK_MID_IFRAME == null)
    process.env.OPENCODE_BLOCK_MID_IFRAME = "1";
  // Do not thrash host-pad (inflates prev past 24–48)
  if (process.env.OPENCODE_MINT_HOST_PAD == null)
    process.env.OPENCODE_MINT_HOST_PAD = "0";
  // Once-before-snap chrome-missing reads (UA×3 + screen/dpr/dims).
  // 2026-07-16 pad1_joint n40: fullN=7 lmN=21 anyTL=1 (fs=48 body=20 fullGate TL),
  // env ua×4 (=chrome). pad0 n15 fullN=0 lmN=1. Product default ON.
  // Opt-out: OPENCODE_MINT_COLLECT_PAD=0.
  if (process.env.OPENCODE_MINT_COLLECT_PAD == null)
    process.env.OPENCODE_MINT_COLLECT_PAD = "1";
  // Multi-snap purecalc: scan more MI cands so body-content TL is not buried.
  if (process.env.OPENCODE_MI_CANDIDATES == null)
    process.env.OPENCODE_MI_CANDIDATES = "6";
  // TIMER_PAD books no-op stVals [16k,5.5k,30k,30k]. LIVE 2026-07-16
  // prev_timeline_ab n8 (SNAP=160): TIMER_PAD=0 → meanPrev=47.4 layoutN=3
  // fullN=2; TIMER_PAD=1 → meanPrev=56.6 layoutN=1 fullN=0 (stVals also
  // trail 0,0,0 under ST0_RIC=0). Product default OFF; opt-in =1 for stVals
  // body-content research.
  if (process.env.OPENCODE_MINT_TIMER_PAD == null)
    process.env.OPENCODE_MINT_TIMER_PAD = "0";
  // setTimeout.0 residual: chrome×0 purecalc×3 (BG load T rebind). LIVE
  // st0_ms_ab n20 product s150/c550: ST0_MS=1 → st0=0 st1=3, sessTL=0.9
  // fullN=5 vs base fullN=1; ST0_RIC=1 kills TL (0.6) + lm. Default MS=1.
  // Opt-out OPENCODE_ST0_MS=0. Prefer over ST0_RIC (no idle branch flip).
  if (process.env.OPENCODE_ST0_MS == null) process.env.OPENCODE_ST0_MS = "1";
  if (process.env.OPENCODE_ST0_RIC == null) process.env.OPENCODE_ST0_RIC = "0";
  // Surface create cap: multi-snap thrash canvas×8–13 vs chrome×1.
  // CAP=1 killed fullGate (2d+webgl need ≥2 canvases). CAP=2 A/B n20 (2026-07-16):
  // canvas→2 but fullN=0 lmN=1 vs CAP=0 fullN~3/20 lmN~9 — reuse poisons surface
  // fingerprint content. Default OFF. Research only: OPENCODE_SURFACE_CREATE_CAP=2.
  if (process.env.OPENCODE_SURFACE_CREATE_CAP == null)
    process.env.OPENCODE_SURFACE_CREATE_CAP = "0";
  if (process.env.OPENCODE_BSC_BLANK_FAIL == null)
    process.env.OPENCODE_BSC_BLANK_FAIL = "0";
  if (process.env.OPENCODE_MINT_SURFACE_PRIME == null)
    process.env.OPENCODE_MINT_SURFACE_PRIME = "0";
  // fieldStart residual (2026-07-15): forceDate OFF + product multi-snap
  // produced best purecalc framing (prev=45–50, fieldStart=41–46; one layout hit).
  // Default forceDate OFF on purecalc mint path (opt-in OPENCODE_DATE_FORCE_NEW=1).
  if (process.env.OPENCODE_DATE_FORCE_NEW == null)
    process.env.OPENCODE_DATE_FORCE_NEW = "0";
  // env_vector residual: purecalc Date.now×33–34 vs chrome cold ×10.
  // Soft-cap + 1ms coalesce cuts distinct timestamps sealed into prev-field
  // without freezing the clock (freeze worsened fieldStart).
  if (process.env.OPENCODE_DATE_NOW_CAP == null)
    process.env.OPENCODE_DATE_NOW_CAP = "12";
  // THROTTLE_MS=0 → after CAP always re-return last (strong coalesce).
  // =1 was sub-ms only; BG Date.now thrash often spaced >1ms so cap was weak.
  if (process.env.OPENCODE_DATE_NOW_THROTTLE_MS == null)
    process.env.OPENCODE_DATE_NOW_THROTTLE_MS = "0";
  // Do NOT default MAX_EARLY=1 — live datecap_n40: all r52 null / no fieldStart
  // (chrome cold keeps ≤2 early iframes; MAX_EARLY=1 kills R52 marker path).
  // Research only: OPENCODE_BLOCK_MID_MAX_EARLY=1.
  // Prefer product multi-snap for framing when reverse band not forced.
  // OPENCODE_MINT_REVERSE_BAND=1 still opts into chrome reverse band 100,180.
  const reverse =
    process.env.OPENCODE_MINT_REVERSE_BAND === "1" ||
    process.env.OPENCODE_MINT_REVERSE_BAND === "true";
  if (reverse) {
    if (process.env.OPENCODE_MINT_SNAP_OFFSETS == null)
      process.env.OPENCODE_MINT_SNAP_OFFSETS = "100,180";
    if (process.env.BOTGUARD_COLLECT_MS == null)
      process.env.BOTGUARD_COLLECT_MS = "600";
  } else {
    // LIVE 2026-07-16:
    //   prev_hunt_focus: s160_pad1 maxFs=48 lmN=2; multi 100–250 lmN=0
    //   layout_restore_live n20: s160_single fullN=1 lmN=1 maxFs=47;
    //     multi 150–180 / 160,180 → maxFs≤33 lmN=0 (multi thrash inflates prev)
    // Product default = single snap @160 + FIRST_SNAP. Multi is opt-in research.
    if (process.env.OPENCODE_MINT_SNAP_OFFSETS == null) {
      const late =
        process.env.OPENCODE_MINT_LATE_SNAPS === "1" ||
        process.env.OPENCODE_MINT_LATE_SNAPS === "true";
      const tight =
        process.env.OPENCODE_MINT_TIGHT_SNAPS === "1" ||
        process.env.OPENCODE_MINT_TIGHT_SNAPS === "true";
      const wide =
        process.env.OPENCODE_MINT_WIDE_SNAPS === "1" ||
        process.env.OPENCODE_MINT_WIDE_SNAPS === "true";
      const snap2 =
        process.env.OPENCODE_MINT_SNAP2 === "1" ||
        process.env.OPENCODE_MINT_SNAP2 === "true";
      const multi =
        process.env.OPENCODE_MINT_MULTI === "1" ||
        process.env.OPENCODE_MINT_MULTI === "true";
      process.env.OPENCODE_MINT_SNAP_OFFSETS = late
        ? "100,150,200,300,500,800,1200"
        : wide
          ? "140,150,160,170,180,190,200,220"
          : tight
            ? "150,160,170,180"
            : snap2
              ? "150,160"
              : multi
                ? "150,160,170"
                : // LIVE collect_window_ab: c500_s150 fullRate=0.17 body16lm;
                  // c500_s160 lmRate=0.25 (body often 14–15); c800 thrash.
                  "150";
    }
    if (process.env.BOTGUARD_COLLECT_MS == null)
      process.env.BOTGUARD_COLLECT_MS =
        process.env.OPENCODE_MINT_LATE_SNAPS === "1" ||
        process.env.OPENCODE_MINT_LATE_SNAPS === "true"
          ? "1200"
          : process.env.OPENCODE_MINT_WIDE_SNAPS === "1" ||
              process.env.OPENCODE_MINT_WIDE_SNAPS === "true"
            ? "900"
            : // LIVE body16_full_ab n15: c550/c600 fullN=2 body16p=2 meanPrev=49.6;
              // c500 fullN=0 (lm body 14); c800 thrash. Prefer 550.
              "550";
    // LIVE 2026-07-17 speed: FULL_HTML=0 minimal shell mean mint ~220ms vs
    // full1 ~650ms (jsdom parse 1.2MB). n20 mint+MI TL=20/20 under s150/c550.
    // Opt-in OPENCODE_MINT_FULL_HTML=1 for host-digest research only.
    if (process.env.OPENCODE_MINT_FULL_HTML == null)
      process.env.OPENCODE_MINT_FULL_HTML = "0";
    // LIVE: multi thrash kills layout (product_150_180 lmN=0). Default off.
    // Opt-in: OPENCODE_MINT_MULTI=1 (also expands SNAP if unset).
    if (process.env.OPENCODE_MINT_MULTI == null)
      process.env.OPENCODE_MINT_MULTI = "0";
    if (process.env.OPENCODE_MINT_ALL_CANDIDATES == null)
      process.env.OPENCODE_MINT_ALL_CANDIDATES =
        process.env.OPENCODE_MINT_MULTI === "1" ? "1" : "0";
    if (process.env.OPENCODE_MINT_FIRST_SNAP_ONLY == null)
      process.env.OPENCODE_MINT_FIRST_SNAP_ONLY =
        process.env.OPENCODE_MINT_MULTI === "1" ? "0" : "1";
    // SURFACE_CREATE_CAP default OFF — CAP=2 A/B worsened fieldStart (fs=6).
    // Research only when multi thrash proven and CAP does not kill mid.
  }
}

export async function mintPureCalcToken(pack) {
  if (!pack?.html && !pack?.interpreter) {
    throw new Error("mintPureCalcToken: html or interpreter required");
  }

  // Content residual path defaults (TAGNAME/mid/timer/reverse band).
  // Call even when login scripts skip protocolLoginZero bootstrap.
  applyPureCalcEnvDefaults();

  // In-VM afterR52 PRNG grow is OFF by default (length-only; MI still uicd).
  // Opt-in: pack.invm===true or OPENCODE_PURECALC_INVM=1. Post-mint XOR OFF.
  // Prefer invm=false for content residual (fieldStart/prev); length grow is
  // orthogonal and historically co-moved with cw thrash.
  const invm =
    pack.invm === true ||
    process.env.OPENCODE_PURECALC_INVM === "1" ||
    process.env.OPENCODE_PURECALC_INVM === "true";
  const postExpand =
    pack.expand === true ||
    process.env.OPENCODE_PURECALC_POST_EXPAND === "1";

  const bgPack =
    pack.interpreter && pack.program
      ? {
          interpreter: pack.interpreter,
          program: pack.program,
          globalName: pack.globalName || "botguard",
          view: pack.view,
        }
      : extractBotguardPack(pack.html);

  const mintPack = {
    ...bgPack,
    pageUrl: pack.pageUrl || "https://accounts.google.com/v3/signin/identifier",
    email: pack.email || "",
    html: pack.html,
    cookie: pack.cookie,
    jar: pack.jar,
    // botguardMint installs in-VM grow when this flag is set
    pureCalcInVmGrow: invm,
    pureCalcTargetAfter:
      pack.targetAfterR52 || CHROME_AFTER_R52_TARGET,
  };

  const mint = await mintBotguardToken(mintPack);
  if (!mint.bang || !mint.token?.startsWith("!")) {
    return {
      token: null,
      tokenRaw: null,
      tokenCandidates: [],
      engine: "purecalc",
      bang: false,
      expanded: false,
      invm: !!invm,
      framing: null,
      framingRaw: null,
      meta: { err: "mint failed", attempts: mint.attempts || mint.diagnostic },
    };
  }

  const rawCands = Array.isArray(mint.tokenCandidates)
    ? mint.tokenCandidates
    : [mint.token];
  // Prefer chrome-band tokens first
  const ranked =
    Array.isArray(mint.rankedCandidates) && mint.rankedCandidates.length
      ? mint.rankedCandidates
      : rankBgTokenCandidates(
          rawCands,
          Number(process.env.OPENCODE_MINT_CANDIDATE_LIMIT || 8)
        );

  // Sort for criterion-2 fullGate, not layout alone.
  // Live residual (2026-07-15 strongdate): layout hits often mid=false
  // (mid8=cd000630… vs chrome cd000670…). Prefer layout+mid together;
  // mid+high fieldStart (near-miss) over layout-without-mid.
  const scored = ranked
    .map((r) => {
      const fr = pureCalcFramingReport(r.token);
      return { ...r, framing: fr };
    })
    .sort((a, b) => {
      const full = (f) =>
        !!(
          f.chromeFieldLayout &&
          f.prevInBand &&
          f.bodyInBand &&
          f.midEqChromePrefix
        );
      const af = full(a.framing) ? 0 : 1;
      const bf = full(b.framing) ? 0 : 1;
      if (af !== bf) return af - bf;
      // layout + mid (partial fullGate) beats layout without mid
      const alm =
        a.framing.chromeFieldLayout && a.framing.midEqChromePrefix ? 0 : 1;
      const blm =
        b.framing.chromeFieldLayout && b.framing.midEqChromePrefix ? 0 : 1;
      if (alm !== blm) return alm - blm;
      // mid-true near fieldStart≥44 beats layout-without-mid (wrong mid content)
      const aNear =
        a.framing.midEqChromePrefix &&
        a.framing.fieldStart != null &&
        a.framing.fieldStart >= 44
          ? 0
          : 1;
      const bNear =
        b.framing.midEqChromePrefix &&
        b.framing.fieldStart != null &&
        b.framing.fieldStart >= 44
          ? 0
          : 1;
      if (aNear !== bNear) return aNear - bNear;
      const al =
        a.framing.chromeFieldLayout || a.framing.chromeColdFraming ? 0 : 1;
      const bl =
        b.framing.chromeFieldLayout || b.framing.chromeColdFraming ? 0 : 1;
      if (al !== bl) return al - bl;
      // Prefer higher fieldStart when both miss layout (closer to 48)
      const afs = a.framing.fieldStart;
      const bfs = b.framing.fieldStart;
      if (afs != null && bfs != null && afs !== bfs) {
        const da = Math.abs(afs - 48);
        const db = Math.abs(bfs - 48);
        if (da !== db) return da - db;
      }
      // Prefer mid shared prefix over mid-broken tokens
      const am = a.framing.midEqChromePrefix ? 0 : 1;
      const bm = b.framing.midEqChromePrefix ? 0 : 1;
      if (am !== bm) return am - bm;
      // layout+mid: prefer body in chrome band (fullGate residual body=14→16+)
      // dual hits often body=15 (one under band) — among lm, higher body first.
      const almBody =
        a.framing.chromeFieldLayout && a.framing.midEqChromePrefix
          ? a.framing.bodyInBand
            ? 0
            : 1
          : 2;
      const blmBody =
        b.framing.chromeFieldLayout && b.framing.midEqChromePrefix
          ? b.framing.bodyInBand
            ? 0
            : 1
          : 2;
      if (almBody !== blmBody) return almBody - blmBody;
      // Among layout+mid (or fullGate): prefer bodyLen closer to chrome cold ~30
      const aLm =
        a.framing.chromeFieldLayout && a.framing.midEqChromePrefix;
      const bLm =
        b.framing.chromeFieldLayout && b.framing.midEqChromePrefix;
      if (aLm && bLm) {
        const ab = a.framing.r52?.bodyLen ?? 0;
        const bb = b.framing.r52?.bodyLen ?? 0;
        if (ab !== bb) {
          // Prefer ≥16 (fullGate), then closer to 30 without going past 48
          const as =
            ab >= 16 && ab <= 48
              ? 1000 - Math.abs(ab - 30)
              : ab;
          const bs =
            bb >= 16 && bb <= 48
              ? 1000 - Math.abs(bb - 30)
              : bb;
          if (as !== bs) return bs - as;
        }
      }
      const ap =
        a.framing.prevInBand && a.framing.bodyInBand
          ? 0
          : a.framing.prevInBand || a.framing.bodyInBand
            ? 1
            : 2;
      const bp =
        b.framing.prevInBand && b.framing.bodyInBand
          ? 0
          : b.framing.prevInBand || b.framing.bodyInBand
            ? 1
            : 2;
      if (ap !== bp) return ap - bp;
      const ac = a.framing.chromeBand ? 0 : 1;
      const bc = b.framing.chromeBand ? 0 : 1;
      if (ac !== bc) return ac - bc;
      return (a.score || 0) - (b.score || 0);
    });

  let token = scored[0]?.token || mint.token;
  let framing = pureCalcFramingReport(token);
  const framingRaw = framing; // primary is already in-VM grown when invm on
  let expanded = false;
  let expandMeta = null;

  // Optional post-mint residual only if still compact and explicitly enabled
  if (
    postExpand &&
    framing.afterR52Bytes != null &&
    framing.afterR52Bytes < CHROME_AFTER_R52_MIN
  ) {
    expandMeta = expandBangToChromeBand(token, {
      targetAfterR52: pack.targetAfterR52 || CHROME_AFTER_R52_TARGET,
    });
    if (expandMeta.expanded && expandMeta.token?.startsWith("!")) {
      token = expandMeta.token;
      expanded = true;
      framing = pureCalcFramingReport(token);
    }
  }

  const cands = [];
  const seen = new Set();
  const push = (t) => {
    if (t?.startsWith("!") && !seen.has(t)) {
      seen.add(t);
      cands.push(t);
    }
  };
  push(token);
  for (const c of scored.slice(0, 8)) push(c.token);

  return {
    token,
    tokenRaw: token, // primary seal IS the mint output (in-VM grown)
    tokenCandidates: cands,
    rankedCandidates: rankBgTokenCandidates(cands, 8),
    engine: "purecalc",
    bang: true,
    expanded,
    invm: !!invm,
    framing,
    framingRaw,
    // Top-level for residual scripts (also mirrored under meta)
    envVector: mint.envVector || null,
    meta: {
      loadVia: mint.loadVia,
      invmGrow: mint.pureCalcGrowN ?? null,
      expand: expandMeta
        ? {
            expanded: expandMeta.expanded,
            mintStreamLen: expandMeta.mintStreamLen,
            expandedStreamLen: expandMeta.expandedStreamLen,
          }
        : null,
      r52: decodeR52(token),
      // Host probe counts when OPENCODE_ENV_VECTOR=1 (fieldStart residual)
      envVector: mint.envVector || null,
    },
  };
}

/**
 * Mint from identifier HTML (convenience).
 */
export async function mintPureCalcFromHtml(html, pageUrl, opts = {}) {
  return mintPureCalcToken({
    html,
    pageUrl,
    email: opts.email,
    cookie: opts.cookie,
    jar: opts.jar,
    expand: opts.expand,
    targetAfterR52: opts.targetAfterR52,
  });
}
