/**
 * Extract base-js URL from identifier HTML and how Chrome sets _F_jsUrl.
 * Then try gstatic with proper base-js / _F_jsUrl seeding.
 */
import { readFileSync, writeFileSync } from "node:fs";
import {
  CookieJar, resolveProxy, installProxy, jarFetch, absUrl,
} from "../src/httpJar.js";
import { extractAccountsSignInUiScriptUrl, extractBotguardPack } from "../src/botguardMint.js";
import { createFingerprintEnv, OPENAUTH, CHROME_UA } from "../src/env.js";
import { parseAccounts } from "../src/accountParser.js";
import { fetch as ufetch, getGlobalDispatcher } from "undici";

const SCRATCH =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer";
parseAccounts(readFileSync("测试账号.txt", "utf8"));
installProxy(resolveProxy());

const jar = new CookieJar();
const authUrl = OPENAUTH.authorizeBase + "bj" + Math.random().toString(36).slice(2);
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

// Find all script srcs
const srcs = [...html.matchAll(/<script[^>]+src=["']([^"']+)["']/gi)].map((m) => m[1]);
const baseJs = srcs.filter((s) => /base[_-]?js|\/js\//i.test(s) || s.includes("gstatic"));
const idBase = [...html.matchAll(/id=["']([^"']*base[^"']*)["']/gi)].map((m) => m[0]);
const fjs = html.match(/_F_jsUrl[^;]{0,200}/g);
const baseHref = html.match(/<base[^>]+href=["']([^"']+)["']/i);

// Look for script id=base-js
const baseJsTag = html.match(/<script[^>]*id=["']base-js["'][^>]*>/i);
const baseJsSrc = html.match(/id=["']base-js["'][^>]*src=["']([^"']+)["']/i)
  || html.match(/src=["']([^"']+)["'][^>]*id=["']base-js["']/i);

const gstaticUrl = extractAccountsSignInUiScriptUrl(html);

const out = {
  pageUrl: pageUrl.slice(0, 120),
  scriptSrcsN: srcs.length,
  scriptSrcs: srcs.slice(0, 15),
  baseJsCandidates: baseJs.slice(0, 10),
  baseJsTag: baseJsTag?.[0]?.slice(0, 200),
  baseJsSrc: baseJsSrc?.[1],
  fjs,
  baseHref: baseHref?.[1],
  gstaticUrl: gstaticUrl?.slice(0, 150),
  // snippet around base-js in html
  baseJsContext: (() => {
    const i = html.indexOf("base-js");
    return i >= 0 ? html.slice(Math.max(0, i - 100), i + 200) : null;
  })(),
  fJsUrlContext: (() => {
    const i = html.indexOf("_F_jsUrl");
    return i >= 0 ? html.slice(Math.max(0, i - 50), i + 250) : null;
  })(),
};
writeFileSync(SCRATCH + "/base_js_extract.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));

// Try: set _F_jsUrl to gstatic url before eval, and inject <script id=base-js src=...>
process.env.OPENCODE_NO_ERROR_WRAP = "1";
const htmlOpt = html.replace(
  /<script\b([^>]*)\bsrc\s*=\s*(["'])[^"']*\2([^>]*)>\s*<\/script>/gi,
  ""
);
const { window: w } = await createFingerprintEnv({ url: pageUrl, html: htmlOpt });
w.Error = globalThis.Error;
w.TypeError = globalThis.TypeError;

// seed
const jsUrl = baseJsSrc?.[1] || gstaticUrl;
w.eval(`
window._F_jsUrl = ${JSON.stringify(jsUrl)};
window.WIZ_global_data = window.WIZ_global_data || {};
window.AF_initDataCallback = window.AF_initDataCallback || function(o){
  window.AF_data = window.AF_data || {};
  if (o && o.key) window.AF_data[o.key] = o;
};
window._F_installCss = window._F_installCss || function(){};
`);
// inject fake base-js element with matching href
const el = w.document.createElement("script");
el.id = "base-js";
el.src = jsUrl;
w.document.head.appendChild(el);
// also set location properly
console.log("_F_jsUrl", w._F_jsUrl?.slice?.(0, 80), "base-js src", w.document.getElementById("base-js")?.src?.slice?.(0, 80));

// run inlines
const scriptRe = /<script(\s[^>]*)?>([\s\S]*?)<\/script>/gi;
let mm;
while ((mm = scriptRe.exec(html))) {
  if (/\bsrc\s*=/i.test(mm[1] || "")) continue;
  const code = mm[2];
  if (!code || code.trim().length < 5) continue;
  try {
    w.eval(code);
  } catch {}
}

const res = await ufetch(gstaticUrl, {
  headers: {
    "User-Agent": CHROME_UA,
    Accept: "*/*",
    Referer: pageUrl,
    Cookie: jar.header(pageUrl) || "",
  },
  dispatcher: getGlobalDispatcher(),
});
const bundle = await res.text();
let err = null;
let stack = null;
try {
  w.eval(bundle);
} catch (e) {
  err = e.message;
  stack = String(e.stack || "").split("\n").slice(0, 12);
}
console.log("gstatic after seed", {
  err,
  stack,
  botguard: typeof w.botguard,
  botguardA: typeof w.botguard?.a,
  defaultUi: typeof w.default_AccountsSignInUi,
});
writeFileSync(
  SCRATCH + "/gstatic_seed_try.json",
  JSON.stringify(
    {
      jsUrl: jsUrl?.slice(0, 150),
      err,
      stack,
      botguard: typeof w.botguard,
      botguardA: typeof w.botguard?.a,
    },
    null,
    2
  )
);
