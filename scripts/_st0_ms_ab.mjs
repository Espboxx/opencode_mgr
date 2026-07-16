/**
 * A/B: OPENCODE_ST0_MS=0|1|2 vs product baseline.
 * Metrics: meanPrev, layoutN, fullN, sessTLRate, st0 count (ENV_VECTOR).
 * OPENCODE_SCRATCH, OPENCODE_MINT_N (default 20)
 */
import { writeFileSync, readFileSync, mkdirSync, appendFileSync } from "node:fs";
import {
  CookieJar,
  resolveProxy,
  installProxy,
  jarFetch,
  absUrl,
  batchUrl,
  batchBody,
  googleBatch,
  ensureNetworkDispatcher,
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
import { OPENAUTH, RPC } from "../src/env.js";
import {
  assertMiAcceptsToken,
  buildMi613eParams,
} from "../src/protocolLoginZero.js";
import { parseAccounts } from "../src/accountParser.js";

const S =
  process.env.OPENCODE_SCRATCH ||
  "C:/Users/93715/AppData/Local/Temp/grok-goal-b9b0100aac1e/implementer";
mkdirSync(S, { recursive: true });
const N = Number(process.env.OPENCODE_MINT_N || 20);
const LOG = S + "/st0_ms_ab.log";
const OUT = S + "/st0_ms_ab.json";
const accs = parseAccounts(readFileSync("测试账号.txt", "utf8"));
installProxy(resolveProxy());
await ensureNetworkDispatcher();

const ARMS = (process.env.OPENCODE_ARMS || "st0_0,st0_1,st0_ric")
  .split(",")
  .map((s) => s.trim());

function log(x) {
  const s = typeof x === "string" ? x : JSON.stringify(x);
  console.log(s);
  appendFileSync(LOG, s + "\n");
}

function applyProduct(arm) {
  process.env.OPENCODE_MINT_PARALLEL = "1";
  process.env.OPENCODE_ST0_RIC = "0";
  process.env.OPENCODE_ST0_MS = "0";
  process.env.OPENCODE_MINT_HOST_PAD = "0";
  process.env.OPENCODE_TAGNAME_CAP = "0";
  process.env.OPENCODE_BLOCK_MID_IFRAME = "1";
  process.env.OPENCODE_DATE_FORCE_NEW = "0";
  process.env.OPENCODE_DATE_NOW_CAP = "12";
  process.env.OPENCODE_DATE_NOW_THROTTLE_MS = "0";
  process.env.OPENCODE_MINT_FULL_HTML = "1";
  process.env.OPENCODE_MINT_LAYOUT_EMIT = "0";
  process.env.OPENCODE_ENV_VECTOR = "1";
  applyPureCalcEnvDefaults();
  process.env.OPENCODE_MINT_SNAP_OFFSETS = "150";
  process.env.BOTGUARD_COLLECT_MS = "550";
  process.env.OPENCODE_MINT_MULTI = "0";
  process.env.OPENCODE_MINT_ALL_CANDIDATES = "0";
  process.env.OPENCODE_MINT_FIRST_SNAP_ONLY = "1";
  process.env.OPENCODE_MINT_COLLECT_PAD = "1";
  process.env.OPENCODE_MINT_TIMER_PAD = "0";

  if (arm === "st0_0" || arm === "base") {
    process.env.OPENCODE_ST0_MS = "0";
    process.env.OPENCODE_ST0_RIC = "0";
  } else if (arm === "st0_1") {
    process.env.OPENCODE_ST0_MS = "1";
    process.env.OPENCODE_ST0_RIC = "0";
  } else if (arm === "st0_2") {
    process.env.OPENCODE_ST0_MS = "2";
    process.env.OPENCODE_ST0_RIC = "0";
  } else if (arm === "st0_ric") {
    process.env.OPENCODE_ST0_MS = "0";
    process.env.OPENCODE_ST0_RIC = "1";
  }
}

async function open() {
  const jar = new CookieJar();
  const f = (url, opts) => jarFetch(jar, url, { ...opts, retries: 1 });
  const auth =
    OPENAUTH.authorizeBase + "s0" + Math.random().toString(36).slice(2);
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

async function mi(jar, tok, wiz, pageUrl, email) {
  const p = buildMi613eParams({ email, bgToken: tok, wiz });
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
  return assertMiAcceptsToken(await res.text());
}

function isFull(d) {
  return !!(
    d.chromeFieldLayout &&
    d.prevInBand &&
    d.bodyInBand &&
    d.midEqChromePrefix
  );
}

async function runArm(arm) {
  applyProduct(arm);
  let bangN = 0;
  let sessTL = 0;
  let fullN = 0;
  let lmN = 0;
  let sumPrev = 0;
  let sumOv = 0;
  let sumSt0 = 0;
  let st0N = 0;
  const rows = [];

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
      if (!mint.bang || !mint.token?.startsWith("!")) continue;
      bangN++;
      const env = mint.meta?.envVector?.counts || mint.meta?.envVector || {};
      const st0 = env["setTimeout.0"] ?? env["setTimeout.1"] ?? null;
      const st0Zero = env["setTimeout.0"] ?? 0;
      const st0One = env["setTimeout.1"] ?? 0;
      if (st0Zero != null) {
        sumSt0 += st0Zero;
        st0N++;
      }
      const d = decodeBangToken(mint.token);
      const prev = d.r52?.prev ?? 0;
      const ov = prev - 43;
      sumPrev += prev;
      sumOv += ov;
      const full = isFull(d);
      const lm = !!(d.chromeFieldLayout && d.midEqChromePrefix);
      if (full) fullN++;
      if (lm) lmN++;

      let TL = false;
      if (d.midEqChromePrefix && (d.r52?.bodyLen ?? 0) >= 12) {
        const accept = await mi(
          sess.jar,
          mint.token,
          sess.wiz,
          sess.pageUrl,
          email
        );
        TL = !!accept.TL;
      }
      if (TL) sessTL++;

      const row = {
        arm,
        i,
        TL,
        fs: d.fieldStart,
        prev,
        ov,
        body: d.r52?.bodyLen,
        mid: d.midEqChromePrefix,
        layout: d.chromeFieldLayout,
        full,
        lm,
        st0: st0Zero,
        st1: st0One,
        rAF: env.rAF,
      };
      rows.push(row);
      if (i % 5 === 0 || !TL) log(row);
    } catch (e) {
      log({ arm, i, err: e.message?.slice(0, 100) });
    }
  }

  const summary = {
    arm,
    knobs: {
      ST0_MS: process.env.OPENCODE_ST0_MS,
      ST0_RIC: process.env.OPENCODE_ST0_RIC,
      SNAP: process.env.OPENCODE_MINT_SNAP_OFFSETS,
      COLLECT: process.env.BOTGUARD_COLLECT_MS,
    },
    bangN,
    n: N,
    sessTL,
    sessTLRate: bangN ? sessTL / bangN : 0,
    fullN,
    lmN,
    fullRate: bangN ? fullN / bangN : 0,
    lmRate: bangN ? lmN / bangN : 0,
    meanPrev: bangN ? sumPrev / bangN : null,
    meanOv: bangN ? sumOv / bangN : null,
    meanSt0: st0N ? sumSt0 / st0N : null,
  };
  log("ARM " + JSON.stringify(summary));
  return { summary, rows };
}

writeFileSync(LOG, "");
const t0 = Date.now();
const results = [];
const allRows = [];
for (const arm of ARMS) {
  log({ start: arm, n: N });
  const { summary, rows } = await runArm(arm);
  results.push(summary);
  allRows.push(...rows);
  writeFileSync(
    OUT,
    JSON.stringify(
      {
        ms: Date.now() - t0,
        arms: results,
        bestTl: [...results].sort((a, b) => b.sessTLRate - a.sessTLRate)[0],
        bestFull: [...results].sort((a, b) => b.fullN - a.fullN)[0],
        rows: allRows,
      },
      null,
      2
    )
  );
}

const out = {
  ms: Date.now() - t0,
  arms: results,
  bestTl: [...results].sort((a, b) => b.sessTLRate - a.sessTLRate)[0],
  bestFull: [...results].sort((a, b) => b.fullN - a.fullN)[0],
  rows: allRows,
};
writeFileSync(OUT, JSON.stringify(out, null, 2));
log(
  "DONE " +
    JSON.stringify(
      results.map((r) => ({
        arm: r.arm,
        tl: r.sessTLRate,
        full: r.fullN,
        lm: r.lmN,
        meanPrev: r.meanPrev,
        meanSt0: r.meanSt0,
      }))
    )
);
