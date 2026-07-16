import { writeFileSync, readFileSync, mkdirSync } from "node:fs";
import {
  CookieJar, resolveProxy, installProxy, jarFetch, absUrl,
  batchUrl, batchBody, googleBatch, ensureNetworkDispatcher,
} from "../src/httpJar.js";
import { extractBotguardPack, extractWizContext, rankBgTokenCandidates } from "../src/botguardMint.js";
import { mintPureCalcToken, applyPureCalcEnvDefaults } from "../src/bgPureCalcMint.js";
import { decodeBangToken } from "../src/bgTokenCodec.js";
import { OPENAUTH, RPC } from "../src/env.js";
import { assertMiAcceptsToken, buildMi613eParams } from "../src/protocolLoginZero.js";
import { parseAccounts } from "../src/accountParser.js";

const S = process.env.OPENCODE_SCRATCH ||
  "C:/Users/93715/AppData/Local/Temp/grok-goal-ffe91a76823c/implementer";
mkdirSync(S, { recursive: true });
const N = Number(process.env.OPENCODE_MINT_N || 40);
const ARM = process.env.OPENCODE_ARM || "pad1";
const accs = parseAccounts(readFileSync("测试账号.txt", "utf8"));
installProxy(resolveProxy());
await ensureNetworkDispatcher();

process.env.OPENCODE_ENV_VECTOR = "1";
process.env.OPENCODE_MINT_PARALLEL = "1";
process.env.OPENCODE_ST0_RIC = "0";
process.env.OPENCODE_MINT_HOST_PAD = "0";
process.env.OPENCODE_MINT_COLLECT_PAD = process.env.OPENCODE_MINT_COLLECT_PAD || "1";
process.env.OPENCODE_MINT_TIMER_PAD = "1";
process.env.OPENCODE_TAGNAME_CAP = "0";
process.env.OPENCODE_BLOCK_MID_IFRAME = "1";
process.env.OPENCODE_DATE_FORCE_NEW = "0";
process.env.OPENCODE_DATE_NOW_CAP = "12";
process.env.OPENCODE_DATE_NOW_THROTTLE_MS = "0";
process.env.OPENCODE_MINT_FULL_HTML = "1";
process.env.OPENCODE_MINT_MULTI = "1";
process.env.OPENCODE_MINT_ALL_CANDIDATES = "1";
process.env.OPENCODE_SURFACE_CREATE_CAP = "0";
// SNAP from env or joint
if (!process.env.OPENCODE_MINT_SNAP_OFFSETS) {
  process.env.OPENCODE_MINT_SNAP_OFFSETS = "100,120,140,160,180,200,220,250";
}
if (!process.env.BOTGUARD_COLLECT_MS) process.env.BOTGUARD_COLLECT_MS = "800";
applyPureCalcEnvDefaults();
// re-apply SNAP if apply cleared
if (process.env.OPENCODE_ARM_SNAP) {
  process.env.OPENCODE_MINT_SNAP_OFFSETS = process.env.OPENCODE_ARM_SNAP;
}

function isFull(d) {
  return !!(d.chromeFieldLayout && d.prevInBand && d.bodyInBand && d.midEqChromePrefix);
}

async function open() {
  const jar = new CookieJar();
  const f = (url, opts) => jarFetch(jar, url, { ...opts, retries: 1 });
  const auth = OPENAUTH.authorizeBase + "ab" + Math.random().toString(36).slice(2);
  let r = await f(auth);
  r = await f(OPENAUTH.googleAuthorize, { referer: auth });
  let loc = absUrl(OPENAUTH.googleAuthorize, r.headers.get("location"));
  r = await f(loc);
  loc = absUrl(loc, r.headers.get("location"));
  let pageUrl = loc;
  while (loc && r.status >= 300 && r.status < 400) {
    pageUrl = loc; r = await f(loc);
    const n = absUrl(loc, r.headers.get("location"));
    if (!n) break; loc = n;
  }
  const html = await r.text();
  pageUrl = loc || pageUrl;
  return { jar, html, pageUrl, wiz: extractWizContext(html, pageUrl), pack: extractBotguardPack(html) };
}

async function mi(jar, tok, wiz, pageUrl, email) {
  const p = buildMi613eParams({ email, bgToken: tok, wiz });
  const url = batchUrl({ rpcids: RPC.email, sourcePath: RPC.sourceIdentifier, fSid: wiz.fSid, bl: wiz.bl, dsh: wiz.dsh, hl: "zh-CN" });
  const body = batchBody(RPC.email, p, wiz.at);
  const res = await googleBatch(jar, { url, dsh: wiz.dsh, body, referer: pageUrl });
  return assertMiAcceptsToken(await res.text());
}

const t0 = Date.now();
let fullN = 0, lmN = 0, anyTL = 0;
const tlHits = [], fullHits = [];

for (let i = 0; i < N; i++) {
  const email = accs[i % accs.length].email;
  try {
    const sess = await open();
    const cookie = sess.jar.header(sess.pageUrl) || sess.jar.header("https://accounts.google.com/") || "";
    const mint = await mintPureCalcToken({
      email, html: sess.html, pageUrl: sess.pageUrl, cookie, jar: sess.jar,
      program: sess.pack.program, interpreter: sess.pack.interpreter, invm: false, expand: false,
    });
    if (!mint.bang) continue;
    const env = mint.meta?.envVector?.counts || mint.meta?.envVector || null;
    const cands = [mint.token, ...(mint.tokenCandidates || [])].filter((t) => t?.startsWith("!"));
    const ranked = rankBgTokenCandidates(cands, 12);
    const decoded = ranked.map((c) => {
      const d = decodeBangToken(c.token);
      return { token: c.token, d, score: c.score, full: isFull(d), lm: !!(d.chromeFieldLayout && d.midEqChromePrefix) };
    });
    if (decoded.some((x) => x.full)) {
      fullN++;
      const f = decoded.find((x) => x.full);
      fullHits.push({ i, fs: f.d.fieldStart, prev: f.d.r52?.prev, body: f.d.r52?.bodyLen, bodyHead: f.d.r52?.bodyHead?.slice(0, 24), mid8: f.d.mid5_48?.slice(0, 16) });
    }
    if (decoded.some((x) => x.lm)) lmN++;

    decoded.sort((a, b) => {
      if (a.full !== b.full) return a.full ? -1 : 1;
      if (a.lm !== b.lm) return a.lm ? -1 : 1;
      const ab = (a.d.r52?.bodyLen ?? 0) >= 20 ? 0 : 1;
      const bb = (b.d.r52?.bodyLen ?? 0) >= 20 ? 0 : 1;
      if (ab !== bb) return ab - bb;
      return (a.score ?? 0) - (b.score ?? 0);
    });

    let TL = false;
    // Scan all mid-chrome cands (default 12). body≥12 layout+mid is live TL band.
    const miTop = Number(process.env.OPENCODE_MI_TOP || 12);
    const miPool = decoded.filter((c) => {
      const bl = c.d.r52?.bodyLen ?? 0;
      return c.d.midEqChromePrefix && (c.full || c.lm || bl >= 12);
    });
    for (const c of miPool.slice(0, miTop)) {
      const bl = c.d.r52?.bodyLen ?? 0;
      const accept = await mi(sess.jar, c.token, sess.wiz, sess.pageUrl, email);
      if (accept.TL) {
        TL = true; anyTL++;
        const hit = {
          i, email, arm: ARM, fs: c.d.fieldStart, prev: c.d.r52?.prev, body: bl,
          mid8: c.d.mid5_48?.slice(0, 16), layout: c.d.chromeFieldLayout, full: c.full,
          bodyHead: c.d.r52?.bodyHead?.slice(0, 32), TL: true, tlValue: accept.tlValue,
          token: c.token, parallel: false,
          env: env && {
            cw: env["iframe.contentWindow"], canvas: env["createElement.canvas"],
            st0: env["setTimeout.0"], ua: env["nav.userAgent"],
          },
        };
        tlHits.push(hit);
        writeFileSync(S + `/tl_hit_${ARM}.json`, JSON.stringify(hit, null, 2));
        console.log("TL_HIT", JSON.stringify(hit));
        break;
      }
    }
    const top = decoded[0]?.d;
    console.log(JSON.stringify({
      i, fs: top?.fieldStart, prev: top?.r52?.prev, body: top?.r52?.bodyLen,
      layout: top?.chromeFieldLayout, full: decoded[0]?.full, TL, fullN, lmN, anyTL,
    }));
    const earlyStop = Number(process.env.OPENCODE_TL_EARLY || 99); if (anyTL >= earlyStop) break;
  } catch (e) {
    console.error("err", i, e.message);
  }
}

const out = {
  arm: ARM,
  knobs: {
    SNAP: process.env.OPENCODE_MINT_SNAP_OFFSETS,
    COLLECT: process.env.BOTGUARD_COLLECT_MS,
    COLLECT_PAD: process.env.OPENCODE_MINT_COLLECT_PAD,
    SURFACE_CAP: process.env.OPENCODE_SURFACE_CREATE_CAP,
  },
  n: N, ms: Date.now() - t0, fullN, lmN, anyTL, tlHits, fullHits,
};
writeFileSync(S + `/arm_${ARM}.json`, JSON.stringify(out, null, 2));
console.log("DONE", JSON.stringify({ arm: ARM, fullN, lmN, anyTL, n: N, ms: out.ms, knobs: out.knobs }));
