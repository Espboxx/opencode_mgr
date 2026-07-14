/**
 * During mint, log every Function.prototype.toString target + Error stacks BG generates.
 * Identify remaining non-native sources BotGuard hashes.
 */
import { readFileSync, writeFileSync } from "node:fs";
import {
  CookieJar, resolveProxy, installProxy, jarFetch, absUrl, batchUrl, batchBody, googleBatch,
} from "../src/httpJar.js";
import { extractBotguardPack, extractWizContext, mintBotguardToken } from "../src/botguardMint.js";
import { createFingerprintEnv, OPENAUTH, RPC } from "../src/env.js";
import { assertMiAcceptsToken, buildMi613eParams } from "../src/protocolLoginZero.js";
import { parseAccounts } from "../src/accountParser.js";

const SCRATCH =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());

const jar = new CookieJar();
const authUrl = OPENAUTH.authorizeBase + "ft" + Math.random().toString(36).slice(2);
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

const htmlOpt = html.replace(
  /<script\b([^>]*)\bsrc\s*=\s*(["'])[^"']*\2([^>]*)>\s*<\/script>/gi,
  ""
);
const { window: w } = await createFingerprintEnv({ url: pageUrl, html: htmlOpt });

const ftsLog = [];
const errLog = [];
const NativeFts = w.Function.prototype.toString;
// Wrap window-realm toString
const HostFts = Function.prototype.toString;
const wrapFts = (native) =>
  function toString() {
    let src;
    try {
      src = native.call(this);
    } catch (e) {
      src = "err:" + e.message;
    }
    const name = this?.name || "";
    const isNative = typeof src === "string" && src.includes("[native code]");
    if (ftsLog.length < 200) {
      ftsLog.push({
        name,
        native: isNative,
        head: String(src).slice(0, 100),
        len: String(src).length,
      });
    }
    // still return native-spoofed if our outer spoof is in place
    try {
      return HostFts.call(this);
    } catch {
      return src;
    }
  };

// Patch both
try {
  w.Function.prototype.toString = wrapFts(NativeFts);
} catch {}
try {
  Function.prototype.toString = wrapFts(HostFts);
} catch {}

// Hook Error construction via wrap if present
const OE = w.Error;
w.Error = function Error(...args) {
  const e = Reflect.construct(OE.__fpErrorOrig || OE, args, new.target || w.Error);
  if (errLog.length < 30) {
    errLog.push(String(e.stack || "").slice(0, 300));
  }
  return e;
};
w.Error.prototype = (OE.__fpErrorOrig || OE).prototype;
Object.defineProperty(w.Error.prototype, "constructor", {
  value: w.Error,
  writable: true,
  configurable: true,
});

if (pack.cookie) {
  for (const part of pack.cookie.split(";")) {
    const t = part.trim();
    if (t) try { w.document.cookie = t + "; path=/"; } catch {}
  }
}
let id = w.document.querySelector("#identifierId");
if (!id) {
  id = w.document.createElement("input");
  id.id = "identifierId";
  w.document.body.appendChild(id);
}
id.value = acc.email;
id.setAttribute("data-initial-value", acc.email);

w.eval(pack.interpreter);
const bg = w.botguard;
const token = await new Promise((resolve) => {
  const t = setTimeout(() => resolve(null), 18000);
  let snap = null;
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
  }, 4000);
});

// Aggregate non-native
const nonNative = ftsLog.filter((x) => !x.native);
const byName = {};
for (const x of ftsLog) {
  const k = x.name || "(anon)";
  byName[k] = (byName[k] || 0) + 1;
}
const out = {
  tokenLen: token?.length,
  bang: !!token?.startsWith("!"),
  ftsN: ftsLog.length,
  nonNativeN: nonNative.length,
  nonNative: nonNative.slice(0, 40),
  topNames: Object.entries(byName)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 30),
  errN: errLog.length,
  errSample: errLog.slice(0, 5),
};
writeFileSync(SCRATCH + "/fts_during_mint.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify({
  tokenLen: out.tokenLen,
  bang: out.bang,
  ftsN: out.ftsN,
  nonNativeN: out.nonNativeN,
  topNames: out.topNames,
  nonNativeHeads: nonNative.slice(0, 15).map((x) => x.name + ":" + x.head.slice(0, 50)),
  errN: out.errN,
}, null, 2));

// MI
if (token?.startsWith("!")) {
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
  const a = assertMiAcceptsToken(text);
  console.log("MI", a);
  writeFileSync(
    SCRATCH + "/mint-accept.json",
    JSON.stringify(
      {
        engine: "jsdom",
        bang: true,
        tokenLen: token.length,
        tokenHead: token.slice(0, 48),
        ...a,
        ftsNonNative: nonNative.length,
        miStatus: miRes.status,
        ts: Date.now(),
      },
      null,
      2
    )
  );
}
