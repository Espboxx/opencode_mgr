/**
 * Force xga() true + fix yga return so gstatic AccountsSignInUi inits botguard.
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

const jar = new CookieJar();
const authUrl = OPENAUTH.authorizeBase + "xf" + Math.random().toString(36).slice(2);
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

const res = await ufetch(gstaticUrl, {
  headers: {
    "User-Agent": CHROME_UA,
    Accept: "*/*",
    Referer: pageUrl,
    Cookie: cookie || "",
  },
  dispatcher: getGlobalDispatcher(),
});
let bundle = await res.text();

// Extract xga / yga definitions context
const xgaAt = bundle.indexOf("xga=function");
const ygaAt = bundle.indexOf("yga=function");
const snipX = xgaAt >= 0 ? bundle.slice(xgaAt, xgaAt + 400) : null;
const snipY = ygaAt >= 0 ? bundle.slice(ygaAt, ygaAt + 500) : null;

// Force-patch strategies
let patched = bundle;
const applied = [];

// 1) Make xga always return true
if (xgaAt >= 0) {
  // xga=function(a){...}
  const end = patched.indexOf("};", xgaAt);
  if (end > xgaAt && end - xgaAt < 800) {
    const orig = patched.slice(xgaAt, end + 2);
    patched =
      patched.slice(0, xgaAt) +
      "xga=function(a){return true;};" +
      patched.slice(end + 2);
    applied.push("xga_true:" + orig.slice(0, 80));
  }
}

// 2) yga: ensure always returns a string URL
// From diag: yga uses _.ia._F_jsUrl or "base-js"
if (ygaAt >= 0) {
  // After xga patch, ygaAt may have shifted — re-find
  const y2 = patched.indexOf("yga=function");
  if (y2 >= 0) {
    const end = patched.indexOf("};", y2);
    if (end > y2 && end - y2 < 1200) {
      const orig = patched.slice(y2, end + 2);
      patched =
        patched.slice(0, y2) +
        'yga=function(a){return a||"https://accounts.google.com/";};' +
        patched.slice(end + 2);
      applied.push("yga_force:" + orig.slice(0, 80));
    }
  }
}

// 3) still kill remaining throw Error("ib")
if (patched.includes('throw Error("ib")')) {
  patched = patched.split('throw Error("ib")').join("void 0");
  applied.push("throw_ib");
}

const out = { snipX, snipY, applied, bundleLen: bundle.length, patchedLen: patched.length };

const htmlOpt = html.replace(
  /<script\b([^>]*)\bsrc\s*=\s*(["'])[^"']*\2([^>]*)>\s*<\/script>/gi,
  ""
);
const { window: w } = await createFingerprintEnv({ url: pageUrl, html: htmlOpt });
for (const part of (cookie || "").split(";")) {
  const t = part.trim();
  if (t) {
    try {
      w.document.cookie = t + "; path=/";
    } catch {}
  }
}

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
window._ = window._ || {};
_.ia = _.ia || {};
_.ia._F_jsUrl = ${JSON.stringify(gstaticUrl)};
// base-js element present
(function(){
  var s = document.createElement('script');
  s.id = 'base-js';
  s.src = ${JSON.stringify(gstaticUrl)};
  document.documentElement.appendChild(s);
})();
`);

const scriptRe = /<script(\s[^>]*)?>([\s\S]*?)<\/script>/gi;
let m;
let inlineOk = 0;
while ((m = scriptRe.exec(html))) {
  if (/\bsrc\s*=/i.test(m[1] || "")) continue;
  const code = m[2];
  if (!code || code.trim().length < 5) continue;
  try {
    w.eval(code);
    inlineOk++;
  } catch {}
}
out.inlineOk = inlineOk;

// dynamic script loader
const loaded = new Set();
const createEl = w.document.createElement.bind(w.document);
w.document.createElement = function (tag, ...rest) {
  const el = createEl(tag, ...rest);
  if (String(tag).toLowerCase() === "script") {
    let src = "";
    Object.defineProperty(el, "src", {
      get: () => src,
      set: (v) => {
        src = String(v || "");
        (async () => {
          if (!src || loaded.has(src)) return;
          loaded.add(src);
          try {
            const abs = src.startsWith("http")
              ? src
              : new URL(src, "https://www.gstatic.com").href;
            const tr = await ufetch(abs, {
              headers: {
                "User-Agent": CHROME_UA,
                Referer: pageUrl,
                Cookie: cookie || "",
              },
              dispatcher: getGlobalDispatcher(),
            });
            const t = await tr.text();
            w.eval(t);
            try {
              el.onload && el.onload();
            } catch {}
          } catch (e) {
            try {
              el.onerror && el.onerror(e);
            } catch {}
          }
        })();
      },
      configurable: true,
    });
  }
  return el;
};

try {
  w.eval(patched);
  out.gstaticOk = true;
} catch (e) {
  out.gstaticOk = false;
  out.gstaticErr = e.message;
  out.gstaticStack = String(e.stack || "")
    .split("\n")
    .slice(0, 12);
}

await new Promise((r) => setTimeout(r, 2500));

out.hasBg = typeof w.botguard;
out.hasBgA = typeof w.botguard?.a;
out.bgKeys = w.botguard ? Object.keys(w.botguard).slice(0, 30) : [];
out.loadedN = loaded.size;
out.loaded = [...loaded].slice(0, 20);

// list interesting window keys
out.winKeys = Object.getOwnPropertyNames(w)
  .filter((k) => /bot|guard|bg|wiz|AF_|boq|Module/i.test(k))
  .slice(0, 40);

if (typeof w.botguard?.a !== "function") {
  try {
    w.eval(pack.interpreter);
    out.interp = true;
  } catch (e) {
    out.interpErr = e.message;
  }
}
out.hasBgA2 = typeof w.botguard?.a;

let el = w.document.querySelector("#identifierId");
if (!el) {
  el = w.document.createElement("input");
  el.id = "identifierId";
  el.type = "text";
  w.document.body.appendChild(el);
}
el.value = acc.email;
el.setAttribute("data-initial-value", acc.email);

let token = null;
if (typeof w.botguard?.a === "function") {
  const emptyFns = [() => {}, () => {}, () => {}, () => {}];
  token = await new Promise((resolve) => {
    const t = setTimeout(() => resolve(null), 18000);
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
          return;
        } catch (e) {
          out.snapErr = e.message;
        }
      }
      clearTimeout(t);
      resolve(null);
    }, 5000);
  });
}

out.tokenLen = token ? String(token).length : 0;
out.bang = !!(token && String(token).startsWith("!") && token.length > 800);
out.tokenHead = token ? String(token).slice(0, 48) : null;

if (out.bang) {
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
  const miText = await miRes.text();
  Object.assign(out, assertMiAcceptsToken(miText));
  out.miStatus = miRes.status;
}

writeFileSync(SCRATCH + "/gstatic_xga_force.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
process.exit(out.TL ? 0 : 1);
