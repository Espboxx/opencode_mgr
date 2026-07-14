/**
 * Extract raw interpreter from ds:4 HTML WITHOUT Function()/JSON.parse transforms,
 * and eval the unicode-escaped form that Chrome sees.
 */
import { readFileSync, writeFileSync } from "node:fs";
import {
  CookieJar, resolveProxy, installProxy, jarFetch, absUrl, batchUrl, batchBody, googleBatch,
} from "../src/httpJar.js";
import { extractBotguardPack, extractWizContext } from "../src/botguardMint.js";
import { createFingerprintEnv, OPENAUTH, RPC } from "../src/env.js";
import { assertMiAcceptsToken, buildMi613eParams } from "../src/protocolLoginZero.js";
import { parseAccounts } from "../src/accountParser.js";

const SCRATCH =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());

const jar = new CookieJar();
const authUrl = OPENAUTH.authorizeBase + "rw" + Math.random().toString(36).slice(2);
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

// Find ds:4 script and eval it AS-IS inside a real AF_initDataCallback that
// also eval's the embedded interpreter string if present.
const scriptRe = /<script(\s[^>]*)?>([\s\S]*?)<\/script>/gi;
let ds4 = null;
let m;
while ((m = scriptRe.exec(html))) {
  if (/\bsrc\s*=/i.test(m[1] || "")) continue;
  if ((m[2] || "").includes("key: 'ds:4'")) {
    ds4 = m[2];
    break;
  }
}

// Parse data array via Function like Chrome would when AF_initDataCallback runs
const dataMatch = ds4.match(/data:(\[[\s\S]*\]), sideChannel/);
let data = null;
if (dataMatch) {
  try {
    data = Function("return (" + dataMatch[1] + ")")();
  } catch (e) {
    data = { err: e.message };
  }
}
const bfkj = data && data[4];
const rawInterp = bfkj && bfkj[1] && bfkj[1][5];
const rawProg = bfkj && bfkj[4];
const out = {
  dataOk: Array.isArray(data),
  bfkj0: bfkj && bfkj[0],
  rawInterpType: typeof rawInterp,
  rawInterpLen: rawInterp?.length,
  packInterpLen: pack.interpreter?.length,
  sameInterp: rawInterp === pack.interpreter,
  // compare first difference
  divergeAt: (() => {
    if (!rawInterp || !pack.interpreter) return null;
    for (let i = 0; i < Math.min(rawInterp.length, pack.interpreter.length); i++) {
      if (rawInterp[i] !== pack.interpreter[i]) return i;
    }
    return rawInterp.length === pack.interpreter.length ? -1 : Math.min(rawInterp.length, pack.interpreter.length);
  })(),
  rawProgLen: rawProg?.length,
  packProgLen: pack.program?.length,
  sameProg: rawProg === pack.program,
};

const { window: w } = await createFingerprintEnv({ url: pageUrl });
for (const part of (cookie || "").split(";")) {
  const t = part.trim();
  if (t) try { w.document.cookie = t + "; path=/"; } catch {}
}

// Chrome install path: eval interpreter then it sets window.botguard
// But install log shows gstatic module y9a does set — and ds:4 contains installer
// that runs when AF_initDataCallback processes the data.
// Try: eval rawInterp which is the full VM source including botguard install.
try {
  w.eval(rawInterp);
  out.evalRawOk = true;
} catch (e) {
  out.evalRawOk = false;
  out.evalRawErr = e.message;
}
out.hasBgAfterRaw = typeof w.botguard?.a;
out.bgKeysRaw = w.botguard ? Object.keys(w.botguard) : [];

// Also try eval entire ds:4 as Function that runs AF_initDataCallback with custom handler
// that evals nested interpreter
if (typeof w.botguard?.a !== "function") {
  try {
    w.eval(`
      window.AF_initDataCallback = function(o) {
        window.__ds = o;
        try {
          var pack = o.data && o.data[4];
          if (pack && pack[0] === 'bfkj' && pack[1] && typeof pack[1][5] === 'string') {
            eval(pack[1][5]);
          }
        } catch (e) { window.__dsErr = e.message; }
      };
    `);
    w.eval(ds4);
    out.ds4CustomOk = true;
    out.dsErr = w.__dsErr || null;
  } catch (e) {
    out.ds4CustomErr = e.message;
  }
}
out.hasBgA = typeof w.botguard?.a;
out.bgKeys = w.botguard ? Object.keys(w.botguard) : [];

// mint with raw program
const program = rawProg || pack.program;
let el = w.document.createElement("input");
el.id = "identifierId";
el.type = "text";
w.document.body.appendChild(el);
el.value = acc.email;
el.setAttribute("data-initial-value", acc.email);

let token = null;
if (typeof w.botguard?.a === "function") {
  token = await new Promise((resolve) => {
    const t = setTimeout(() => resolve(null), 18000);
    let snap = null;
    try {
      w.botguard.a(
        program,
        (s) => { if (typeof s === "function") snap = s; },
        true,
        undefined,
        () => {},
        [[], []],
        "",
        false,
        [() => {}, () => {}, () => {}, () => {}]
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
    JSON.stringify({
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
      via: "raw-interp",
      sameInterp: out.sameInterp,
      ts: Date.now(),
    }, null, 2)
  );
}

writeFileSync(SCRATCH + "/raw_interp_mint.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
process.exit(out.TL ? 0 : 1);
