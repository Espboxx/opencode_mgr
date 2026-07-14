/**
 * Patch gstatic xga/yga origin check (Error:ib) so AccountsSignInUi can init
 * real botguard in jsdom. Then mint + MI.
 *
 * Root cause of ib: yga validates document URL origin against allowed list;
 * jsdom location may fail xga(c) even when set to accounts.google.com.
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
const authUrl = OPENAUTH.authorizeBase + "xg" + Math.random().toString(36).slice(2);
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

// Locate and neutralize Error("ib") throw
const ibIdx = bundle.indexOf('throw Error("ib")');
const ibIdx2 = bundle.indexOf("throw Error('ib')");
const hits = [];
let pos = 0;
while (pos < bundle.length && hits.length < 5) {
  const i = bundle.indexOf("ib", pos);
  if (i < 0) break;
  // only Error("ib") style
  const snip = bundle.slice(Math.max(0, i - 40), i + 40);
  if (snip.includes("Error") && snip.includes("ib")) hits.push({ i, snip });
  pos = i + 2;
}

// Surgical patch: replace throw Error("ib") with return c (or no-op)
// From gstatic_ib_diag: if(!xga(c))throw Error("ib");return c;
let patched = bundle;
const patterns = [
  ['if(!xga(c))throw Error("ib");', "if(!xga(c)){/*patched ib*/}"],
  ["if(!xga(c))throw Error('ib');", "if(!xga(c)){/*patched ib*/}"],
  ['throw Error("ib")', 'void 0/*ib*/'],
  ["throw Error('ib')", "void 0/*ib*/"],
  // minified variants with spaces
  ['if(!xga(c))throw Error("ib")', "if(!xga(c))0"],
];
const applied = [];
for (const [from, to] of patterns) {
  if (patched.includes(from)) {
    patched = patched.split(from).join(to);
    applied.push(from.slice(0, 40));
  }
}

// Also soft-patch hb origin mismatch
if (patched.includes('throw Error("hb`')) {
  patched = patched.replace(/throw Error\("hb`[^"]*"\)/g, "void 0");
  applied.push("hb");
}

const out = {
  gstaticUrl,
  bundleLen: bundle.length,
  ibHits: hits,
  applied,
  patchDelta: bundle.length - patched.length,
};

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

// Ensure location origin is accounts.google.com
out.location = String(w.location.href);
out.origin = String(w.location.origin);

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
`);

// inline scripts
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

// eval patched bundle
try {
  w.eval(patched);
  out.gstaticOk = true;
} catch (e) {
  out.gstaticOk = false;
  out.gstaticErr = e.message;
  out.gstaticStack = String(e.stack || "")
    .split("\n")
    .slice(0, 10);
}

out.hasBg = typeof w.botguard;
out.hasBgA = typeof w.botguard?.a;
out.bgKeys = w.botguard ? Object.keys(w.botguard).slice(0, 20) : [];

// If still no botguard.a, try interpreter
if (typeof w.botguard?.a !== "function") {
  try {
    w.eval(pack.interpreter);
    out.interp = true;
  } catch (e) {
    out.interpErr = e.message;
  }
}
out.hasBgA2 = typeof w.botguard?.a;

// mint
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
      const ret = w.botguard.a(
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
      out.ret0 = Array.isArray(ret) && typeof ret[0] === "function";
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
    }, 4500);
  });
}

out.tokenLen = token ? String(token).length : 0;
out.bang = !!(token && String(token).startsWith("!") && token.length > 800);
out.tokenHead = token ? String(token).slice(0, 48) : null;
out.via = out.gstaticOk && !out.interp ? "gstatic" : out.interp ? "interp" : "none";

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

writeFileSync(SCRATCH + "/gstatic_xga_patch.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
process.exit(out.TL ? 0 : 1);
