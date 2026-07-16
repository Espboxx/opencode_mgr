import { writeFileSync, readFileSync } from "node:fs";
import {
  CookieJar, resolveProxy, installProxy, jarFetch, absUrl,
  batchUrl, batchBody, googleBatch,
} from "../src/httpJar.js";
import { extractBotguardPack, extractWizContext, rankBgTokenCandidates } from "../src/botguardMint.js";
import { mintPureCalcToken, applyPureCalcEnvDefaults } from "../src/bgPureCalcMint.js";
import { decodeBangToken } from "../src/bgTokenCodec.js";
import { OPENAUTH, RPC } from "../src/env.js";
import { assertMiAcceptsToken, buildMi613eParams } from "../src/protocolLoginZero.js";
import { parseAccounts } from "../src/accountParser.js";

const S = process.env.OPENCODE_SCRATCH ||
  "C:/Users/93715/AppData/Local/Temp/grok-goal-ffe91a76823c/implementer";
const N = Number(process.env.OPENCODE_MINT_N || 40);
const ARM = process.env.OPENCODE_ARM || "early_mi";
const accs = parseAccounts(readFileSync("测试账号.txt", "utf8"));
installProxy(resolveProxy());

process.env.OPENCODE_MINT_PARALLEL = "1";
process.env.OPENCODE_ST0_RIC = "0";
process.env.OPENCODE_MINT_HOST_PAD = "0";
process.env.OPENCODE_MINT_COLLECT_PAD = "0";
process.env.OPENCODE_MINT_TIMER_PAD = "1";
process.env.OPENCODE_TAGNAME_CAP = "0";
process.env.OPENCODE_BLOCK_MID_IFRAME = "1";
process.env.OPENCODE_DATE_FORCE_NEW = "0";
process.env.OPENCODE_DATE_NOW_CAP = "12";
process.env.OPENCODE_DATE_NOW_THROTTLE_MS = "0";
process.env.OPENCODE_MINT_FULL_HTML = "1";
process.env.OPENCODE_MINT_LAYOUT_EMIT = "0";
process.env.OPENCODE_MINT_SURFACE_PRIME = "0";
process.env.OPENCODE_ENV_VECTOR = "0";
process.env.OPENCODE_MINT_MULTI = "1";
process.env.OPENCODE_MINT_ALL_CANDIDATES = "1";
process.env.OPENCODE_MINT_SNAP_OFFSETS = "100,120,140,160,180,200,220,250";
process.env.BOTGUARD_COLLECT_MS = "800";
applyPureCalcEnvDefaults();

async function open() {
  const jar = new CookieJar();
  const f = (url, opts) => jarFetch(jar, url, { ...opts, retries: 1 });
  const auth = OPENAUTH.authorizeBase + "mk" + Math.random().toString(36).slice(2);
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
let anyTL = false, m004c = 0, m004b = 0, body20 = 0, fullN = 0, histN = 0;
const tlHits = [], markerHist = {};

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
    const cands = [mint.token, ...(mint.tokenCandidates || [])].filter((t) => t?.startsWith("!"));
    const ranked = rankBgTokenCandidates(cands, 8);
    const decoded = ranked.map((c) => {
      const d = decodeBangToken(c.token);
      return { token: c.token, d, score: c.score };
    });
    for (const x of decoded) {
      const mk = x.d.r52?.marker || "none";
      markerHist[mk] = (markerHist[mk] || 0) + 1;
      if (mk === "6801077e004c") m004c++;
      if (mk === "6801077e004b") m004b++;
      if ((x.d.r52?.bodyLen ?? 0) >= 20 && (x.d.r52?.bodyLen ?? 0) <= 40) body20++;
      if (x.d.chromeFieldLayout && x.d.midEqChromePrefix && x.d.bodyInBand) fullN++;
      if (x.d.midEqChromePrefix && (x.d.fieldStart ?? 0) >= 38 && (x.d.fieldStart ?? 0) <= 44 && (x.d.r52?.bodyLen ?? 0) >= 17) histN++;
    }
    // MI: prefer fullGate/layout+mid (joint proven), then body>=20 mid, then 004c
    const isFull = (d) =>
      !!(d.chromeFieldLayout && d.prevInBand && d.bodyInBand && d.midEqChromePrefix);
    const order = [...decoded].sort((a, b) => {
      const af = isFull(a.d) ? 0 : 1;
      const bf = isFull(b.d) ? 0 : 1;
      if (af !== bf) return af - bf;
      const alm = a.d.chromeFieldLayout && a.d.midEqChromePrefix ? 0 : 1;
      const blm = b.d.chromeFieldLayout && b.d.midEqChromePrefix ? 0 : 1;
      if (alm !== blm) return alm - blm;
      const ab = (a.d.r52?.bodyLen ?? 0) >= 20 && a.d.midEqChromePrefix ? 0 : 1;
      const bb = (b.d.r52?.bodyLen ?? 0) >= 20 && b.d.midEqChromePrefix ? 0 : 1;
      if (ab !== bb) return ab - bb;
      const ac = a.d.r52?.marker === "6801077e004c" ? 0 : 1;
      const bc = b.d.r52?.marker === "6801077e004c" ? 0 : 1;
      if (ac !== bc) return ac - bc;
      return (a.score ?? 0) - (b.score ?? 0);
    });
    const best = order[0]?.d;
    let TL = false;
    const miTop = Number(process.env.OPENCODE_MI_TOP || 5);
    for (const c of order.slice(0, miTop)) {
      const bl = c.d.r52?.bodyLen ?? 0;
      const mk = c.d.r52?.marker;
      if (!(c.d.midEqChromePrefix && (bl >= 15 || mk === "6801077e004c" || isFull(c.d)))) continue;
      const accept = await mi(sess.jar, c.token, sess.wiz, sess.pageUrl, email);
      if (accept.TL) {
        TL = true; anyTL = true;
        const hit = {
          i, email, arm: ARM, fs: c.d.fieldStart, prev: c.d.r52?.prev, body: bl,
          mid8: c.d.mid5_48?.slice(0, 16), layout: c.d.chromeFieldLayout,
          marker: mk, bodyHead: c.d.r52?.bodyHead?.slice(0, 32),
          TL: true, uicd: false, tlValue: accept.tlValue, token: c.token,
          parallel: false, chromium: false,
        };
        tlHits.push(hit);
        writeFileSync(S + "/single_session_tl_hit.json", JSON.stringify(hit, null, 2));
        break;
      }
    }
    console.log(JSON.stringify({
      i, fs: best?.fieldStart, prev: best?.r52?.prev, body: best?.r52?.bodyLen,
      mid8: best?.mid5_48?.slice(0, 16), layout: best?.chromeFieldLayout,
      marker: best?.r52?.marker, TL, cumTL: tlHits.length, m004c, m004b,
    }));
    if (anyTL) break;
  } catch (e) { console.error("err", i, e.message); }
}

const out = {
  mode: "single-session purecalc mint→MI",
  parallel: false, chromium: false, arm: ARM,
  n: N, ms: Date.now() - t0, anyTL,
  markerHist, m004c, m004b, body20cands: body20, fullN, histN,
  tlHits,
  note: "Honest single-session. Prefer marker 004c + body>=17 mid.",
};
writeFileSync(S + "/purecalc_mint_mi.json", JSON.stringify(out, null, 2));
writeFileSync(S + `/purecalc_mint_mi_${ARM}.json`, JSON.stringify(out, null, 2));
console.log("DONE", JSON.stringify({ anyTL, n: out.n, m004c, m004b, body20, fullN, histN, tlN: tlHits.length, ms: out.ms }));
