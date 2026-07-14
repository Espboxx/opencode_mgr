/**
 * Pure zero-path FTS probe — NO puppeteer import (avoids host FTS pollution).
 * Logs every Function.prototype.toString during mintBotguardToken / createFingerprintEnv mint.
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
  mintBotguardToken,
} from "../src/botguardMint.js";
import { createFingerprintEnv, CHROME_UA, OPENAUTH, RPC } from "../src/env.js";
import {
  assertMiAcceptsToken,
  buildMi613eParams,
} from "../src/protocolLoginZero.js";
import { parseAccounts } from "../src/accountParser.js";

const S =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-01f64fa3363a/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());

function decodeBang(tok) {
  if (!tok?.startsWith("!")) return null;
  let b = tok.slice(1).replace(/-/g, "+").replace(/_/g, "/");
  while (b.length % 4) b += "=";
  return Buffer.from(b, "base64");
}
function r52(tok) {
  const buf = decodeBang(tok);
  if (!buf) return null;
  for (let i = 80; i < 130 && i < buf.length - 8; i++) {
    if (buf[i] === 0x52)
      return {
        at: i,
        prev: buf.readUInt32BE(i - 4),
        next: buf.readUInt32BE(i + 1),
        hasAAAA: tok.includes("AAAA"),
        len: tok.length,
        bytes: buf.length,
      };
  }
  return { hasAAAA: tok?.includes("AAAA"), len: tok?.length };
}

// ---- path A: shipped mintBotguardToken with host FTS hooked first ----
const ftsA = { n: 0, native: 0, nonNative: 0, totalChars: 0, samples: [] };
const hostOrig = Function.prototype.toString;
Function.prototype.toString = function toString() {
  const s = hostOrig.call(this);
  ftsA.n++;
  ftsA.totalChars += s.length;
  if (s.includes("[native code]")) ftsA.native++;
  else {
    ftsA.nonNative++;
    if (ftsA.samples.length < 30)
      ftsA.samples.push({
        len: s.length,
        name: this?.name || "",
        head: s.slice(0, 120),
      });
  }
  return s;
};

const jar = new CookieJar();
const authUrl = OPENAUTH.authorizeBase + "fp" + Math.random().toString(36).slice(2);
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

process.env.BOTGUARD_COLLECT_MS = "4000";
const mint = await mintBotguardToken({
  ...pack,
  pageUrl,
  email: acc.email,
  html,
  cookie: jar.header(pageUrl),
});
const tokA = mint.token;

// restore host FTS for path B
Function.prototype.toString = hostOrig;

// ---- path B: manual env + in-window FTS only ----
const ftsB = { n: 0, native: 0, nonNative: 0, totalChars: 0, samples: [] };
const shell = html.replace(
  /<script\b([^>]*)\bsrc\s*=\s*(["'])[^"']*\2([^>]*)>\s*<\/script>/gi,
  ""
);
const { window: w } = await createFingerprintEnv({
  url: pageUrl,
  html: shell,
  userAgent: CHROME_UA,
});
// hook AFTER fingerprint so we see what BG sees through win.Function
const winFts = w.Function.prototype.toString;
const hostFts2 = Function.prototype.toString;
function wrapFts(orig, bucket, label) {
  return function toString() {
    const s = orig.call(this);
    bucket.n++;
    bucket.totalChars += s.length;
    if (s.includes("[native code]")) bucket.native++;
    else {
      bucket.nonNative++;
      if (bucket.samples.length < 30)
        bucket.samples.push({
          label,
          len: s.length,
          name: this?.name || "",
          head: s.slice(0, 120),
        });
    }
    return s;
  };
}
try {
  w.Function.prototype.toString = wrapFts(winFts, ftsB, "win");
} catch {}
try {
  Function.prototype.toString = wrapFts(hostFts2, ftsB, "host");
} catch {}

for (const part of (jar.header(pageUrl) || "").split(";")) {
  const t = part.trim();
  if (t)
    try {
      w.document.cookie = t + "; path=/";
    } catch {}
}
const el =
  w.document.querySelector("#identifierId") ||
  w.document.createElement("input");
if (!el.id) {
  el.id = "identifierId";
  w.document.body.appendChild(el);
}
el.value = acc.email;
el.setAttribute("data-initial-value", acc.email);
w.eval(pack.interpreter);
const bg = w.botguard;
const emptyFns = [() => {}, () => {}, () => {}, () => {}];
const tokB = await new Promise((resolve) => {
  const t = setTimeout(() => resolve(null), 18000);
  let snap = null;
  bg.a(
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

Function.prototype.toString = hostOrig;

async function mi(tok) {
  if (!tok?.startsWith("!")) return { err: "no bang" };
  const p = buildMi613eParams({ email: acc.email, bgToken: tok, wiz });
  const url = batchUrl({
    rpcids: RPC.email,
    sourcePath: RPC.sourceIdentifier,
    fSid: wiz.fSid,
    bl: wiz.bl,
    dsh: wiz.dsh,
    hl: "zh-CN",
  });
  const body = batchBody(RPC.email, p, wiz.at);
  const res = await googleBatch(jar, {
    url,
    dsh: wiz.dsh,
    body,
    referer: pageUrl,
  });
  return assertMiAcceptsToken(await res.text());
}

const miA = await mi(tokA);
const miB = await mi(tokB);

const out = {
  programHead: pack.program.slice(0, 40),
  shipped: {
    r52: r52(tokA),
    mi: miA,
    fts: {
      n: ftsA.n,
      native: ftsA.native,
      nonNative: ftsA.nonNative,
      totalChars: ftsA.totalChars,
      samples: ftsA.samples,
    },
  },
  manual: {
    r52: r52(tokB),
    mi: miB,
    fts: {
      n: ftsB.n,
      native: ftsB.native,
      nonNative: ftsB.nonNative,
      totalChars: ftsB.totalChars,
      samples: ftsB.samples,
    },
  },
};
writeFileSync(S + "/fts_pure_mint.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
if (miA?.TL || miB?.TL) {
  writeFileSync(
    S + "/mint-accept.json",
    JSON.stringify(
      {
        engine: "jsdom",
        bang: true,
        ...(miA?.TL ? { via: "shipped", ...miA, tokenLen: tokA.length } : { via: "manual", ...miB, tokenLen: tokB.length }),
        ts: Date.now(),
      },
      null,
      2
    )
  );
}
process.exit(miA?.TL || miB?.TL ? 0 : 3);
