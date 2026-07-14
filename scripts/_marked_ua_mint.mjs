/**
 * After marking proto getters native: count UA/Date hits during mint.
 * Also try: force Date.now via performance.now path (chrome uses Date, jsdom uses perf).
 */
import { readFileSync, writeFileSync } from "node:fs";
import {
  CookieJar, resolveProxy, installProxy, jarFetch, absUrl, batchUrl, batchBody, googleBatch,
} from "../src/httpJar.js";
import { extractBotguardPack, extractWizContext } from "../src/botguardMint.js";
import { createFingerprintEnv, OPENAUTH, RPC } from "../src/env.js";
import { assertMiAcceptsToken, buildMi613eParams, mintAcceptedBgToken } from "../src/protocolLoginZero.js";
import { parseAccounts } from "../src/accountParser.js";

const SCRATCH =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());

const jar = new CookieJar();
const authUrl = OPENAUTH.authorizeBase + "mk" + Math.random().toString(36).slice(2);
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
const wiz = extractWizContext(html, pageUrl);
const pack = extractBotguardPack(html);
const cookie = jar.header(pageUrl);

const { window: w } = await createFingerprintEnv({ url: pageUrl });
for (const part of (cookie || "").split(";")) {
  const t = part.trim();
  if (t) try { w.document.cookie = t + "; path=/"; } catch {}
}

// Check FTS of proto getters
const ftsCheck = w.eval(`(() => {
  const d = Object.getOwnPropertyDescriptor(Navigator.prototype, "userAgent");
  return {
    uaFts: d?.get ? Function.prototype.toString.call(d.get).slice(0, 80) : null,
    own: !!Object.getOwnPropertyDescriptor(navigator, "userAgent"),
    webdriverFts: (() => {
      const x = Object.getOwnPropertyDescriptor(Navigator.prototype, "webdriver");
      return x?.get ? Function.prototype.toString.call(x.get).slice(0, 80) : null;
    })(),
  };
})()`);
console.log("fts", JSON.stringify(ftsCheck));

let uaHits = 0, dateHits = 0, perfHits = 0;
const d = Object.getOwnPropertyDescriptor(w.Navigator.prototype, "userAgent");
if (d?.get) {
  Object.defineProperty(w.Navigator.prototype, "userAgent", {
    configurable: true,
    enumerable: true,
    get() { uaHits++; return d.get.call(this); },
  });
}
const OD = w.Date.now;
w.Date.now = function () { dateHits++; return OD(); };
const pn = w.performance.now.bind(w.performance);
w.performance.now = function () { perfHits++; return pn(); };

// Eval interpreter AFTER hooks (so hooks see all access)
w.eval(pack.interpreter);
const el = w.document.createElement("input");
el.id = "identifierId";
el.type = "text";
w.document.body.appendChild(el);
el.value = acc.email;
el.setAttribute("data-initial-value", acc.email);

// reset
uaHits = 0; dateHits = 0; perfHits = 0;

const token = await new Promise((resolve) => {
  const t = setTimeout(() => resolve(null), 18000);
  let snap = null;
  w.botguard.a(
    pack.program,
    (s) => { if (typeof s === "function") snap = s; },
    true, undefined, () => {}, [[], []], "", false,
    [() => {}, () => {}, () => {}, () => {}]
  );
  setTimeout(() => {
    if (typeof snap === "function") {
      snap((tok) => { clearTimeout(t); resolve(tok); }, [null, null, null, null]);
    } else { clearTimeout(t); resolve(null); }
  }, 4500);
});

let accept = null;
if (token && String(token).startsWith("!") && token.length > 800) {
  const miParams = buildMi613eParams({ email: acc.email, bgToken: token, wiz });
  const miUrl = batchUrl({
    rpcids: RPC.email, sourcePath: RPC.sourceIdentifier,
    fSid: wiz.fSid, bl: wiz.bl, dsh: wiz.dsh, hl: "zh-CN",
  });
  const miBody = batchBody(RPC.email, miParams, wiz.at);
  const miRes = await googleBatch(jar, { url: miUrl, dsh: wiz.dsh, body: miBody, referer: pageUrl });
  accept = assertMiAcceptsToken(await miRes.text());
}

const out = {
  ftsCheck, uaHits, dateHits, perfHits,
  bang: !!(token && String(token).startsWith("!")),
  tokenLen: token?.length,
  accept,
};
writeFileSync(SCRATCH + "/marked_ua_hits.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));

// Also run shipped mintAcceptedBgToken path
const mint = await mintAcceptedBgToken({
  email: acc.email, html, pageUrl, cookie,
});
const miParams2 = buildMi613eParams({ email: acc.email, bgToken: mint.token, wiz });
const miUrl2 = batchUrl({
  rpcids: RPC.email, sourcePath: RPC.sourceIdentifier,
  fSid: wiz.fSid, bl: wiz.bl, dsh: wiz.dsh, hl: "zh-CN",
});
const miBody2 = batchBody(RPC.email, miParams2, wiz.at);
const miRes2 = await googleBatch(jar, { url: miUrl2, dsh: wiz.dsh, body: miBody2, referer: pageUrl });
const accept2 = assertMiAcceptsToken(await miRes2.text());
const shipped = {
  engine: mint.engine, bang: mint.bang, tokenLen: mint.token.length,
  tokenHead: mint.token.slice(0, 48), ...accept2, miStatus: miRes2.status,
  via: "shipped-mintAcceptedBgToken", ts: Date.now(),
};
writeFileSync(SCRATCH + "/mint-accept.json", JSON.stringify(shipped, null, 2));
console.log("shipped", JSON.stringify(shipped, null, 2));
process.exit(accept2.TL ? 0 : 1);
