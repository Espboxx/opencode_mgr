/**
 * After gstatic seed (no ib), wait for async module loads and see if botguard appears.
 * Then mint + MI.
 */
import { readFileSync, writeFileSync } from "node:fs";
import {
  CookieJar, resolveProxy, installProxy, jarFetch, absUrl, batchUrl, batchBody, googleBatch,
} from "../src/httpJar.js";
import {
  extractBotguardPack, extractWizContext, extractAccountsSignInUiScriptUrl,
} from "../src/botguardMint.js";
import { createFingerprintEnv, OPENAUTH, RPC, CHROME_UA } from "../src/env.js";
import { assertMiAcceptsToken, buildMi613eParams } from "../src/protocolLoginZero.js";
import { parseAccounts } from "../src/accountParser.js";
import { fetch as ufetch, getGlobalDispatcher } from "undici";

const SCRATCH =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());

const jar = new CookieJar();
const authUrl = OPENAUTH.authorizeBase + "gw" + Math.random().toString(36).slice(2);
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
const baseJsSrc =
  (html.match(/id=["']base-js["'][^>]*src=["']([^"']+)["']/i) ||
    html.match(/src=["']([^"']+)["'][^>]*id=["']base-js["']/i) ||
    [])[1] || gstaticUrl;

// Track dynamic script loads
const loaded = [];
const htmlOpt = html.replace(
  /<script\b([^>]*)\bsrc\s*=\s*(["'])[^"']*\2([^>]*)>\s*<\/script>/gi,
  ""
);
const { window: w } = await createFingerprintEnv({ url: pageUrl, html: htmlOpt });

// Intercept createElement('script') and appendChild to fetch+eval modules
const origCreate = w.document.createElement.bind(w.document);
w.document.createElement = function (tag, ...rest) {
  const el = origCreate(tag, ...rest);
  if (String(tag).toLowerCase() === "script") {
    let _src = "";
    Object.defineProperty(el, "src", {
      configurable: true,
      get() {
        return _src;
      },
      set(v) {
        _src = String(v || "");
        // schedule fetch
        if (_src && _src.startsWith("http")) {
          queueMicrotask(async () => {
            try {
              loaded.push({ src: _src.slice(0, 100), stage: "fetch" });
              const res = await ufetch(_src, {
                headers: {
                  "User-Agent": CHROME_UA,
                  Accept: "*/*",
                  Referer: pageUrl,
                  Cookie: jar.header(pageUrl) || "",
                },
                dispatcher: getGlobalDispatcher(),
              });
              const code = await res.text();
              loaded.push({ src: _src.slice(0, 100), stage: "eval", len: code.length, status: res.status });
              try {
                w.eval(code);
                loaded.push({ src: _src.slice(0, 100), stage: "ok" });
              } catch (e) {
                loaded.push({ src: _src.slice(0, 100), stage: "eval-err", err: e.message });
              }
              // fire load
              try {
                el.onload?.(new w.Event("load"));
                el.dispatchEvent(new w.Event("load"));
              } catch {}
            } catch (e) {
              loaded.push({ src: _src.slice(0, 100), stage: "fetch-err", err: e.message });
              try {
                el.onerror?.(new w.Event("error"));
              } catch {}
            }
          });
        }
      },
    });
  }
  return el;
};

// seed
w.eval(`
window._F_jsUrl = ${JSON.stringify(baseJsSrc)};
window.WIZ_global_data = window.WIZ_global_data || {};
window.AF_initDataCallback = window.AF_initDataCallback || function(o){
  window.AF_data = window.AF_data || {};
  if (o && o.key) window.AF_data[o.key] = o;
};
window._F_installCss = window._F_installCss || function(){};
window.BOQ_loadedInitialJS = false;
`);
const baseEl = w.document.createElement("script");
baseEl.id = "base-js";
// set src via attribute to avoid our setter double-fetch of main bundle
baseEl.setAttribute("src", baseJsSrc);
// manually set property without fetch
Object.defineProperty(baseEl, "src", { value: baseJsSrc, writable: true });
w.document.head.appendChild(baseEl);

// cookies
for (const part of (jar.header(pageUrl) || "").split(";")) {
  const t = part.trim();
  if (t) try { w.document.cookie = t + "; path=/"; } catch {}
}

// inlines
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

// fetch main gstatic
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
let mainErr = null;
try {
  w.eval(bundle);
} catch (e) {
  mainErr = e.message;
}
console.log("main eval", mainErr, "bg", typeof w.botguard?.a);

// wait for dynamic modules
for (let i = 0; i < 20; i++) {
  await new Promise((r) => setTimeout(r, 250));
  if (typeof w.botguard?.a === "function") break;
}
console.log("after wait bg", typeof w.botguard?.a, "loaded", loaded.length);

// if still no bg, interpreter fallback
let loadVia = typeof w.botguard?.a === "function" ? "gstatic" : "none";
if (typeof w.botguard?.a !== "function") {
  try {
    w.eval(pack.interpreter);
    loadVia = "interpreter";
  } catch (e) {
    loadVia = "fail:" + e.message;
  }
}

// mint
let id = w.document.querySelector("#identifierId");
if (!id) {
  id = w.document.createElement("input");
  id.id = "identifierId";
  id.type = "text";
  w.document.body.appendChild(id);
}
id.value = acc.email;
id.setAttribute("data-initial-value", acc.email);
const bg = w.botguard;
const token = await new Promise((resolve) => {
  if (!bg?.a) return resolve(null);
  const t = setTimeout(() => resolve(null), 18000);
  let snap = null;
  try {
    bg.a(
      pack.program,
      (s) => {
        if (typeof s === "function") snap = s;
      },
      true,
      undefined,
      () => {},
      [[], []],
      "",
      false,
      [() => {}, () => {}, () => {}, () => {}]
    );
  } catch (e) {
    clearTimeout(t);
    return resolve(null);
  }
  setTimeout(() => {
    if (typeof snap === "function") {
      snap((tok) => {
        clearTimeout(t);
        resolve(String(tok));
      }, [null, null, null, null]);
    } else {
      clearTimeout(t);
      resolve(null);
    }
  }, 3500);
});

const bang = !!(token && token.startsWith("!") && token.length > 800 && !token.startsWith("!uOa"));
let accept = { TL: false, uicd: null };
if (bang) {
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
  const text = await miRes.text();
  accept = assertMiAcceptsToken(text);
}

const out = {
  mainErr,
  loadVia,
  loadedN: loaded.length,
  loaded: loaded.slice(0, 20),
  hasBg: typeof w.botguard?.a,
  bang,
  tokenLen: token?.length,
  tokenHead: token?.slice(0, 48),
  ...accept,
};
writeFileSync(SCRATCH + "/gstatic_module_wait.json", JSON.stringify(out, null, 2));
writeFileSync(
  SCRATCH + "/mint-accept.json",
  JSON.stringify(
    {
      engine: "jsdom",
      bang,
      tokenLen: token?.length || 0,
      tokenHead: token?.slice(0, 48) || null,
      TL: !!accept.TL,
      uicd: !!accept.uicd,
      loadVia,
      mode: "gstatic-module-loader",
      ts: Date.now(),
    },
    null,
    2
  )
);
console.log(JSON.stringify(out, null, 2));
process.exit(accept.TL ? 0 : 1);
