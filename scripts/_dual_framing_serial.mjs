/**
 * Verification step 6: dual purecalc mints under same config.
 * bothLayoutMid = two runs with chromeFieldLayout∧mid on primary.
 * PARALLEL=1 serial. Honest SCRATCH dual_framing_check.json.
 */
import { writeFileSync, readFileSync, mkdirSync } from "node:fs";
import {
  CookieJar,
  resolveProxy,
  installProxy,
  jarFetch,
  absUrl,
} from "../src/httpJar.js";
import {
  extractBotguardPack,
  extractWizContext,
  rankBgTokenCandidates,
} from "../src/botguardMint.js";
import {
  mintPureCalcToken,
  applyPureCalcEnvDefaults,
} from "../src/bgPureCalcMint.js";
import { decodeBangToken } from "../src/bgTokenCodec.js";
import { OPENAUTH } from "../src/env.js";
import { parseAccounts } from "../src/accountParser.js";

const S =
  process.env.OPENCODE_SCRATCH ||
  "C:/Users/93715/AppData/Local/Temp/grok-goal-ffe91a76823c/implementer";
mkdirSync(S, { recursive: true });
const N = Number(process.env.OPENCODE_MINT_N || 60);
const t0 = Date.now();
const accs = parseAccounts(readFileSync("测试账号.txt", "utf8"));
installProxy(resolveProxy());

process.env.OPENCODE_MINT_PARALLEL = "1";
process.env.OPENCODE_ST0_RIC = process.env.OPENCODE_ST0_RIC || "0";
process.env.OPENCODE_MINT_HOST_PAD = "0";
// Do NOT force COLLECT_PAD=0 — product default is 1 (applyPureCalcEnvDefaults).
// Explicit OPENCODE_MINT_COLLECT_PAD from caller wins; else apply sets "1".
// Product default TIMER_PAD=0 (applyPureCalcEnvDefaults). Caller may set =1.
process.env.OPENCODE_TAGNAME_CAP = "0";
process.env.OPENCODE_BLOCK_MID_IFRAME = "1";
process.env.OPENCODE_DATE_FORCE_NEW = "0";
process.env.OPENCODE_DATE_NOW_CAP = "12";
process.env.OPENCODE_DATE_NOW_THROTTLE_MS = "0";
process.env.OPENCODE_MINT_FULL_HTML = "1";
process.env.OPENCODE_MINT_EARLY_F = "0";
process.env.OPENCODE_MINT_LAYOUT_EMIT = "0";
// Defaults from applyPureCalcEnvDefaults (LIVE product: SNAP=160 single / PAD=1).
// Do NOT force MULTI=1 — multi thrash collapses layout (layout_restore_live n20).
// Caller may set OPENCODE_MINT_MULTI=1 for research multi arms.
applyPureCalcEnvDefaults();

async function open() {
  const jar = new CookieJar();
  const f = (url, opts) => jarFetch(jar, url, { ...opts, retries: 1 });
  const auth =
    OPENAUTH.authorizeBase + "du" + Math.random().toString(36).slice(2);
  let r = await f(auth);
  r = await f(OPENAUTH.googleAuthorize, { referer: auth });
  let loc = absUrl(OPENAUTH.googleAuthorize, r.headers.get("location"));
  r = await f(loc);
  loc = absUrl(loc, r.headers.get("location"));
  let pageUrl = loc;
  while (loc && r.status >= 300 && r.status < 400) {
    pageUrl = loc;
    r = await f(loc);
    const n = absUrl(loc, r.headers.get("location"));
    if (!n) break;
    loc = n;
  }
  const html = await r.text();
  pageUrl = loc || pageUrl;
  return {
    jar,
    html,
    pageUrl,
    wiz: extractWizContext(html, pageUrl),
    pack: extractBotguardPack(html),
  };
}

function isFull(d) {
  return !!(
    d.chromeFieldLayout &&
    d.prevInBand &&
    d.bodyInBand &&
    d.midEqChromePrefix
  );
}
function isLm(d) {
  return !!(d.chromeFieldLayout && d.midEqChromePrefix);
}

const lmHits = [];
const fullHits = [];
const runs = [];

for (let i = 0; i < N; i++) {
  const email = accs[i % accs.length].email;
  try {
    const sess = await open();
    const cookie =
      sess.jar.header(sess.pageUrl) ||
      sess.jar.header("https://accounts.google.com/") ||
      "";
    const mint = await mintPureCalcToken({
      email,
      html: sess.html,
      pageUrl: sess.pageUrl,
      cookie,
      jar: sess.jar,
      program: sess.pack.program,
      interpreter: sess.pack.interpreter,
      invm: false,
      expand: false,
    });
    if (!mint.bang) {
      runs.push({ i, err: "no bang" });
      continue;
    }
    const cands = [];
    const seen = new Set();
    for (const t of [mint.token, ...(mint.tokenCandidates || [])]) {
      if (t?.startsWith("!") && !seen.has(t)) {
        seen.add(t);
        cands.push(t);
      }
    }
    let best = null;
    for (const t of cands) {
      const d = decodeBangToken(t);
      const score =
        (isFull(d) ? 1000 : 0) +
        (isLm(d) ? 100 : 0) +
        (d.midEqChromePrefix ? 10 : 0) +
        (d.fieldStart ?? 0);
      if (!best || score > best.score) best = { score, d, token: t };
    }
    const d = best.d;
    const row = {
      i,
      fs: d.fieldStart,
      prev: d.r52?.prev,
      body: d.r52?.bodyLen,
      full: isFull(d),
      lm: isLm(d),
      mid8: d.mid5_48?.slice(0, 16),
      mid: d.midEqChromePrefix,
    };
    runs.push(row);
    if (row.lm) {
      lmHits.push(row);
      console.log("LM", JSON.stringify(row));
    }
    if (row.full) {
      fullHits.push(row);
      console.log("FULL", JSON.stringify(row));
    }
    if (!row.lm && i % 5 === 0) {
      console.log(JSON.stringify(row));
    }
    // Early-exit when bothLayoutMid proven (default). Full N for rate:
    // OPENCODE_DUAL_NO_EARLY=1 (step-6 product-stable reconfirm).
    const noEarly =
      process.env.OPENCODE_DUAL_NO_EARLY === "1" ||
      process.env.OPENCODE_DUAL_NO_EARLY === "true";
    if (!noEarly && lmHits.length >= 2) break;
  } catch (e) {
    runs.push({ i, err: e.message || String(e) });
    console.error("err", i, e.message);
  }
}

const out = {
  mode: "verification step 6 dual framing",
  parallel: false,
  bothLayoutMid: lmHits.length >= 2,
  bothFull: fullHits.length >= 2,
  n: runs.length,
  layoutMidN: lmHits.length,
  fullN: fullHits.length,
  lmHits,
  fullHits,
  anyTL: false,
  knobs: {
    SNAP: process.env.OPENCODE_MINT_SNAP_OFFSETS,
    COLLECT: process.env.BOTGUARD_COLLECT_MS,
    TIMER_PAD: process.env.OPENCODE_MINT_TIMER_PAD,
    ST0_RIC: process.env.OPENCODE_ST0_RIC,
    MAX_EARLY: process.env.OPENCODE_BLOCK_MID_MAX_EARLY || "2",
    COLLECT_PAD: process.env.OPENCODE_MINT_COLLECT_PAD,
    NO_EARLY:
      process.env.OPENCODE_DUAL_NO_EARLY === "1" ||
      process.env.OPENCODE_DUAL_NO_EARLY === "true",
  },
  ms: Date.now() - t0,
  note: "Serial dual framing. bothLayoutMid when ≥2 layout+mid hits in N mints. NO_EARLY=1 runs full N for rate.",
};
writeFileSync(S + "/dual_framing_check.json", JSON.stringify(out, null, 2));
writeFileSync(
  S + "/dual_framing_check.log",
  JSON.stringify(
    {
      bothLayoutMid: out.bothLayoutMid,
      bothFull: out.bothFull,
      lmN: out.layoutMidN,
      fullN: out.fullN,
      n: out.n,
      anyTL: false,
    },
    null,
    0
  ) + "\n"
);
console.log(
  "DONE",
  JSON.stringify({
    bothLayoutMid: out.bothLayoutMid,
    bothFull: out.bothFull,
    lmN: out.layoutMidN,
    fullN: out.fullN,
    n: out.n,
    ms: out.ms,
  })
);
