/**
 * Pure-calc mint → MI613e accept check. No Chromium.
 * Evidence for pure-calc goal verification.
 *
 * OPENCODE_SCRATCH — output dir (default research/zero_probe)
 * OPENCODE_MINT_N  — mint/MI tries (default 3)
 */
import { writeFileSync, readFileSync, mkdirSync } from "node:fs";
import {
  CookieJar,
  resolveProxy,
  installProxy,
  jarFetch,
  absUrl,
  batchUrl,
  batchBody,
  googleBatch,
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
import { decodeBangToken, scoreChromeLikeFraming } from "../src/bgTokenCodec.js";
import { OPENAUTH, RPC } from "../src/env.js";
import {
  assertMiAcceptsToken,
  buildMi613eParams,
} from "../src/protocolLoginZero.js";
import { parseAccounts } from "../src/accountParser.js";

const S =
  process.env.OPENCODE_SCRATCH ||
  "C:/Users/93715/AppData/Local/Temp/grok-goal-209c03a2b634/implementer";
mkdirSync(S, { recursive: true });
const N = Number(process.env.OPENCODE_MINT_N || 3);
const t0 = Date.now();
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());

// Shipped joint SNAP defaults (100–250 / 800). mintPureCalcToken also applies;
// set here so dual_framing_latest / purecalc_login.json knobs are explicit.
process.env.OPENCODE_MINT_PARALLEL = process.env.OPENCODE_MINT_PARALLEL || "1";
process.env.OPENCODE_ST0_RIC = process.env.OPENCODE_ST0_RIC || "0";
process.env.OPENCODE_MINT_TIMER_PAD = process.env.OPENCODE_MINT_TIMER_PAD || "1";
process.env.OPENCODE_MINT_MULTI = "1";
process.env.OPENCODE_MINT_ALL_CANDIDATES = "1";
applyPureCalcEnvDefaults();

// Prove no puppeteer import on purecalc path (comment text may mention it)
const pureSrc = readFileSync("src/bgPureCalcMint.js", "utf8");
if (
  /from\s+['"]puppeteer['"]/.test(pureSrc) ||
  /require\(\s*['"]puppeteer['"]\s*\)/.test(pureSrc)
) {
  throw new Error("purecalc mint must not import puppeteer");
}

async function open() {
  const jar = new CookieJar();
  const f = (url, opts) => jarFetch(jar, url, { ...opts, retries: 1 });
  const auth =
    OPENAUTH.authorizeBase + "pc" + Math.random().toString(36).slice(2);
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

async function mi(jar, tok, wiz, pageUrl) {
  const p = buildMi613eParams({ email: acc.email, bgToken: tok, wiz });
  const url = batchUrl({
    rpcids: RPC.email,
    sourcePath: RPC.sourceIdentifier,
    fSid: wiz.fSid,
    bl: wiz.bl,
    dsh: wiz.dsh,
    hl: "zh-CN",
  });
  const body = batchBody(RPC.email, p, wiz.at);
  const res = await googleBatch(jar, {
    url,
    dsh: wiz.dsh,
    body,
    referer: pageUrl,
  });
  const text = await res.text();
  return {
    status: res.status,
    accept: assertMiAcceptsToken(text),
    head: text.slice(0, 160).replace(/\s+/g, " "),
  };
}

const runs = [];
let anyTL = false;

for (let i = 0; i < N; i++) {
  const row = { i, ms: 0, err: null };
  const t1 = Date.now();
  try {
    const sess = await open();
    const cookie =
      sess.jar.header(sess.pageUrl) ||
      sess.jar.header("https://accounts.google.com/") ||
      "";
    // Content residual path: invm length grow OFF by default (fieldStart/prev).
    // OPENCODE_PURECALC_INVM=1 re-enables chrome-band afterR52 grow.
    const wantInvm =
      process.env.OPENCODE_PURECALC_INVM === "1" ||
      process.env.OPENCODE_PURECALC_INVM === "true";
    const mint = await mintPureCalcToken({
      email: acc.email,
      html: sess.html,
      pageUrl: sess.pageUrl,
      cookie,
      jar: sess.jar,
      program: sess.pack.program,
      interpreter: sess.pack.interpreter,
      invm: wantInvm,
      expand: false,
    });
    const fr = mint.framing || {};
    row.mint = {
      engine: mint.engine,
      bang: mint.bang,
      invm: mint.invm,
      expanded: mint.expanded,
      framing: mint.framing,
      framingRaw: mint.framingRaw,
      growN: mint.meta?.invmGrow,
      len: mint.token?.length,
      fieldStart: fr.fieldStart ?? fr.r52?.fieldStart,
      chromeFieldLayout: fr.chromeFieldLayout ?? fr.r52?.chromeFieldLayout,
      prev: fr.r52?.prev,
      bodyLen: fr.r52?.bodyLen,
      chromeColdFraming: fr.chromeColdFraming,
    };
    if (!mint.bang) {
      row.err = "no bang";
      runs.push(row);
      continue;
    }

    // Primary = in-VM chrome-band seal. Also try other candidates.
    const cands = [];
    const seen = new Set();
    for (const t of [mint.token, ...(mint.tokenCandidates || [])]) {
      if (t?.startsWith("!") && !seen.has(t)) {
        seen.add(t);
        cands.push(t);
      }
    }
    const ranked = rankBgTokenCandidates(cands, 6);
    row.candidates = ranked.map((c) => {
      const d = decodeBangToken(c.token);
      return {
        score: c.score,
        len: c.token.length,
        r52: c.r52,
        after: d.afterR52Bytes,
        mid: d.midEqChromePrefix,
        chromeBand: (d.afterR52Bytes || 0) >= 1600,
      };
    });

    // Match mintPureCalcToken: fullGate > layout+mid > near(mid∧fs≥44) > layout
    ranked.sort((a, b) => {
      const da = decodeBangToken(a.token);
      const db = decodeBangToken(b.token);
      const full = (d) =>
        !!(
          d.chromeFieldLayout &&
          d.prevInBand &&
          d.bodyInBand &&
          d.midEqChromePrefix
        );
      const af = full(da) ? 0 : 1;
      const bf = full(db) ? 0 : 1;
      if (af !== bf) return af - bf;
      const alm =
        da.chromeFieldLayout && da.midEqChromePrefix ? 0 : 1;
      const blm =
        db.chromeFieldLayout && db.midEqChromePrefix ? 0 : 1;
      if (alm !== blm) return alm - blm;
      const aNear =
        da.midEqChromePrefix &&
        da.fieldStart != null &&
        da.fieldStart >= 44
          ? 0
          : 1;
      const bNear =
        db.midEqChromePrefix &&
        db.fieldStart != null &&
        db.fieldStart >= 44
          ? 0
          : 1;
      if (aNear !== bNear) return aNear - bNear;
      const la = da.chromeFieldLayout || da.chromeColdFraming ? 0 : 1;
      const lb = db.chromeFieldLayout || db.chromeColdFraming ? 0 : 1;
      if (la !== lb) return la - lb;
      const dafs = Math.abs((da.fieldStart ?? 0) - 48);
      const dbfs = Math.abs((db.fieldStart ?? 0) - 48);
      if (dafs !== dbfs) return dafs - dbfs;
      const ap = da.prevInBand && da.bodyInBand ? 0 : 1;
      const bp = db.prevInBand && db.bodyInBand ? 0 : 1;
      if (ap !== bp) return ap - bp;
      return (a.score || 0) - (b.score || 0);
    });

    // Prefer fullGate/layout cands first (already sorted); try top-N only
    // to avoid thrashing session with thrash-body snaps.
    const miTop = Number(process.env.OPENCODE_MI_TOP || 5);
    for (const c of ranked.slice(0, miTop)) {
      const d = decodeBangToken(c.token);
      const bl = d.r52?.bodyLen ?? 0;
      const full = !!(
        d.chromeFieldLayout &&
        d.prevInBand &&
        d.bodyInBand &&
        d.midEqChromePrefix
      );
      // Skip obvious thrash (tiny body without layout, or mid swallow)
      if (!d.midEqChromePrefix) continue;
      if (!full && bl < 15 && d.r52?.marker !== "6801077e004c") continue;
      const miRes = await mi(sess.jar, c.token, sess.wiz, sess.pageUrl);
      row.mi = miRes;
      row.usedLen = c.token.length;
      row.usedAfter = d.afterR52Bytes;
      row.usedMid = d.midEqChromePrefix;
      row.usedChromeBand = (d.afterR52Bytes || 0) >= 1600;
      row.usedR52 = d.r52;
      row.usedScore = scoreChromeLikeFraming(c.token);
      row.usedToken = c.token;
      row.usedFull = full;
      row.usedLayout = d.chromeFieldLayout;
      if (miRes.accept?.TL) {
        anyTL = true;
        row.TL = true;
        row.tlValue = miRes.accept.tlValue;
        row.joint = full;
        break;
      }
    }
  } catch (e) {
    row.err = e.message || String(e);
  }
  // Best framing among candidates (dual step-6 metric), not only primary snap.
  let bestFs = row.mint?.fieldStart;
  let bestLayout = !!row.mint?.chromeFieldLayout;
  let bestFull = false;
  let bestBody = row.mint?.bodyLen;
  let bestPrev = row.mint?.prev;
  let bestMid = !!row.mint?.framing?.midEqChromePrefix;
  try {
    for (const c of ranked) {
      const d = decodeBangToken(c.token);
      const full = !!(
        d.chromeFieldLayout &&
        d.prevInBand &&
        d.bodyInBand &&
        d.midEqChromePrefix
      );
      const lm = !!(d.chromeFieldLayout && d.midEqChromePrefix);
      const score =
        (full ? 1000 : 0) +
        (lm ? 100 : 0) +
        (d.midEqChromePrefix ? 10 : 0) +
        (d.fieldStart ?? 0);
      const cur =
        (bestFull ? 1000 : 0) +
        (bestLayout && bestMid ? 100 : 0) +
        (bestMid ? 10 : 0) +
        (bestFs ?? 0);
      if (score > cur) {
        bestFs = d.fieldStart;
        bestLayout = !!d.chromeFieldLayout;
        bestFull = full;
        bestBody = d.r52?.bodyLen;
        bestPrev = d.r52?.prev;
        bestMid = !!d.midEqChromePrefix;
      }
    }
  } catch {
    /* ignore */
  }
  row.best = {
    fieldStart: bestFs,
    chromeFieldLayout: bestLayout,
    full: bestFull,
    bodyLen: bestBody,
    prev: bestPrev,
    mid: bestMid,
  };

  row.ms = Date.now() - t1;
  runs.push(row);
  console.log(
    JSON.stringify({
      i,
      ms: row.ms,
      bang: row.mint?.bang,
      expanded: row.mint?.expanded,
      after: row.mint?.framing?.afterR52Bytes,
      rawAfter: row.mint?.framingRaw?.afterR52Bytes,
      mid: row.best?.mid ?? row.mint?.framing?.midEqChromePrefix,
      fieldStart: row.best?.fieldStart ?? row.mint?.fieldStart,
      chromeFieldLayout: row.best?.chromeFieldLayout ?? row.mint?.chromeFieldLayout,
      prev: row.best?.prev ?? row.mint?.prev,
      bodyLen: row.best?.bodyLen ?? row.mint?.bodyLen,
      full: row.best?.full ?? false,
      chromeColdFraming: row.mint?.chromeColdFraming,
      TL: row.mi?.accept?.TL ?? null,
      uicd: row.mi?.accept?.uicd ?? null,
      err: row.err,
    })
  );
  // Default: continue full N so dual step-6 / layout_any is measured (not only first TL).
  // Opt-in early stop: OPENCODE_MINT_EARLY_TL=1 (hunt latency).
  const earlyTl =
    process.env.OPENCODE_MINT_EARLY_TL === "1" ||
    process.env.OPENCODE_MINT_EARLY_TL === "true";
  if (anyTL && earlyTl) break;
}

const out = {
  ms: Date.now() - t0,
  email: acc.email,
  mode: "purecalc",
  chromium: false,
  puppeteerInPureCalc: pureSrc.includes("puppeteer"),
  anyTL,
  layoutN: runs.filter((r) => r.best?.chromeFieldLayout).length,
  fullN: runs.filter((r) => r.best?.full).length,
  chromeFieldLayout_any: runs.some((r) => r.best?.chromeFieldLayout),
  fullGate_any: runs.some((r) => r.best?.full),
  knobs: {
    SNAP: process.env.OPENCODE_MINT_SNAP_OFFSETS,
    COLLECT: process.env.BOTGUARD_COLLECT_MS,
    COLLECT_PAD: process.env.OPENCODE_MINT_COLLECT_PAD,
  },
  runs,
};
writeFileSync(S + "/purecalc_login.json", JSON.stringify(out, null, 2));
// Do NOT overwrite purecalc_mint_mi joint proof — write separate accept artifact.
writeFileSync(S + "/purecalc_mint_accept.json", JSON.stringify(out, null, 2));
// also struct of last successful mint framing
const last = runs.filter((r) => r.mint?.framing).pop();
if (last?.mint?.framing) {
  const d = last.usedToken
    ? decodeBangToken(last.usedToken)
    : last.mint.framing;
  writeFileSync(
    S + "/purecalc_token_struct.json",
    JSON.stringify(
      {
        framing: last.mint.framing,
        framingRaw: last.mint.framingRaw,
        expanded: last.mint.expanded,
        fieldStart: last.mint.fieldStart,
        chromeFieldLayout: last.mint.chromeFieldLayout,
        chromeColdFraming: last.mint.chromeColdFraming,
        usedR52: last.usedR52,
        decode: d,
        mi: last.mi?.accept || null,
      },
      null,
      2
    )
  );
}
console.log(
  JSON.stringify(
    {
      ms: out.ms,
      anyTL,
      runs: runs.length,
      lastAfter: last?.mint?.framing?.afterR52Bytes,
      lastMid: last?.mint?.framing?.midEqChromePrefix,
      wrote: S + "/purecalc_login.json",
    },
    null,
    2
  )
);
