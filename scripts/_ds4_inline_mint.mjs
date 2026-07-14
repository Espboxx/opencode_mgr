/**
 * Mint by eval'ing the FULL ds:4 inline script (133KB) — same path Chrome uses
 * to install botguard from AF_initDataCallback payload — not just interpreter string.
 */
import { readFileSync, writeFileSync } from "node:fs";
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

const jar = new CookieJar();
const authUrl = OPENAUTH.authorizeBase + "ds" + Math.random().toString(36).slice(2);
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

// Extract full ds:4 AF_initDataCallback script body
const scriptRe = /<script(\s[^>]*)?>([\s\S]*?)<\/script>/gi;
let ds4Code = null;
let m;
while ((m = scriptRe.exec(html))) {
  if (/\bsrc\s*=/i.test(m[1] || "")) continue;
  const code = m[2] || "";
  if (code.includes("key: 'ds:4'") || code.includes('key: "ds:4"')) {
    ds4Code = code;
    break;
  }
}

const out = {
  ds4Len: ds4Code?.length || 0,
  hasBotguardInDs4: !!(ds4Code && ds4Code.includes("botguard")),
  programLen: pack.program.length,
};

const { window: w } = await createFingerprintEnv({
  url: pageUrl,
  html: html.replace(/<script\b([^>]*)\bsrc\s*=\s*(["'])[^"']*\2([^>]*)>\s*<\/script>/gi, ""),
});
for (const part of (cookie || "").split(";")) {
  const t = part.trim();
  if (t) {
    try { w.document.cookie = t + "; path=/"; } catch {}
  }
}

// Minimal AF / WIZ stubs
w.eval(`
window.WIZ_global_data = window.WIZ_global_data || {};
window.AF_initDataCallback = window.AF_initDataCallback || function(o){
  window.AF_data = window.AF_data || {};
  if (o && o.key) window.AF_data[o.key] = o;
  // if data embeds botguard installer, some builds rely on callback alone
};
window.AF_initDataKeys = window.AF_initDataKeys || [];
window.AF_dataServiceRequests = window.AF_dataServiceRequests || {};
window.AF_initDataChunkQueue = window.AF_initDataChunkQueue || [];
window._F_installCss = window._F_installCss || function(){};
`);

// Eval ALL inline scripts in order (Chrome order), especially ds:4
const inlines = [];
const re2 = /<script(\s[^>]*)?>([\s\S]*?)<\/script>/gi;
while ((m = re2.exec(html))) {
  if (/\bsrc\s*=/i.test(m[1] || "")) continue;
  const code = m[2];
  if (!code || code.trim().length < 5) continue;
  try {
    w.eval(code);
    inlines.push({ ok: true, len: code.length, hasBg: code.includes("botguard") });
  } catch (e) {
    inlines.push({ ok: false, len: code.length, err: e.message.slice(0, 80), hasBg: code.includes("botguard") });
  }
}
out.inlines = inlines;
out.hasBgAfterInlines = typeof w.botguard?.a;

// If ds:4 callback stored data but didn't run installer, try eval interpreter from pack
if (typeof w.botguard?.a !== "function") {
  try {
    w.eval(pack.interpreter);
    out.interpFallback = true;
  } catch (e) {
    out.interpErr = e.message;
  }
}
out.hasBgA = typeof w.botguard?.a;
out.bgKeys = w.botguard ? Object.keys(w.botguard) : [];

// email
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
  try { el.dispatchEvent(new w.Event("input", { bubbles: true })); } catch {}
  await new Promise((r) => setTimeout(r, 8));
}
el.value = email;
el.setAttribute("data-initial-value", email);

let token = null;
if (typeof w.botguard?.a === "function") {
  const emptyFns = [() => {}, () => {}, () => {}, () => {}];
  token = await new Promise((resolve) => {
    const t = setTimeout(() => resolve(null), 20000);
    let snap = null;
    let ret = null;
    try {
      ret = w.botguard.a(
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
    // poll ret0 + async
    let polls = 0;
    const iv = setInterval(() => {
      polls++;
      try {
        if (Array.isArray(ret) && typeof ret[0] === "function") {
          const s = ret[0](() => {});
          if (typeof s === "string" && s.startsWith("!") && s.length > 800) {
            clearInterval(iv);
            clearTimeout(t);
            resolve(s);
            return;
          }
        }
      } catch {}
      if (polls > 40) clearInterval(iv);
    }, 100);
    setTimeout(() => {
      if (typeof snap === "function") {
        try {
          snap((tok) => {
            clearInterval(iv);
            clearTimeout(t);
            resolve(tok);
          }, [null, null, null, null]);
          return;
        } catch (e) {
          out.snapErr = e.message;
        }
      }
    }, 4000);
  });
}

out.tokenLen = token ? String(token).length : 0;
out.bang = !!(token && String(token).startsWith("!") && token.length > 800);
out.tokenHead = token ? String(token).slice(0, 48) : null;
out.engine = "jsdom";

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
  writeFileSync(
    SCRATCH + "/mint-accept.json",
    JSON.stringify(
      {
        engine: "jsdom",
        bang: out.bang,
        tokenLen: out.tokenLen,
        tokenHead: out.tokenHead,
        TL: out.TL,
        uicd: out.uicd,
        firstAuth: out.firstAuth,
        pwd: out.pwd,
        tlValue: out.tlValue,
        miStatus: out.miStatus,
        via: "ds4-inline",
        ts: Date.now(),
      },
      null,
      2
    )
  );
}

writeFileSync(SCRATCH + "/ds4_inline_mint.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
process.exit(out.TL ? 0 : 1);
