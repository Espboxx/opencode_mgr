/**
 * Mint via botguard.AOa_ / a with long collect; prefer ~3000B band; MI accept.
 * Also try re-eval interpreter AFTER inlines + WIZ seed (closer to page warm state).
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
} from "../src/botguardMint.js";
import {
  assertMiAcceptsToken,
  buildMi613eParams,
} from "../src/protocolLoginZero.js";
import {
  createFingerprintEnv,
  OPENAUTH,
  RPC,
  CHROME_UA,
} from "../src/env.js";
import { parseAccounts } from "../src/accountParser.js";

const S =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-01f64fa3363a/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());

const jar = new CookieJar();
const authUrl = OPENAUTH.authorizeBase + "al" + Math.random().toString(36).slice(2);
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
const pack = extractBotguardPack(html);
const wiz = extractWizContext(html, pageUrl);

const shell = html.replace(
  /<script\b([^>]*)\bsrc\s*=\s*(["'])[^"']*\2([^>]*)>\s*<\/script>/gi,
  ""
);
const { window: w } = await createFingerprintEnv({
  url: pageUrl,
  html: shell,
  userAgent: CHROME_UA,
});
for (const part of (jar.header(pageUrl) || "").split(";")) {
  const t = part.trim();
  if (t)
    try {
      w.document.cookie = t + "; path=/";
    } catch {}
}

// Seed WIZ / AF like real page before interpreter
try {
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
} catch {}

// Eval inlines (AF_initDataCallback packs)
const re = /<script\b(?![^>]*\bsrc\s*=)[^>]*>([\s\S]*?)<\/script>/gi;
let m;
let inlineOk = 0;
while ((m = re.exec(html))) {
  const code = m[1].trim();
  if (code.length < 20) continue;
  try {
    w.eval(code);
    inlineOk++;
  } catch {}
}

// Load interpreter via script text + sourceURL
const script = w.document.createElement("script");
script.textContent =
  pack.interpreter +
  "\n//# sourceURL=https://www.gstatic.com/_/mss/boq-identity/botguard.js\n";
try {
  w.document.head.appendChild(script);
} catch {
  w.eval(pack.interpreter);
}

const bg = w.botguard || w[pack.globalName];
const bgKeys = bg ? Object.keys(bg) : [];

// identifier field
let id = w.document.querySelector("#identifierId");
if (!id) {
  id = w.document.createElement("input");
  id.id = "identifierId";
  id.type = "text";
  id.name = "identifier";
  id.autocomplete = "username webauthn";
  w.document.body.appendChild(id);
}
id.value = acc.email;
id.setAttribute("data-initial-value", acc.email);
id.setAttribute("jsname", "YPqjbf");
try {
  id.focus();
} catch {}

// Warm mouse / timers like chrome page idle
for (let i = 0; i < 20; i++) {
  try {
    w.document.body.dispatchEvent(
      new w.MouseEvent("mousemove", {
        clientX: 100 + i * 7,
        clientY: 200 + (i % 5) * 3,
        bubbles: true,
      })
    );
  } catch {}
  await new Promise((r) => setTimeout(r, 15));
}

async function mintVia(method, prog, collectMs) {
  return new Promise((resolve) => {
    const t = setTimeout(() => resolve(null), collectMs + 15000);
    let snap = null;
    try {
      if (method === "a") {
        const emptyFns = [() => {}, () => {}, () => {}, () => {}];
        bg.a(
          prog,
          (s) => {
            if (typeof s === "function") snap = s;
          },
          true,
          undefined,
          () => {},
          [[], []],
          "",
          false,
          emptyFns
        );
      } else if (typeof bg[method] === "function") {
        bg[method](
          prog,
          (s) => {
            if (typeof s === "function") snap = s;
          },
          true,
          w.document.body,
          () => {},
          [[], []]
        );
      } else {
        clearTimeout(t);
        return resolve(null);
      }
    } catch (e) {
      clearTimeout(t);
      return resolve({ err: e.message });
    }
    setTimeout(() => {
      if (typeof snap === "function") {
        try {
          snap(
            (tok) => {
              clearTimeout(t);
              resolve(String(tok));
            },
            [null, null, null, null]
          );
        } catch (e) {
          clearTimeout(t);
          resolve({ err: e.message });
        }
      } else {
        clearTimeout(t);
        resolve(null);
      }
    }, collectMs);
  });
}

const variants = [];
// Prefer full program as chrome does
const methods = ["a"];
if (typeof bg?.AOa_ === "function") methods.push("AOa_");
if (typeof bg?.EOa_ === "function") methods.push("EOa_");
if (typeof bg?.uOa_ === "function") methods.push("uOa_");

for (const method of methods) {
  for (const collectMs of [100, 4000, 8000]) {
    let prog = pack.program;
    // AOa_ sometimes wants stripped prefix
    if (method !== "a" && /^(uOa|EOa|AOa|pOa)/.test(prog)) {
      // try both full and stripped
      for (const p of [prog, prog.slice(3)]) {
        const tok = await mintVia(method, p, collectMs);
        const bang =
          typeof tok === "string" && tok.startsWith("!") && tok.length > 800;
        variants.push({
          method,
          collectMs,
          progLen: p.length,
          stripped: p !== pack.program,
          bang,
          len: bang ? tok.length : 0,
          head: bang ? tok.slice(0, 40) : null,
          token: bang ? tok : null,
          err: tok?.err,
        });
      }
    } else {
      const tok = await mintVia(method, prog, collectMs);
      const bang =
        typeof tok === "string" && tok.startsWith("!") && tok.length > 800;
      variants.push({
        method,
        collectMs,
        progLen: prog.length,
        stripped: false,
        bang,
        len: bang ? tok.length : 0,
        head: bang ? tok.slice(0, 40) : null,
        token: bang ? tok : null,
        err: tok?.err,
      });
    }
  }
}

// Prefer longest bang token (chrome natural ~2996)
const bangs = variants.filter((v) => v.bang && v.token);
bangs.sort((a, b) => b.len - a.len);
const best = bangs[0];

const summary = {
  inlineOk,
  bgKeys,
  programLen: pack.program.length,
  programHead: pack.program.slice(0, 40),
  variants: variants.map(({ token, ...rest }) => rest),
  best: best
    ? {
        method: best.method,
        collectMs: best.collectMs,
        len: best.len,
        head: best.head,
        stripped: best.stripped,
      }
    : null,
};

if (best) {
  const miParams = buildMi613eParams({
    email: acc.email,
    bgToken: best.token,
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
  const accept = assertMiAcceptsToken(await miRes.text());
  summary.mi = { ...accept, status: miRes.status };
  const out = {
    engine: "jsdom",
    bang: true,
    tokenLen: best.len,
    tokenHead: best.head,
    ...accept,
    miStatus: miRes.status,
    ts: Date.now(),
    via: `aoa_long/${best.method}/${best.collectMs}`,
  };
  writeFileSync(S + "/mint-accept-aoa-long.json", JSON.stringify(out, null, 2));
  if (accept.TL) {
    writeFileSync(S + "/mint-accept.json", JSON.stringify(out, null, 2));
  }
  summary.out = out;
}

writeFileSync(S + "/mint_aoa_long.json", JSON.stringify(summary, null, 2));
console.log(JSON.stringify(summary, null, 2));
process.exit(summary.mi?.TL ? 0 : 1);
