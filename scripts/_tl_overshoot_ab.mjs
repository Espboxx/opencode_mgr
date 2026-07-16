/**
 * LIVE A/B: reduce prev overshoot → raise single-session mint→MI TL.
 * Product baseline SNAP=150 COLLECT=550 TIMER_PAD=0 MULTI=0 COLLECT_PAD=1.
 * Metric: sessTLRate (any mid-chrome cand TL) + top1TLRate + full/lm rates.
 *
 * OPENCODE_SCRATCH, OPENCODE_MINT_N (default 40), OPENCODE_ARMS=comma list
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
const N = Number(process.env.OPENCODE_MINT_N || 40);
const LOG = S + "/tl_overshoot_ab.log";
const OUT = S + "/tl_overshoot_ab.json";
const accs = parseAccounts(readFileSync("测试账号.txt", "utf8"));
installProxy(resolveProxy());
await ensureNetworkDispatcher();

const ARM_DEFS = {
  // product baseline (verify n80 ~66%)
  prod: { SNAP: "150", COLLECT: "550", MULTI: "0", PAD: "1", TIMER: "0", DATE_CAP: "12" },
  // slightly earlier snap (chrome first async ~140)
  s140: { SNAP: "140", COLLECT: "550", MULTI: "0", PAD: "1", TIMER: "0", DATE_CAP: "12" },
  s145: { SNAP: "145", COLLECT: "550", MULTI: "0", PAD: "1", TIMER: "0", DATE_CAP: "12" },
  s155: { SNAP: "155", COLLECT: "550", MULTI: "0", PAD: "1", TIMER: "0", DATE_CAP: "12" },
  // shorter collect (less rAF thrash)
  c500: { SNAP: "150", COLLECT: "500", MULTI: "0", PAD: "1", TIMER: "0", DATE_CAP: "12" },
  c520: { SNAP: "150", COLLECT: "520", MULTI: "0", PAD: "1", TIMER: "0", DATE_CAP: "12" },
  // pad off (UA×3 fill may not help body content)
  pad0: { SNAP: "150", COLLECT: "550", MULTI: "0", PAD: "0", TIMER: "0", DATE_CAP: "12" },
  // tighter Date.now coalesce
  date8: { SNAP: "150", COLLECT: "550", MULTI: "0", PAD: "1", TIMER: "0", DATE_CAP: "8" },
  // snap2 tight (sessTL 0.76–0.9 earlier; layout risk)
  snap2: { SNAP: "150,160", COLLECT: "550", MULTI: "1", PAD: "1", TIMER: "0", DATE_CAP: "12" },
  // snap3 that hit 0.9 sessTL (layout collapsed)
  snap3: { SNAP: "145,150,155", COLLECT: "550", MULTI: "1", PAD: "1", TIMER: "0", DATE_CAP: "12" },
};

const want = (process.env.OPENCODE_ARMS || "prod,s140,s145,c500,pad0,date8")
  .split(",")
  .map((s) => s.trim())
  .filter((s) => ARM_DEFS[s]);

function log(line) {
  const s = typeof line === "string" ? line : JSON.stringify(line);
  console.log(s);
  appendFileSync(LOG, s + "\n");
}

function applyArm(def) {
  // clear then set so applyPureCalcEnvDefaults does not override explicit SNAP
  for (const k of Object.keys(process.env)) {
    if (k.startsWith("OPENCODE_MINT_") || k === "BOTGUARD_COLLECT_MS") {
      /* keep parallel etc below */
    }
  }
  process.env.OPENCODE_MINT_PARALLEL = "1";
  process.env.OPENCODE_ST0_RIC = "0";
  process.env.OPENCODE_MINT_HOST_PAD = "0";
  process.env.OPENCODE_TAGNAME_CAP = "0";
  process.env.OPENCODE_BLOCK_MID_IFRAME = "1";
  process.env.OPENCODE_DATE_FORCE_NEW = "0";
  process.env.OPENCODE_DATE_NOW_THROTTLE_MS = "0";
  process.env.OPENCODE_MINT_FULL_HTML = "1";
  process.env.OPENCODE_MINT_LAYOUT_EMIT = "0";
  process.env.OPENCODE_MINT_SURFACE_PRIME = "0";
  process.env.OPENCODE_ENV_VECTOR = "0";

  process.env.OPENCODE_MINT_SNAP_OFFSETS = def.SNAP;
  process.env.BOTGUARD_COLLECT_MS = def.COLLECT;
  process.env.OPENCODE_MINT_MULTI = def.MULTI;
  process.env.OPENCODE_MINT_ALL_CANDIDATES = def.MULTI === "1" ? "1" : "0";
  process.env.OPENCODE_MINT_FIRST_SNAP_ONLY = def.MULTI === "1" ? "0" : "1";
  process.env.OPENCODE_MINT_COLLECT_PAD = def.PAD;
  process.env.OPENCODE_MINT_TIMER_PAD = def.TIMER;
  process.env.OPENCODE_DATE_NOW_CAP = def.DATE_CAP;
  applyPureCalcEnvDefaults();
  // re-force arm knobs after defaults
  process.env.OPENCODE_MINT_SNAP_OFFSETS = def.SNAP;
  process.env.BOTGUARD_COLLECT_MS = def.COLLECT;
  process.env.OPENCODE_MINT_MULTI = def.MULTI;
  process.env.OPENCODE_MINT_ALL_CANDIDATES = def.MULTI === "1" ? "1" : "0";
  process.env.OPENCODE_MINT_FIRST_SNAP_ONLY = def.MULTI === "1" ? "0" : "1";
  process.env.OPENCODE_MINT_COLLECT_PAD = def.PAD;
  process.env.OPENCODE_MINT_TIMER_PAD = def.TIMER;
  process.env.OPENCODE_DATE_NOW_CAP = def.DATE_CAP;
}

async function open() {
  const jar = new CookieJar();
  const f = (url, opts) => jarFetch(jar, url, { ...opts, retries: 1 });
  const auth =
    OPENAUTH.authorizeBase + "os" + Math.random().toString(36).slice(2);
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

async function runArm(name, def) {
  applyArm(def);
  let bangN = 0;
  let sessTL = 0;
  let top1TL = 0;
  let fullN = 0;
  let lmN = 0;
  let sumOv = 0;
  let sumFs = 0;
  let sumBody = 0;
  let ov01 = 0;
  let ov01tl = 0;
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
      const cands = [mint.token, ...(mint.tokenCandidates || [])].filter((t) =>
        t?.startsWith("!")
      );
      const ranked = rankBgTokenCandidates(
        cands,
        Number(process.env.OPENCODE_MI_CANDIDATES || 6)
      );
      const decoded = ranked.map((c) => {
        const d = decodeBangToken(c.token);
        return {
          token: c.token,
          d,
          score: c.score,
          full: isFull(d),
          lm: !!(d.chromeFieldLayout && d.midEqChromePrefix),
        };
      });
      if (decoded.some((x) => x.full)) fullN++;
      if (decoded.some((x) => x.lm)) lmN++;

      // product-like order: full > lm > body>=20 mid > score
      decoded.sort((a, b) => {
        if (a.full !== b.full) return a.full ? -1 : 1;
        if (a.lm !== b.lm) return a.lm ? -1 : 1;
        const ab = (a.d.r52?.bodyLen ?? 0) >= 20 && a.d.midEqChromePrefix ? 0 : 1;
        const bb = (b.d.r52?.bodyLen ?? 0) >= 20 && b.d.midEqChromePrefix ? 0 : 1;
        if (ab !== bb) return ab - bb;
        return (a.score ?? 0) - (b.score ?? 0);
      });

      const top = decoded[0]?.d;
      const prev = top?.r52?.prev ?? 0;
      const ov = prev - 43;
      const fs = top?.fieldStart ?? 0;
      const body = top?.r52?.bodyLen ?? 0;
      sumOv += ov;
      sumFs += fs;
      sumBody += body;
      if (ov >= 0 && ov <= 1) ov01++;

      let sessHit = false;
      let top1Hit = false;
      const miTop = Number(process.env.OPENCODE_MI_TOP || 6);
      for (let ci = 0; ci < Math.min(miTop, decoded.length); ci++) {
        const c = decoded[ci];
        if (!c.d.midEqChromePrefix && !c.full) continue;
        const bl = c.d.r52?.bodyLen ?? 0;
        if (bl < 12 && !c.full) continue;
        const accept = await mi(
          sess.jar,
          c.token,
          sess.wiz,
          sess.pageUrl,
          email
        );
        if (accept.TL) {
          sessHit = true;
          if (ci === 0) top1Hit = true;
          if (ov >= 0 && ov <= 1) ov01tl++;
          break;
        }
      }
      if (sessHit) sessTL++;
      if (top1Hit) top1TL++;

      const row = {
        arm: name,
        i,
        sessTL: sessHit,
        top1TL: top1Hit,
        candN: decoded.length,
        fs,
        prev,
        ov,
        body,
        mid: !!top?.midEqChromePrefix,
        lm: !!decoded[0]?.lm,
        full: !!decoded[0]?.full,
      };
      rows.push(row);
      if (i % 10 === 0 || !sessHit) log(row);
    } catch (e) {
      log({ arm: name, i, err: e.message?.slice(0, 120) });
    }
  }

  const summary = {
    arm: name,
    knobs: def,
    bangN,
    n: N,
    sessTL,
    sessTLRate: bangN ? sessTL / bangN : 0,
    top1TL,
    top1TLRate: bangN ? top1TL / bangN : 0,
    fullN,
    lmN,
    fullRate: bangN ? fullN / bangN : 0,
    lmRate: bangN ? lmN / bangN : 0,
    meanOv: bangN ? sumOv / bangN : null,
    meanFs: bangN ? sumFs / bangN : null,
    meanBody: bangN ? sumBody / bangN : null,
    ov01,
    ov01tl,
    ov01tlRate: ov01 ? ov01tl / ov01 : null,
  };
  log("ARM " + JSON.stringify(summary));
  return { summary, rows };
}

writeFileSync(LOG, "");
const t0 = Date.now();
const results = [];
const allRows = [];
for (const name of want) {
  log({ start: name, knobs: ARM_DEFS[name], n: N });
  const { summary, rows } = await runArm(name, ARM_DEFS[name]);
  results.push(summary);
  allRows.push(...rows);
  // flush partial
  writeFileSync(
    OUT,
    JSON.stringify(
      {
        ms: Date.now() - t0,
        arms: results,
        best: [...results].sort((a, b) => b.sessTLRate - a.sessTLRate)[0],
        rows: allRows,
      },
      null,
      2
    )
  );
}

const best = [...results].sort((a, b) => b.sessTLRate - a.sessTLRate)[0];
const out = {
  ms: Date.now() - t0,
  arms: results,
  best,
  criterion3: best?.sessTLRate >= 0.8,
  rows: allRows,
};
writeFileSync(OUT, JSON.stringify(out, null, 2));
log("DONE " + JSON.stringify({ best: best?.arm, rate: best?.sessTLRate, arms: results.map((r) => [r.arm, r.sessTLRate, r.meanOv, r.fullN]) }));
