/**
 * Fix gstatic Error:ib by providing _F_jsUrl / loading base-js module chain
 * so AccountsSignInUi can init real window.botguard (not ds:4 interpreter alone).
 */
import { readFileSync, writeFileSync } from "node:fs";
import {
  CookieJar,
  resolveProxy,
  installProxy,
  jarFetch,
  absUrl,
  batchUrl,
  batchBody,
  googleBatch,
} from "../src/httpJar.js";
import {
  extractBotguardPack,
  extractWizContext,
  extractAccountsSignInUiScriptUrl,
} from "../src/botguardMint.js";
import {
  buildMi613eParams,
  assertMiAcceptsToken,
} from "../src/protocolLoginZero.js";
import { createFingerprintEnv, OPENAUTH, RPC, CHROME_UA } from "../src/env.js";
import { parseAccounts } from "../src/accountParser.js";
import { fetch as ufetch, getGlobalDispatcher } from "undici";

const SCRATCH =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());

async function fetchText(url, cookie, referer) {
  const res = await ufetch(url, {
    headers: {
      "User-Agent": CHROME_UA,
      Accept: "*/*",
      "Accept-Language": "zh-CN,zh;q=0.9",
      Referer: referer || "https://accounts.google.com/",
      Cookie: cookie || "",
    },
    dispatcher: getGlobalDispatcher(),
  });
  if (!res.ok) throw new Error("HTTP " + res.status + " " + url.slice(0, 80));
  return res.text();
}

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
const wiz = extractWizContext(html, pageUrl);
const pack = extractBotguardPack(html);
const gstaticUrl = extractAccountsSignInUiScriptUrl(html);
const cookie = jar.header(pageUrl);

// Find base-js / _F_jsUrl seeds in HTML
const fJsUrl = (html.match(/_F_jsUrl['"]?\s*[:=]\s*['"]([^'"]+)/) || [])[1];
const baseJs = (html.match(/https:\/\/www\.gstatic\.com\/_\/ss\/[^"']+base[^"']*\.js/) ||
  html.match(/https:\/\/www\.gstatic\.com\/_\/mss\/boq-identity\/[^"']+/) ||
  [])[0];
const allScriptSrc = [...html.matchAll(/src=["'](https:\/\/www\.gstatic\.com\/[^"']+)["']/g)].map(
  (m) => m[1]
);
const out = {
  gstaticUrl,
  fJsUrl,
  baseJs,
  scriptSrcN: allScriptSrc.length,
  scriptSrcSample: allScriptSrc.slice(0, 12),
};

const htmlOpt = html.replace(
  /<script\b([^>]*)\bsrc\s*=\s*(["'])[^"']*\2([^>]*)>\s*<\/script>/gi,
  ""
);
const { window: w } = await createFingerprintEnv({ url: pageUrl, html: htmlOpt });

// cookies
for (const part of (cookie || "").split(";")) {
  const t = part.trim();
  if (t) {
    try {
      w.document.cookie = t + "; path=/";
    } catch {}
  }
}

// Google bootstrap globals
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
window.BOQ_loadedInitialJS = true;
`);

// Seed _F_jsUrl from HTML or gstatic URL itself
if (fJsUrl) {
  w.eval(`_.ia = _.ia || {}; _.ia._F_jsUrl = ${JSON.stringify(fJsUrl)};`);
} else if (gstaticUrl) {
  // Some builds use empty string for same-bundle; provide gstatic as base
  w.eval(`
    window._ = window._ || {};
    _.ia = _.ia || {};
    _.ia._F_jsUrl = ${JSON.stringify(gstaticUrl)};
  `);
}

// Eval inline scripts from HTML (AF_initDataCallback dumps)
const scriptRe = /<script(\s[^>]*)?>([\s\S]*?)<\/script>/gi;
let m;
let inlineOk = 0;
let inlineFail = 0;
while ((m = scriptRe.exec(html))) {
  if (/\bsrc\s*=/i.test(m[1] || "")) continue;
  const code = m[2];
  if (!code || code.trim().length < 5) continue;
  try {
    w.eval(code);
    inlineOk++;
  } catch {
    inlineFail++;
  }
}
out.inlineOk = inlineOk;
out.inlineFail = inlineFail;

// Dynamic script loader: when module manager requests scripts, fetch+eval
const loaded = new Set();
async function loadScript(url) {
  if (!url || loaded.has(url)) return;
  loaded.add(url);
  try {
    const abs = url.startsWith("http") ? url : new URL(url, "https://www.gstatic.com").href;
    const text = await fetchText(abs, cookie, pageUrl);
    w.eval(text);
    return { url: abs, ok: true, len: text.length };
  } catch (e) {
    return { url, ok: false, err: e.message };
  }
}

// Hook document.createElement('script') to capture dynamic loads
const createEl = w.document.createElement.bind(w.document);
const pendingScripts = [];
w.document.createElement = function (tag, ...rest) {
  const el = createEl(tag, ...rest);
  if (String(tag).toLowerCase() === "script") {
    let src = "";
    Object.defineProperty(el, "src", {
      get() {
        return src;
      },
      set(v) {
        src = String(v || "");
        pendingScripts.push(src);
        // async load
        loadScript(src).then((res) => {
          out.lastDyn = res;
          try {
            el.onload && el.onload();
          } catch {}
        });
      },
      configurable: true,
    });
  }
  return el;
};

// Also try loading all gstatic script srcs from HTML first (module deps)
const loadLog = [];
for (const src of allScriptSrc) {
  // skip css
  if (!src.includes(".js") && !src.includes("/js/")) continue;
  const res = await loadScript(src);
  loadLog.push(res);
}
out.preloaded = loadLog.length;
out.preloadOk = loadLog.filter((x) => x?.ok).length;

// Main AccountsSignInUi bundle
let gstaticErr = null;
if (gstaticUrl) {
  try {
    const bundle = await fetchText(gstaticUrl, cookie, pageUrl);
    out.gstaticLen = bundle.length;
    try {
      w.eval(bundle);
      out.gstaticOk = true;
    } catch (e) {
      gstaticErr = e.message;
      out.gstaticOk = false;
      out.gstaticErr = e.message;
      out.gstaticStack = String(e.stack || "")
        .split("\n")
        .slice(0, 8);
    }
  } catch (e) {
    out.gstaticFetchErr = e.message;
  }
}

// Wait a bit for dynamic modules
await new Promise((r) => setTimeout(r, 2000));
// drain pending
for (const s of pendingScripts.slice()) {
  await loadScript(s);
}
await new Promise((r) => setTimeout(r, 1000));

out.hasBg = typeof w.botguard;
out.hasBgA = typeof w.botguard?.a;
out.pendingN = pendingScripts.length;
out.loadedN = loaded.size;
out.loadedSample = [...loaded].slice(0, 15);

// fallback interpreter if needed
if (typeof w.botguard?.a !== "function") {
  try {
    w.eval(pack.interpreter);
    out.interpFallback = true;
  } catch (e) {
    out.interpErr = e.message;
  }
}
out.hasBgA2 = typeof w.botguard?.a;

// type email + mint
const body = w.document.body;
let el = w.document.querySelector("#identifierId");
if (!el) {
  el = w.document.createElement("input");
  el.id = "identifierId";
  el.type = "text";
  body.appendChild(el);
}
el.value = acc.email;
el.setAttribute("data-initial-value", acc.email);

let token = null;
if (typeof w.botguard?.a === "function") {
  const emptyFns = [() => {}, () => {}, () => {}, () => {}];
  token = await new Promise((resolve) => {
    const t = setTimeout(() => resolve(null), 16000);
    let snap = null;
    try {
      w.botguard.a(
        pack.program,
        (s) => {
          snap = s;
        },
        true,
        undefined,
        () => {},
        [[], []],
        "",
        false,
        emptyFns
      );
    } catch (e) {
      out.aErr = e.message;
    }
    setTimeout(() => {
      if (typeof snap === "function") {
        try {
          snap((tok) => {
            clearTimeout(t);
            resolve(tok);
          }, [null, null, null, null]);
        } catch (e) {
          out.snapErr = e.message;
          clearTimeout(t);
          resolve(null);
        }
      } else {
        clearTimeout(t);
        resolve(null);
      }
    }, 4000);
  });
}
out.tokenLen = token ? String(token).length : 0;
out.bang = !!(token && String(token).startsWith("!") && token.length > 800);
out.tokenHead = token ? String(token).slice(0, 48) : null;

if (out.bang) {
  const miParams = buildMi613eParams({
    email: acc.email,
    bgToken: token,
    wiz,
  });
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
  const miText = await miRes.text();
  Object.assign(out, assertMiAcceptsToken(miText));
  out.miStatus = miRes.status;
}

writeFileSync(SCRATCH + "/gstatic_basejs_fix.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
process.exit(out.TL ? 0 : 1);
