/**
 * Diagnose gstatic eval ib — fix bare botguard ReferenceError in probe.
 */
import { readFileSync, writeFileSync } from "node:fs";
import {
  CookieJar, resolveProxy, installProxy, jarFetch, absUrl,
} from "../src/httpJar.js";
import {
  extractBotguardPack, extractAccountsSignInUiScriptUrl,
} from "../src/botguardMint.js";
import { createFingerprintEnv, OPENAUTH, CHROME_UA } from "../src/env.js";
import { parseAccounts } from "../src/accountParser.js";
import { fetch as ufetch, getGlobalDispatcher } from "undici";

const SCRATCH =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer";
parseAccounts(readFileSync("测试账号.txt", "utf8"));
installProxy(resolveProxy());

const jar = new CookieJar();
const authUrl = OPENAUTH.authorizeBase + "ib" + Math.random().toString(36).slice(2);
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
const pack = extractBotguardPack(html);

process.env.OPENCODE_NO_ERROR_WRAP = "1";
const htmlOpt = html.replace(
  /<script\b([^>]*)\bsrc\s*=\s*(["'])[^"']*\2([^>]*)>\s*<\/script>/gi,
  ""
);
const { window: w } = await createFingerprintEnv({ url: pageUrl, html: htmlOpt });

// Restore REAL Error for diagnosis (host Error)
const HostError = globalThis.Error;
w.Error = HostError;
w.TypeError = globalThis.TypeError;
w.ReferenceError = globalThis.ReferenceError;

w.eval(`
window.WIZ_global_data = window.WIZ_global_data || {};
window.AF_initDataCallback = window.AF_initDataCallback || function(o){
  window.AF_data = window.AF_data || {};
  if (o && o.key) window.AF_data[o.key] = o;
};
window.AF_initDataKeys = window.AF_initDataKeys || [];
window.AF_dataServiceRequests = window.AF_dataServiceRequests || {};
window.AF_initDataChunkQueue = window.AF_initDataChunkQueue || [];
window._F_installCss = window._F_installCss || function(){};
`);

const scriptRe = /<script(\s[^>]*)?>([\s\S]*?)<\/script>/gi;
let m;
const inlineResults = [];
let idx = 0;
while ((m = scriptRe.exec(html))) {
  const attrs = m[1] || "";
  if (/\bsrc\s*=/i.test(attrs)) continue;
  const code = m[2];
  if (!code || code.trim().length < 5) continue;
  idx++;
  try {
    w.eval(code);
    inlineResults.push({ i: idx, ok: true, len: code.length });
  } catch (e) {
    inlineResults.push({
      i: idx,
      ok: false,
      len: code.length,
      head: code.slice(0, 80).replace(/\n/g, " "),
      err: e.message,
      name: e.name,
      stack: String(e.stack || "").split("\n").slice(0, 8),
    });
  }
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
console.log("fetch", res.status, bundle.length, "inline", inlineResults.length);

// Search bundle for throw "ib" or similar
const ibHits = [];
const re = /throw\s+[^;]{0,40}\bib\b|Error\(["']ib["']\)|["']ib["']\s*[,)]/g;
let hm;
while ((hm = re.exec(bundle)) && ibHits.length < 5) {
  ibHits.push({ at: hm.index, snip: bundle.slice(Math.max(0, hm.index - 80), hm.index + 120) });
}

let gstaticErr = null;
let gstaticStack = null;
let gstaticName = null;
try {
  w.eval(bundle);
} catch (e) {
  gstaticErr = e.message;
  gstaticName = e.name;
  gstaticStack = String(e.stack || "").split("\n").slice(0, 20);
  // also dump own props
  try {
    gstaticStack.push("keys:" + Object.keys(e).join(","));
    gstaticStack.push("toString:" + String(e));
  } catch {}
}

const after = {
  botguard: typeof w.botguard,
  botguardA: typeof w.botguard?.a,
  wizN: Object.keys(w.WIZ_global_data || {}).length,
  afN: Object.keys(w.AF_data || {}).length,
  defaultUi: typeof w.default_AccountsSignInUi,
  hasBgGlobal: "botguard" in w,
};

// try interpreter
let interpOk = false;
if (typeof w.botguard?.a !== "function") {
  try {
    w.eval(pack.interpreter);
    interpOk = typeof w.botguard?.a === "function";
  } catch (e) {
    interpOk = e.message;
  }
} else interpOk = true;

const out = {
  inlineOk: inlineResults.filter((x) => x.ok).length,
  inlineFail: inlineResults.filter((x) => !x.ok),
  gstaticErr,
  gstaticName,
  gstaticStack,
  ibHits,
  after,
  interpOk,
  // What does WIZ look like after inline?
  wizSample: (() => {
    try {
      const k = Object.keys(w.WIZ_global_data || {}).slice(0, 15);
      return k;
    } catch {
      return [];
    }
  })(),
};
writeFileSync(SCRATCH + "/gstatic_ib_diag.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
