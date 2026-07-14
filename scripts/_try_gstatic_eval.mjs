import { readFileSync, writeFileSync } from "node:fs";
import { CookieJar, resolveProxy, installProxy, jarFetch, absUrl } from "../src/httpJar.js";
import { extractAccountsSignInUiScriptUrl, extractBotguardPack } from "../src/botguardMint.js";
import { createFingerprintEnv, OPENAUTH, CHROME_UA } from "../src/env.js";
import { fetch as ufetch, getGlobalDispatcher } from "undici";
import { parseAccounts } from "../src/accountParser.js";

const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());
const jar = new CookieJar();
const authUrl = OPENAUTH.authorizeBase + "ma" + Math.random().toString(36).slice(2);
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
const gstaticUrl = extractAccountsSignInUiScriptUrl(html);
console.log("url", gstaticUrl);

const headers = {
  "User-Agent": CHROME_UA,
  Accept: "*/*",
  "Accept-Language": "zh-CN,zh;q=0.9",
  Referer: pageUrl,
  Cookie: jar.header(pageUrl) || "",
};
const res = await ufetch(gstaticUrl, { headers, dispatcher: getGlobalDispatcher() });
const bundle = await res.text();
console.log("fetch", res.status, bundle.length, bundle.slice(0, 80));

const { window: w } = await createFingerprintEnv({
  url: pageUrl,
  html: html.replace(/<script\b([^>]*)\bsrc\s*=\s*(["'])[^"']*\2([^>]*)>\s*<\/script>/gi, ""),
});
// inject AF_initDataCallback stubs that identity page has
try {
  w.eval(`
    window.AF_initDataCallback = window.AF_initDataCallback || function(o){
      window.AF_data = window.AF_data || {};
      if(o && o.key) window.AF_data[o.key] = o;
    };
    window.WIZ_global_data = window.WIZ_global_data || {};
  `);
} catch (e) {
  console.log("stub err", e.message);
}

let evalErr = null;
try {
  w.eval(bundle);
} catch (e) {
  evalErr = e.message + "\n" + (e.stack || "").slice(0, 400);
}
console.log("after gstatic", {
  evalErr,
  botguard: typeof w.botguard,
  botguardA: typeof w.botguard?.a,
  keys: Object.keys(w).filter((k) => /bot|bg|guard|wiz|AF_/i.test(k)).slice(0, 30),
});

// fallback interpreter
if (!w.botguard?.a) {
  const pack = extractBotguardPack(html);
  try {
    w.eval(pack.interpreter);
  } catch (e) {
    console.log("interp err", e.message);
  }
  console.log("after interp", { botguardA: typeof w.botguard?.a });
}
