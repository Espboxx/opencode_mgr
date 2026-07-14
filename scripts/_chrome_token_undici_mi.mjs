/**
 * Path-C: take chrome cold token from live page (arg or stdin file) and MI via undici jar.
 * Proves residual is token host quality not session when chrome TL + undici cookies.
 *
 * Usage: node scripts/_chrome_token_undici_mi.mjs <tokenFile>
 * tokenFile: plain text bang token or JSON { token }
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
import { extractBotguardPack, extractWizContext } from "../src/botguardMint.js";
import { OPENAUTH, RPC, createFingerprintEnv, CHROME_UA } from "../src/env.js";
import {
  assertMiAcceptsToken,
  buildMi613eParams,
} from "../src/protocolLoginZero.js";
import { parseAccounts } from "../src/accountParser.js";

const S =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-9fa9d0f211cd/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());

function r52(tok) {
  if (!tok?.startsWith("!")) return null;
  let b = tok.slice(1).replace(/-/g, "+").replace(/_/g, "/");
  while (b.length % 4) b += "=";
  const buf = Buffer.from(b, "base64");
  for (let i = 85; i < 130 && i < buf.length - 8; i++) {
    if (buf[i] === 0x52)
      return {
        at: i,
        prev: buf.readUInt32BE(i - 4),
        next: buf.readUInt32BE(i + 1),
        hasAAAA: tok.includes("AAAA"),
        len: tok.length,
        bodyHex: buf
          .subarray(i + 5, Math.min(i + 45, buf.length))
          .toString("hex"),
        midHex: buf.subarray(5, 48).toString("hex"),
      };
  }
  return null;
}

async function mi(jar, tok, wiz, pageUrl) {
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
  return { status: res.status, ...assertMiAcceptsToken(await res.text()) };
}

const tokenPath = process.argv[2] || S + "/chrome_live_token.txt";
let tok = readFileSync(tokenPath, "utf8").trim();
if (tok.startsWith("{")) tok = JSON.parse(tok).token;

const jar = new CookieJar();
const authUrl =
  OPENAUTH.authorizeBase + "ctu" + Math.random().toString(36).slice(2);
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

// jsdom mint same program for body compare
const shell = html.replace(
  /<script\b([^>]*)\bsrc\s*=\s*(["'])([^"']*)\2([^>]*)>\s*<\/script>/gi,
  (full, pre, q, src, post) => {
    const attrs = String(pre) + String(post);
    if (/\bid\s*=\s*["']base-js["']/i.test(attrs)) return full;
    return "";
  }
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
// live headed metrics from chrome-devtools
Object.defineProperty(w, "outerWidth", {
  configurable: true,
  get: () => 1540,
});
Object.defineProperty(w, "outerHeight", {
  configurable: true,
  get: () => 1054,
});
Object.defineProperty(w.screen, "availHeight", {
  configurable: true,
  get: () => 1392,
});

w.eval(pack.interpreter);
const bg = w.botguard;
let el = w.document.querySelector("#identifierId");
if (!el) {
  el = w.document.createElement("input");
  el.id = "identifierId";
  el.type = "text";
  w.document.body.appendChild(el);
}
el.value = acc.email;
el.setAttribute("data-initial-value", acc.email);
const emptyFns = [() => {}, () => {}, () => {}, () => {}];
const jTok = await new Promise((resolve) => {
  const t = setTimeout(() => resolve(null), 16000);
  let snap = null;
  try {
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
  } catch (e) {
    clearTimeout(t);
    return resolve("ERR:" + e.message);
  }
  setTimeout(() => {
    if (typeof snap === "function") {
      snap((t2) => {
        clearTimeout(t);
        resolve(String(t2));
      }, [null, null, null, null]);
    } else {
      clearTimeout(t);
      resolve(null);
    }
  }, 5500);
});

const cR = r52(tok);
const jR = r52(jTok);
const cMi = await mi(jar, tok, wiz, pageUrl);
const jMi = await mi(jar, jTok, wiz, pageUrl);

const out = {
  programHead: pack.program.slice(0, 40),
  prefix: pack.program.slice(0, 4),
  chromeToken: {
    bang: !!tok?.startsWith("!"),
    len: tok?.length,
    r52: cR,
    mi_undici: cMi,
  },
  jsdom: {
    bang: !!jTok?.startsWith("!"),
    len: jTok?.length,
    r52: jR,
    mi: jMi,
    outer: [w.outerWidth, w.outerHeight],
  },
  sharedMid: cR?.midHex && jR?.midHex ? cR.midHex === jR.midHex : null,
  bodyEqual: cR?.bodyHex && jR?.bodyHex ? cR.bodyHex === jR.bodyHex : null,
  conclusion:
    cMi?.TL && !jMi?.TL
      ? "path_c: chrome token TL on undici; jsdom uicd — host residual"
      : cMi?.TL && jMi?.TL
        ? "both TL"
        : !cMi?.TL
          ? "chrome token also uicd (session/token stale or wrong email)"
          : "mixed",
};
writeFileSync(S + "/path_c_live.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
process.exit(jMi?.TL ? 0 : 3);
