/**
 * Instrument jsdom mint: createElement/webgl/Error stacks during bg.a
 * Compare to chrome warm counts (createElement=7, webgl=2, Date=1, perf=0)
 */
import { readFileSync, writeFileSync } from "node:fs";
import {
  CookieJar, resolveProxy, installProxy, jarFetch, absUrl, batchUrl, batchBody, googleBatch,
} from "../src/httpJar.js";
import { extractBotguardPack, extractWizContext } from "../src/botguardMint.js";
import { createFingerprintEnv, OPENAUTH, RPC, CHROME_UA } from "../src/env.js";
import { assertMiAcceptsToken, buildMi613eParams } from "../src/protocolLoginZero.js";
import { parseAccounts } from "../src/accountParser.js";

const S = "C:/Users/93715/AppData/Local/Temp/grok-goal-01f64fa3363a/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());

const jar = new CookieJar();
const authUrl = OPENAUTH.authorizeBase + "in" + Math.random().toString(36).slice(2);
let r = await jarFetch(jar, authUrl);
r = await jarFetch(jar, OPENAUTH.googleAuthorize, { referer: authUrl });
let loc = absUrl(OPENAUTH.googleAuthorize, r.headers.get("location"));
r = await jarFetch(jar, loc);
loc = absUrl(loc, r.headers.get("location"));
let pageUrl = loc;
while (loc && r.status >= 300 && r.status < 400) {
  pageUrl = loc;
  r = await jarFetch(jar, loc);
  const n = absUrl(loc, r.headers.get("location"));
  if (!n) break;
  loc = n;
}
const html = await r.text();
pageUrl = loc || pageUrl;
const pack = extractBotguardPack(html);
const wiz = extractWizContext(html, pageUrl);
const shell = html.replace(/<script\b([^>]*)\bsrc\s*=\s*(["'])[^"']*\2([^>]*)>\s*<\/script>/gi, "");
const { window: w } = await createFingerprintEnv({ url: pageUrl, html: shell, userAgent: CHROME_UA });
for (const part of (jar.header(pageUrl) || "").split(";")) {
  const t = part.trim();
  if (t) try { w.document.cookie = t + "; path=/"; } catch {}
}

const counts = {
  DateNow: 0, perfNow: 0, MathRandom: 0, Error: 0,
  createElement: 0, canvas2d: 0, webgl: 0, audio: 0,
  measureText: 0, Worker: 0, Function: 0, stacks: [],
};
const OD = w.Date.now.bind(w.Date);
w.Date.now = function () { counts.DateNow++; return OD(); };
const pn = w.performance.now.bind(w.performance);
w.performance.now = function () { counts.perfNow++; return pn(); };
const MR = w.Math.random.bind(w.Math);
w.Math.random = function () { counts.MathRandom++; return MR(); };
const oce = w.document.createElement.bind(w.document);
w.document.createElement = function (tag, ...rest) {
  counts.createElement++;
  const el = oce(tag, ...rest);
  if (String(tag).toLowerCase() === "canvas") {
    const og = el.getContext.bind(el);
    el.getContext = function (type, ...a) {
      if (/2d/i.test(String(type))) counts.canvas2d++;
      if (/webgl/i.test(String(type))) counts.webgl++;
      return og(type, ...a);
    };
  }
  return el;
};
const OE = w.Error;
w.Error = function Error(...a) {
  counts.Error++;
  const e = new OE(...a);
  if (counts.stacks.length < 5) counts.stacks.push(String(e.stack).split("\n").slice(0, 4));
  return e;
};
w.Error.prototype = OE.prototype;
Object.setPrototypeOf(w.Error, OE);
for (const k of Object.getOwnPropertyNames(OE)) {
  try { if (!(k in w.Error)) w.Error[k] = OE[k]; } catch {}
}

w.eval(pack.interpreter);
let id = w.document.querySelector("#identifierId");
if (!id) {
  id = w.document.createElement("input");
  id.id = "identifierId";
  id.type = "text";
  w.document.body.appendChild(id);
}
id.value = acc.email;
id.setAttribute("data-initial-value", acc.email);

// reset counters after setup
counts.DateNow = 0; counts.perfNow = 0; counts.MathRandom = 0; counts.Error = 0;
counts.createElement = 0; counts.canvas2d = 0; counts.webgl = 0; counts.stacks = [];

const emptyFns = [() => {}, () => {}, () => {}, () => {}];
const token = await new Promise((resolve) => {
  const t = setTimeout(() => resolve(null), 18000);
  let snap = null;
  w.botguard.a(pack.program, (s) => { snap = s; }, true, undefined, () => {}, [[], []], "", false, emptyFns);
  setTimeout(() => {
    if (typeof snap === "function") {
      snap((tok) => { clearTimeout(t); resolve(String(tok)); }, [null, null, null, null]);
    } else { clearTimeout(t); resolve(null); }
  }, 5000);
});

const bang = !!(token && token.startsWith("!") && token.length > 800);
let mi = null;
if (bang) {
  const miParams = buildMi613eParams({ email: acc.email, bgToken: token, wiz });
  const miUrl = batchUrl({
    rpcids: RPC.email, sourcePath: RPC.sourceIdentifier,
    fSid: wiz.fSid, bl: wiz.bl, dsh: wiz.dsh, hl: "zh-CN",
  });
  const miBody = batchBody(RPC.email, miParams, wiz.at);
  const miRes = await googleBatch(jar, { url: miUrl, dsh: wiz.dsh, body: miBody, referer: pageUrl });
  mi = { ...assertMiAcceptsToken(await miRes.text()), status: miRes.status };
}

const out = {
  engine: "jsdom",
  bang,
  tokenLen: token?.length || 0,
  tokenHead: token?.slice(0, 48),
  hasAAAA: !!(token && token.includes("AAAA")),
  counts,
  mi,
  programLen: pack.program.length,
  programHead: pack.program.slice(0, 40),
  iframeFn: (() => {
    try {
      const f = w.document.createElement("iframe");
      w.document.body.appendChild(f);
      return f.contentWindow?.Function === w.Function;
    } catch { return null; }
  })(),
  ts: Date.now(),
};
writeFileSync(S + "/jsdom_mint_instrument.json", JSON.stringify(out, null, 2));
if (mi) {
  writeFileSync(S + "/mint-accept.json", JSON.stringify({
    engine: "jsdom", bang: true, tokenLen: out.tokenLen, tokenHead: out.tokenHead,
    ...mi, miStatus: mi.status, ts: out.ts, via: "instrumented_a",
  }, null, 2));
}
console.log(JSON.stringify(out, null, 2));
process.exit(mi?.TL ? 0 : 1);
