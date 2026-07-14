/**
 * Instrument Navigator.prototype.userAgent on BOTH chrome and jsdom during mint.
 * Proto-level only (Chrome layout).
 */
import { readFileSync, writeFileSync } from "node:fs";
import puppeteer from "puppeteer";
import {
  CookieJar, resolveProxy, installProxy, jarFetch, absUrl, batchUrl, batchBody, googleBatch,
} from "../src/httpJar.js";
import { extractBotguardPack, extractWizContext } from "../src/botguardMint.js";
import { createFingerprintEnv, OPENAUTH, RPC, CHROME_UA } from "../src/env.js";
import { assertMiAcceptsToken, buildMi613eParams } from "../src/protocolLoginZero.js";
import { parseAccounts } from "../src/accountParser.js";

const SCRATCH =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());

// --- jsdom ---
const jar = new CookieJar();
const authUrl = OPENAUTH.authorizeBase + "u3" + Math.random().toString(36).slice(2);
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

let uaHits = 0;
let dateHits = 0;
const d = Object.getOwnPropertyDescriptor(w.Navigator.prototype, "userAgent");
if (d?.get) {
  Object.defineProperty(w.Navigator.prototype, "userAgent", {
    configurable: true,
    enumerable: true,
    get() {
      uaHits++;
      return d.get.call(this);
    },
  });
}
const OD = w.Date.now;
w.Date.now = function () {
  dateHits++;
  return OD();
};
// also instrument screen proto
const scrHits = {};
for (const k of ["width", "height", "availWidth", "availHeight", "colorDepth"]) {
  const sd = Object.getOwnPropertyDescriptor(w.Screen.prototype, k);
  if (sd?.get) {
    Object.defineProperty(w.Screen.prototype, k, {
      configurable: true,
      enumerable: true,
      get() {
        scrHits[k] = (scrHits[k] || 0) + 1;
        return sd.get.call(this);
      },
    });
  }
}

w.eval(pack.interpreter);
const el = w.document.createElement("input");
el.id = "identifierId";
el.type = "text";
w.document.body.appendChild(el);
el.value = acc.email;
el.setAttribute("data-initial-value", acc.email);

const token = await new Promise((resolve) => {
  const t = setTimeout(() => resolve(null), 18000);
  let snap = null;
  w.botguard.a(
    pack.program,
    (s) => { if (typeof s === "function") snap = s; },
    true,
    undefined,
    () => {},
    [[], []],
    "",
    false,
    [() => {}, () => {}, () => {}, () => {}]
  );
  setTimeout(() => {
    if (typeof snap === "function") {
      snap((tok) => { clearTimeout(t); resolve(tok); }, [null, null, null, null]);
    } else {
      clearTimeout(t);
      resolve(null);
    }
  }, 4500);
});

let accept = null;
if (token && String(token).startsWith("!") && token.length > 800) {
  const miParams = buildMi613eParams({ email: acc.email, bgToken: token, wiz });
  const miUrl = batchUrl({
    rpcids: RPC.email,
    sourcePath: RPC.sourceIdentifier,
    fSid: wiz.fSid,
    bl: wiz.bl,
    dsh: wiz.dsh,
    hl: "zh-CN",
  });
  const miBody = batchBody(RPC.email, miParams, wiz.at);
  const miRes = await googleBatch(jar, {
    url: miUrl,
    dsh: wiz.dsh,
    body: miBody,
    referer: pageUrl,
  });
  accept = assertMiAcceptsToken(await miRes.text());
  writeFileSync(
    SCRATCH + "/mint-accept.json",
    JSON.stringify(
      {
        engine: "jsdom",
        bang: true,
        tokenLen: token.length,
        tokenHead: token.slice(0, 48),
        ...accept,
        miStatus: miRes.status,
        uaHits,
        dateHits,
        scrHits,
        via: "proto-nav",
        ts: Date.now(),
      },
      null,
      2
    )
  );
}

const out = {
  uaHits,
  dateHits,
  scrHits,
  bang: !!(token && String(token).startsWith("!")),
  tokenLen: token?.length,
  accept,
  ua: w.navigator.userAgent.slice(0, 50),
};
writeFileSync(SCRATCH + "/ua_hits_mint.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
process.exit(accept?.TL ? 0 : 1);
