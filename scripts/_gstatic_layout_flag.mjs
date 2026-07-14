/**
 * Ship gstatic mint path; capture layout[5][3] flag inside the same window mint uses.
 * Patches JSON.stringify before mintBotguardToken by monkeypatching createFingerprintEnv.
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
import * as envMod from "../src/env.js";
import {
  assertMiAcceptsToken,
  buildMi613eParams,
} from "../src/protocolLoginZero.js";
import { parseAccounts } from "../src/accountParser.js";

const S =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-01f64fa3363a/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());

process.env.OPENCODE_MINT_GSTATIC = "1";
process.env.BOTGUARD_COLLECT_MS = "6000";
process.env.OPENCODE_MINT_CALL_F = "0";

const layouts = [];
const origCreate = envMod.createFingerprintEnv;
// Patch module used by botguardMint — it imports createFingerprintEnv by name
// so we need to patch before import... already imported. Instead wrap via
// re-export won't work. Do manual mint with probe.

const jar = new CookieJar();
const authUrl =
  envMod.OPENAUTH.authorizeBase + "glf" + Math.random().toString(36).slice(2);
let r = await jarFetch(jar, authUrl);
r = await jarFetch(jar, envMod.OPENAUTH.googleAuthorize, { referer: authUrl });
let loc = absUrl(envMod.OPENAUTH.googleAuthorize, r.headers.get("location"));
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

// Use mintBotguardToken (creates own window) then also manual with gstatic markers
const mint = await mintBotguardToken({
  ...pack,
  pageUrl,
  email: acc.email,
  html,
  cookie: jar.header(pageUrl),
});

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
      };
  }
  return null;
}

async function mi(tok) {
  if (!tok?.startsWith("!")) return { err: "no bang" };
  const p = buildMi613eParams({ email: acc.email, bgToken: tok, wiz });
  const url = batchUrl({
    rpcids: envMod.RPC.email,
    sourcePath: envMod.RPC.sourceIdentifier,
    fSid: wiz.fSid,
    bl: wiz.bl,
    dsh: wiz.dsh,
    hl: "zh-CN",
  });
  const body = batchBody(envMod.RPC.email, p, wiz.at);
  const res = await googleBatch(jar, {
    url,
    dsh: wiz.dsh,
    body,
    referer: pageUrl,
  });
  return { status: res.status, ...assertMiAcceptsToken(await res.text()) };
}

// Manual: create env, install probe, load interpreter only (gstatic risk je)
const shell = html.replace(
  /<script\b([^>]*)\bsrc\s*=\s*(["'])([^"']*)\2([^>]*)>\s*<\/script>/gi,
  (full, pre, q, src, post) => {
    const attrs = String(pre) + String(post);
    if (/\bid\s*=\s*["']base-js["']/i.test(attrs)) return full;
    return "";
  }
);
const { window: w } = await envMod.createFingerprintEnv({
  url: pageUrl,
  html: shell,
  userAgent: envMod.CHROME_UA,
});
for (const part of (jar.header(pageUrl) || "").split(";")) {
  const t = part.trim();
  if (t)
    try {
      w.document.cookie = t + "; path=/";
    } catch {}
}
const ojs = w.JSON.stringify.bind(w.JSON);
w.JSON.stringify = function (v, ...a) {
  const s = ojs(v, ...a);
  if (s.startsWith("[9,") && layouts.length < 10) layouts.push(s.slice(0, 140));
  return s;
};
// chrome-like outer
Object.defineProperty(w, "outerHeight", {
  configurable: true,
  get: () => 2058,
});
Object.defineProperty(w, "outerWidth", {
  configurable: true,
  get: () => 1898,
});
try {
  Object.defineProperty(w.screen, "availHeight", {
    configurable: true,
    get: () => 1440,
  });
} catch {}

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
  }, 6000);
});

let flag = null;
for (const s of layouts) {
  const m = s.match(/\[1,1,null,(\d+)\]/);
  if (m) flag = Number(m[1]);
}

const jMi = await mi(jTok);
const sMi = await mi(mint.token);

const out = {
  shipped: {
    loadVia: mint.loadVia,
    bang: mint.bang,
    len: mint.token?.length,
    r52: r52(mint.token),
    mi: sMi,
  },
  manual: {
    flag,
    layouts,
    bang: !!jTok?.startsWith("!"),
    r52: r52(jTok),
    mi: jMi,
    keys: bg ? Object.keys(bg) : null,
  },
  note: "layout built by gstatic _.x.Fe when gstatic present; interpreter-only may still emit [9,...]",
};
writeFileSync(S + "/gstatic_layout_flag.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
process.exit(jMi?.TL || sMi?.TL ? 0 : 3);
