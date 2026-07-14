/**
 * Correct gstatic loader: base-js element + resolve module URLs against gstatic base.
 * Goal: window.botguard.a from real AccountsSignInUi, then MI TL.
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
  if (!res.ok) throw new Error("HTTP " + res.status + " " + url.slice(0, 100));
  return res.text();
}

/** Resolve script src the way Chrome does against base-js directory. */
function resolveModuleUrl(src, baseJsUrl) {
  const s = String(src || "");
  if (!s) return null;
  if (s.startsWith("http://") || s.startsWith("https://")) return s;
  // Broken goog builder sometimes yields "httpck=..." — fix to https + base path
  if (s.startsWith("httpck=")) {
    const base = baseJsUrl.replace(/\/m=[^/]*$/, "");
    // base ends with /js/k=.../  — insert /ck= after k= segment parent
    // Chrome: .../k=XXX/ck=YYY/...
    const kMatch = baseJsUrl.match(/^(https:\/\/www\.gstatic\.com\/_\/mss\/[^/]+\/_\/js\/k=[^/]+)/);
    if (kMatch) return kMatch[1] + "/" + s.slice(4); // drop "http", keep "ck=..."
  }
  if (s.startsWith("ck=") || s.startsWith("k=") || s.startsWith("am=")) {
    const kMatch = baseJsUrl.match(/^(https:\/\/www\.gstatic\.com\/_\/mss\/[^/]+\/_\/js\/k=[^/]+)/);
    if (kMatch) return kMatch[1] + "/" + s;
  }
  try {
    return new URL(s, baseJsUrl).href;
  } catch {
    return null;
  }
}

const jar = new CookieJar();
const authUrl = OPENAUTH.authorizeBase + "gl" + Math.random().toString(36).slice(2);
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
const out = { gstaticUrl, pageUrl: pageUrl.slice(0, 80) };

const htmlOpt = html.replace(
  /<script\b([^>]*)\bsrc\s*=\s*(["'])[^"']*\2([^>]*)>\s*<\/script>/gi,
  ""
);
const { window: w } = await createFingerprintEnv({ url: pageUrl, html: htmlOpt });
for (const part of (cookie || "").split(";")) {
  const t = part.trim();
  if (t) {
    try { w.document.cookie = t + "; path=/"; } catch {}
  }
}

// Bootstrap seeds matching Chrome ( _F_jsUrl unset; base-js element has URL )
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
window.BOQ_loadedInitialJS = false;
`);

// Install #base-js BEFORE inlines/bundle (yga looks up getElementById('base-js'))
const baseEl = w.document.createElement("script");
baseEl.id = "base-js";
baseEl.setAttribute("src", gstaticUrl);
// prevent auto-load of our setter: set property after hook
w.document.documentElement.appendChild(baseEl);
// Force .src property to exact gstatic URL (jsdom may rewrite attribute)
try {
  Object.defineProperty(baseEl, "src", {
    configurable: true,
    enumerable: true,
    get() { return gstaticUrl; },
    set() { /* ignore reassignment of base */ },
  });
} catch {
  baseEl.src = gstaticUrl;
}

// Script loader for dynamic modules
const loaded = [];
const loadQ = [];
async function loadScriptUrl(rawSrc, el) {
  const abs = resolveModuleUrl(rawSrc, gstaticUrl);
  if (!abs) {
    loaded.push({ raw: String(rawSrc).slice(0, 80), err: "resolve" });
    return;
  }
  if (loaded.some((x) => x.abs === abs && x.ok)) return;
  try {
    const code = await fetchText(abs, cookie, pageUrl);
    w.eval(code);
    loaded.push({ raw: String(rawSrc).slice(0, 60), abs: abs.slice(0, 120), ok: true, len: code.length });
    try {
      el?.onload?.(new w.Event("load"));
      el?.dispatchEvent?.(new w.Event("load"));
    } catch {}
  } catch (e) {
    loaded.push({ raw: String(rawSrc).slice(0, 60), abs: abs.slice(0, 120), ok: false, err: e.message });
    try { el?.onerror?.(new w.Event("error")); } catch {}
  }
}

const origCreate = w.document.createElement.bind(w.document);
w.document.createElement = function (tag, ...rest) {
  const el = origCreate(tag, ...rest);
  if (String(tag).toLowerCase() === "script") {
    let _src = "";
    Object.defineProperty(el, "src", {
      configurable: true,
      enumerable: true,
      get() { return _src; },
      set(v) {
        _src = String(v || "");
        if (_src && el.id !== "base-js") {
          loadQ.push(loadScriptUrl(_src, el));
        }
      },
    });
    const origSetAttr = el.setAttribute?.bind(el);
    if (origSetAttr) {
      el.setAttribute = function (name, value) {
        if (String(name).toLowerCase() === "src") {
          el.src = value;
          return;
        }
        return origSetAttr(name, value);
      };
    }
  }
  return el;
};

// Also hook appendChild for scripts that set src via attribute before append
const origAppend = w.document.documentElement.appendChild.bind(w.document.documentElement);
// Hook Node.prototype.appendChild more broadly
const NodeProto = w.Node?.prototype;
if (NodeProto?.appendChild) {
  const oa = NodeProto.appendChild;
  NodeProto.appendChild = function (child) {
    try {
      if (child && String(child.tagName || "").toLowerCase() === "script") {
        const s = child.getAttribute?.("src") || child.src;
        if (s && child.id !== "base-js") loadQ.push(loadScriptUrl(s, child));
      }
    } catch {}
    return oa.call(this, child);
  };
}

// Eval inlines (AF_initDataCallback dumps, toggles, etc.)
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

// Ensure _.ia exists after inlines may have created _
try {
  w.eval(`
    window._ = window._ || {};
    _.ia = _.ia || {};
    // Chrome: _F_jsUrl often unset; yga falls back to #base-js
    if (_.ia._F_jsUrl) delete _.ia._F_jsUrl;
  `);
} catch {}

// Main bundle
const bundle = await fetchText(gstaticUrl, cookie, pageUrl);
out.bundleLen = bundle.length;
try {
  w.eval(bundle);
  out.gstaticOk = true;
} catch (e) {
  out.gstaticOk = false;
  out.gstaticErr = e.message;
  out.gstaticStack = String(e.stack || "").split("\n").slice(0, 8);
}

// Drain dynamic loads (multiple waves)
for (let wave = 0; wave < 12; wave++) {
  await Promise.all(loadQ.splice(0, loadQ.length));
  await new Promise((r) => setTimeout(r, 400));
  if (typeof w.botguard?.a === "function") break;
}

out.loadedN = loaded.length;
out.loadedSample = loaded.slice(0, 12);
out.hasBgA = typeof w.botguard?.a;
out.bgKeys = w.botguard ? Object.keys(w.botguard) : [];
out.winKeys = Object.getOwnPropertyNames(w)
  .filter((k) => /bot|guard|Module|wiz|AF_/i.test(k))
  .slice(0, 30);

// fallback interpreter only if needed
if (typeof w.botguard?.a !== "function") {
  try {
    w.eval(pack.interpreter);
    out.interpFallback = true;
  } catch (e) {
    out.interpErr = e.message;
  }
}
out.hasBgA2 = typeof w.botguard?.a;
out.loadVia = out.hasBgA === "function" && !out.interpFallback ? "gstatic" : out.interpFallback ? "interpreter" : "none";

// type email + mint
let el = w.document.querySelector("#identifierId");
if (!el) {
  el = w.document.createElement("input");
  el.id = "identifierId";
  el.type = "text";
  el.autocomplete = "username webauthn";
  w.document.body.appendChild(el);
}
const email = acc.email;
el.focus?.();
for (let i = 0; i < email.length; i++) {
  el.value = email.slice(0, i + 1);
  el.setAttribute("data-initial-value", el.value);
  try {
    el.dispatchEvent(new w.Event("input", { bubbles: true }));
  } catch {}
}
el.value = email;
el.setAttribute("data-initial-value", email);

let token = null;
if (typeof w.botguard?.a === "function") {
  const emptyFns = [() => {}, () => {}, () => {}, () => {}];
  token = await new Promise((resolve) => {
    const t = setTimeout(() => resolve(null), 20000);
    let snap = null;
    try {
      w.botguard.a(
        pack.program,
        (s) => { if (typeof s === "function") snap = s; },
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
          snap((tok) => { clearTimeout(t); resolve(tok); }, [null, null, null, null]);
          return;
        } catch (e) {
          out.snapErr = e.message;
        }
      }
      clearTimeout(t);
      resolve(null);
    }, 4500);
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
  out.engine = "jsdom";
}

writeFileSync(SCRATCH + "/gstatic_real_bg.json", JSON.stringify(out, null, 2));
// also write mint-accept shape if TL
if (out.TL && out.bang) {
  writeFileSync(
    SCRATCH + "/mint-accept.json",
    JSON.stringify(
      {
        engine: "jsdom",
        bang: true,
        tokenLen: out.tokenLen,
        tokenHead: out.tokenHead,
        TL: true,
        uicd: out.uicd,
        firstAuth: out.firstAuth,
        pwd: out.pwd,
        tlValue: out.tlValue,
        miStatus: out.miStatus,
        loadVia: out.loadVia,
        ts: Date.now(),
      },
      null,
      2
    )
  );
}
console.log(JSON.stringify(out, null, 2));
process.exit(out.TL ? 0 : 1);
