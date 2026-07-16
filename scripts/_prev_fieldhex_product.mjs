/**
 * LIVE prev overshoot map under PRODUCT knobs (s150/c550 TIMER=0 MULTI=0 PAD=1).
 * Dumps fieldHex = midSwallow ‖ truePrev vs hist joint TL (prev=43 fs=48).
 * ENV_VECTOR=1 for host digest correlation.
 *
 * Writes {SCRATCH}/prev_fieldhex_product.json
 */
import { writeFileSync, readFileSync, mkdirSync } from "node:fs";
import {
  CookieJar,
  resolveProxy,
  installProxy,
  jarFetch,
  absUrl,
  ensureNetworkDispatcher,
} from "../src/httpJar.js";
import { extractBotguardPack } from "../src/botguardMint.js";
import {
  mintPureCalcToken,
  applyPureCalcEnvDefaults,
} from "../src/bgPureCalcMint.js";
import { bangToBuffer, decodeBangToken } from "../src/bgTokenCodec.js";
import { OPENAUTH } from "../src/env.js";
import { parseAccounts } from "../src/accountParser.js";

const S =
  process.env.OPENCODE_SCRATCH ||
  "C:/Users/93715/AppData/Local/Temp/grok-goal-b9b0100aac1e/implementer";
mkdirSync(S, { recursive: true });
const N = Number(process.env.OPENCODE_MINT_N || 20);
const accs = parseAccounts(readFileSync("测试账号.txt", "utf8"));
installProxy(resolveProxy());
await ensureNetworkDispatcher();

// Product defaults
process.env.OPENCODE_MINT_PARALLEL = "1";
process.env.OPENCODE_ST0_RIC = "0";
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

// hist joint TL reference (wire identity)
const HIST_TL = {
  source: "hist joint purecalc TL",
  r52at: 95,
  prev: 43,
  preRLen: 43,
  overshoot: 0,
  fieldStart: 48,
  fieldTail: 0x02,
  note: "fieldHex = truePrev only (no mid swallow)",
};

async function open() {
  const jar = new CookieJar();
  const f = (url, opts) => jarFetch(jar, url, { ...opts, retries: 1 });
  const auth =
    OPENAUTH.authorizeBase + "pf" + Math.random().toString(36).slice(2);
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
    pack: extractBotguardPack(html),
  };
}

function decodeFieldHex(token) {
  const buf = bangToBuffer(token);
  if (!buf) return null;
  const d = decodeBangToken(token);
  const r52at = d.r52?.at;
  const prev = d.r52?.prev;
  if (r52at == null || prev == null) return null;
  // field bytes: [r52at - 4 - prev, r52at - 4)
  const fieldStartByte = r52at - 4 - prev;
  const fieldEndByte = r52at - 4;
  if (fieldStartByte < 0 || fieldEndByte > buf.length) return null;
  const field = buf.subarray(fieldStartByte, fieldEndByte);
  const midEnd = 48;
  const preRLen = r52at >= 52 ? r52at - 52 : 43;
  const overshoot = prev - preRLen;
  // true preR is last preRLen bytes of field when overshoot>0 (mid swallow prefix)
  const falsePrefixLen = Math.max(0, overshoot);
  const midSwallow =
    falsePrefixLen > 0
      ? field.subarray(0, Math.min(falsePrefixLen, field.length))
      : Buffer.alloc(0);
  const truePrev =
    falsePrefixLen > 0 && falsePrefixLen < field.length
      ? field.subarray(falsePrefixLen)
      : field;
  // mid region [5,48)
  const midHex = buf.subarray(5, Math.min(48, buf.length)).toString("hex");
  const midTail =
    falsePrefixLen > 0
      ? buf.subarray(Math.max(5, 48 - falsePrefixLen), 48).toString("hex")
      : "";
  const swallowEqMidTail =
    falsePrefixLen > 0 && midSwallow.toString("hex") === midTail;

  return {
    r52at,
    prev,
    next: d.r52?.next,
    bodyLen: d.r52?.bodyLen,
    preRLen,
    overshoot,
    fieldStart: d.fieldStart,
    layout: d.chromeFieldLayout,
    mid: d.midEqChromePrefix,
    mid8: d.mid5_48?.slice(0, 16),
    midHex,
    fieldHex: field.toString("hex"),
    fieldLen: field.length,
    fieldTail: field.length ? field[field.length - 1] : null,
    falsePrefixLen,
    midSwallowHex: midSwallow.toString("hex"),
    truePrevHex: truePrev.toString("hex"),
    truePrevLen: truePrev.length,
    truePrevTail: truePrev.length ? truePrev[truePrev.length - 1] : null,
    swallowEqMidTail,
    identityOk:
      overshoot === prev - preRLen &&
      d.fieldStart === 48 - overshoot &&
      field.length === prev &&
      truePrev.length === preRLen &&
      (truePrev.length ? truePrev[truePrev.length - 1] === 0x02 : false),
  };
}

function pickEnv(env) {
  if (!env) return null;
  const c = env.counts || env;
  const keys = [
    "rAF",
    "Date.now",
    "Math.random",
    "setTimeout.0",
    "setTimeout.30000",
    "iframe.contentWindow",
    "createElement.iframe",
    "createElement.canvas",
    "createElement.span",
    "nav.userAgent",
    "nav.cookieEnabled",
    "win.innerWidth",
    "win.devicePixelRatio",
    "screen.width",
  ];
  const out = {};
  for (const k of keys) if (c[k] != null) out[k] = c[k];
  if (Array.isArray(c.stVals) || Array.isArray(env.stVals))
    out.stVals = c.stVals || env.stVals;
  return out;
}

const t0 = Date.now();
const rows = [];
let identityN = 0;
let layoutN = 0;
let ov01N = 0;
let sumPrev = 0;
let sumOv = 0;
let sumFs = 0;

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
    if (!mint.bang || !mint.token?.startsWith("!")) {
      rows.push({ i, err: "no bang" });
      continue;
    }
    const field = decodeFieldHex(mint.token);
    const env = pickEnv(mint.meta?.envVector);
    if (!field) {
      rows.push({ i, err: "no field", env });
      continue;
    }
    if (field.identityOk) identityN++;
    if (field.layout) layoutN++;
    if (field.overshoot >= 0 && field.overshoot <= 1) ov01N++;
    sumPrev += field.prev;
    sumOv += field.overshoot;
    sumFs += field.fieldStart ?? 0;
    const row = {
      i,
      ...field,
      env,
      // truncate long hex for log
      fieldHexHead: field.fieldHex?.slice(0, 48),
      truePrevHead: field.truePrevHex?.slice(0, 40),
      truePrevTailHex: field.truePrevHex?.slice(-8),
    };
    // drop full hex from console noise but keep in json
    rows.push(row);
    console.log(
      JSON.stringify({
        i,
        prev: field.prev,
        ov: field.overshoot,
        fs: field.fieldStart,
        layout: field.layout,
        mid: field.mid,
        body: field.bodyLen,
        idOk: field.identityOk,
        swallowEq: field.swallowEqMidTail,
        truePrevTail: field.truePrevTail,
        falsePrefixLen: field.falsePrefixLen,
        rAF: env?.rAF,
        st0: env?.["setTimeout.0"],
        cw: env?.["iframe.contentWindow"],
        date: env?.["Date.now"],
        ua: env?.["nav.userAgent"],
        cookie: env?.["nav.cookieEnabled"],
      })
    );
  } catch (e) {
    rows.push({ i, err: e.message?.slice(0, 120) });
    console.error("err", i, e.message?.slice(0, 100));
  }
}

// correlation: env key vs prev
const valid = rows.filter((r) => r.prev != null && r.env);
const corr = {};
const envKeys = new Set();
for (const r of valid) for (const k of Object.keys(r.env || {})) if (k !== "stVals") envKeys.add(k);
function pearson(xs, ys) {
  const n = xs.length;
  if (n < 3) return null;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let num = 0,
    dx = 0,
    dy = 0;
  for (let i = 0; i < n; i++) {
    const a = xs[i] - mx;
    const b = ys[i] - my;
    num += a * b;
    dx += a * a;
    dy += b * b;
  }
  if (dx === 0 || dy === 0) return 0;
  return num / Math.sqrt(dx * dy);
}
for (const k of envKeys) {
  const xs = [];
  const ys = [];
  for (const r of valid) {
    if (typeof r.env[k] === "number") {
      xs.push(r.env[k]);
      ys.push(r.prev);
    }
  }
  const distinct = new Set(xs).size;
  corr[k] = {
    n: xs.length,
    distinct,
    r: pearson(xs, ys),
    mean: xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null,
    min: xs.length ? Math.min(...xs) : null,
    max: xs.length ? Math.max(...xs) : null,
  };
}

const layoutRows = valid.filter((r) => r.layout);
const thrashRows = valid.filter((r) => !r.layout && r.overshoot > 3);

const out = {
  knobs: {
    SNAP: process.env.OPENCODE_MINT_SNAP_OFFSETS,
    COLLECT: process.env.BOTGUARD_COLLECT_MS,
    TIMER: process.env.OPENCODE_MINT_TIMER_PAD,
    MULTI: process.env.OPENCODE_MINT_MULTI,
    PAD: process.env.OPENCODE_MINT_COLLECT_PAD,
    DATE_CAP: process.env.OPENCODE_DATE_NOW_CAP,
  },
  histTl: HIST_TL,
  n: N,
  bangN: valid.length,
  identityN,
  identityRate: valid.length ? identityN / valid.length : 0,
  layoutN,
  ov01N,
  meanPrev: valid.length ? sumPrev / valid.length : null,
  meanOv: valid.length ? sumOv / valid.length : null,
  meanFs: valid.length ? sumFs / valid.length : null,
  minPrev: valid.length ? Math.min(...valid.map((r) => r.prev)) : null,
  maxPrev: valid.length ? Math.max(...valid.map((r) => r.prev)) : null,
  maxFs: valid.length
    ? Math.max(...valid.map((r) => r.fieldStart ?? -999))
    : null,
  envCorr: corr,
  rankedCorr: Object.entries(corr)
    .filter(([, v]) => v.distinct > 1 && v.r != null)
    .sort((a, b) => Math.abs(b[1].r) - Math.abs(a[1].r))
    .map(([k, v]) => ({ probe: k, ...v })),
  layoutSamples: layoutRows.slice(0, 5).map((r) => ({
    i: r.i,
    prev: r.prev,
    ov: r.overshoot,
    fs: r.fieldStart,
    body: r.bodyLen,
    falsePrefixLen: r.falsePrefixLen,
    truePrevLen: r.truePrevLen,
    truePrevTail: r.truePrevTail,
    swallowEqMidTail: r.swallowEqMidTail,
    identityOk: r.identityOk,
    env: r.env,
    truePrevHead: r.truePrevHex?.slice(0, 40),
    midSwallowHex: r.midSwallowHex?.slice(0, 32),
  })),
  thrashSamples: thrashRows.slice(0, 5).map((r) => ({
    i: r.i,
    prev: r.prev,
    ov: r.overshoot,
    fs: r.fieldStart,
    body: r.bodyLen,
    falsePrefixLen: r.falsePrefixLen,
    env: r.env,
    midSwallowHex: r.midSwallowHex?.slice(0, 32),
  })),
  digestsThatLengthenPrev: null, // filled below
  ms: Date.now() - t0,
  rows,
};

// Rank digests: vary + positive corr with prev
out.digestsThatLengthenPrev = (out.rankedCorr || [])
  .filter((x) => x.r != null && x.r > 0.2 && x.distinct > 1)
  .map((x) => ({
    probe: x.probe,
    r: +x.r.toFixed(3),
    mean: x.mean,
    range: [x.min, x.max],
  }));

writeFileSync(S + "/prev_fieldhex_product.json", JSON.stringify(out, null, 2));
console.log(
  "DONE",
  JSON.stringify({
    bangN: out.bangN,
    identityRate: out.identityRate,
    layoutN: out.layoutN,
    meanPrev: out.meanPrev,
    meanOv: out.meanOv,
    meanFs: out.meanFs,
    minPrev: out.minPrev,
    maxFs: out.maxFs,
    digests: out.digestsThatLengthenPrev,
    rankedCorr: out.rankedCorr?.slice(0, 8),
    knobs: out.knobs,
    ms: out.ms,
  })
);
