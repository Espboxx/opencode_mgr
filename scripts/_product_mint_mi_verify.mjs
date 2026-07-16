/**
 * Product purecalc single-session mint → MI TL verify.
 * Defaults: SNAP=150 COLLECT=550 TIMER_PAD=0 MULTI=0 COLLECT_PAD=1.
 * OPENCODE_SCRATCH, OPENCODE_MINT_N, OPENCODE_TAG (output suffix)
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
const TAG = process.env.OPENCODE_TAG || "verify";
const accs = parseAccounts(readFileSync("测试账号.txt", "utf8"));
installProxy(resolveProxy());
await ensureNetworkDispatcher();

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
process.env.OPENCODE_ENV_VECTOR = "0";
// product defaults via apply; force after
applyPureCalcEnvDefaults();
process.env.OPENCODE_MINT_SNAP_OFFSETS =
  process.env.OPENCODE_MINT_SNAP_OFFSETS || "150";
process.env.BOTGUARD_COLLECT_MS = process.env.BOTGUARD_COLLECT_MS || "550";
process.env.OPENCODE_MINT_MULTI = "0";
process.env.OPENCODE_MINT_ALL_CANDIDATES = "0";
process.env.OPENCODE_MINT_FIRST_SNAP_ONLY = "1";
process.env.OPENCODE_MINT_COLLECT_PAD =
  process.env.OPENCODE_MINT_COLLECT_PAD || "1";
process.env.OPENCODE_MINT_TIMER_PAD = process.env.OPENCODE_MINT_TIMER_PAD || "0";

async function open() {
  const jar = new CookieJar();
  const f = (url, opts) => jarFetch(jar, url, { ...opts, retries: 1 });
  const auth =
    OPENAUTH.authorizeBase + "pv" + Math.random().toString(36).slice(2);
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

const t0 = Date.now();
const rows = [];
let bangN = 0;
let tlN = 0;
let fullN = 0;
let lmN = 0;
let sumOv = 0;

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
    const ranked = rankBgTokenCandidates(cands, 6);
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
    decoded.sort((a, b) => {
      if (a.full !== b.full) return a.full ? -1 : 1;
      if (a.lm !== b.lm) return a.lm ? -1 : 1;
      const ab =
        (a.d.r52?.bodyLen ?? 0) >= 20 && a.d.midEqChromePrefix ? 0 : 1;
      const bb =
        (b.d.r52?.bodyLen ?? 0) >= 20 && b.d.midEqChromePrefix ? 0 : 1;
      if (ab !== bb) return ab - bb;
      return (a.score ?? 0) - (b.score ?? 0);
    });
    const top = decoded[0]?.d;
    const prev = top?.r52?.prev ?? 0;
    const ov = prev - 43;
    sumOv += ov;
    let TL = false;
    let uicd = false;
    let ciHit = -1;
    let tlValue = null;
    for (let ci = 0; ci < Math.min(6, decoded.length); ci++) {
      const c = decoded[ci];
      if (!c.d.midEqChromePrefix && !c.full) continue;
      if ((c.d.r52?.bodyLen ?? 0) < 12 && !c.full) continue;
      const accept = await mi(
        sess.jar,
        c.token,
        sess.wiz,
        sess.pageUrl,
        email
      );
      if (accept.TL) {
        TL = true;
        ciHit = ci;
        tlValue = accept.tlValue;
        break;
      }
      if (accept.uicd) uicd = true;
    }
    if (TL) tlN++;
    const row = {
      i,
      candN: decoded.length,
      sessTL: TL,
      top1TL: TL && ciHit === 0,
      ci: ciHit,
      TL,
      uicd: !TL && uicd,
      tlLen: tlValue?.length,
      tlHead: tlValue?.slice?.(0, 24),
      fs: top?.fieldStart,
      prev,
      ov,
      body: top?.r52?.bodyLen,
      mid: !!top?.midEqChromePrefix,
      layout: !!top?.chromeFieldLayout,
      full: !!decoded[0]?.full,
      lm: !!decoded[0]?.lm,
      bodyHead: top?.r52?.bodyHead?.slice?.(0, 24),
    };
    rows.push(row);
    console.log(JSON.stringify(row));
  } catch (e) {
    console.error("err", i, e.message?.slice(0, 100));
  }
}

const out = {
  mode: "product purecalc mint->MI",
  tag: TAG,
  knobs: {
    SNAP: process.env.OPENCODE_MINT_SNAP_OFFSETS,
    COLLECT: process.env.BOTGUARD_COLLECT_MS,
    TIMER_PAD: process.env.OPENCODE_MINT_TIMER_PAD,
    MULTI: process.env.OPENCODE_MINT_MULTI,
    COLLECT_PAD: process.env.OPENCODE_MINT_COLLECT_PAD,
  },
  bangN,
  tlN,
  fullN,
  lmN,
  sessTLRate: bangN ? tlN / bangN : 0,
  top1TLRate: bangN
    ? rows.filter((r) => r.top1TL).length / bangN
    : 0,
  fullRate: bangN ? fullN / bangN : 0,
  lmRate: bangN ? lmN / bangN : 0,
  meanOv: bangN ? sumOv / bangN : null,
  ms: Date.now() - t0,
  rows,
};
const path = S + `/purecalc_mint_mi_${TAG}.json`;
writeFileSync(path, JSON.stringify(out, null, 2));
console.log(
  "DONE",
  JSON.stringify({
    tag: TAG,
    bangN,
    tlN,
    sessTLRate: out.sessTLRate,
    fullN,
    lmN,
    meanOv: out.meanOv,
    knobs: out.knobs,
    ms: out.ms,
  })
);
