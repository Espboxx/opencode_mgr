/**
 * Load gstatic AccountsSignInUi into jsdom (with fingerprint), observe streamz
 * JSON via light JSON.stringify hook only, then mint. Compare MI.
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
  mintBotguardToken,
} from "../src/botguardMint.js";
import {
  createFingerprintEnv,
  CHROME_UA,
  OPENAUTH,
  RPC,
} from "../src/env.js";
import {
  assertMiAcceptsToken,
  buildMi613eParams,
} from "../src/protocolLoginZero.js";
import { parseAccounts } from "../src/accountParser.js";
import { fetch as ufetch, getGlobalDispatcher } from "undici";

const S =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-01f64fa3363a/implementer";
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
      };
  }
  return { hasAAAA: tok?.includes("AAAA"), len: tok?.length };
}

async function mi(jar, tok, wiz, pageUrl) {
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
  return { status: res.status, ...assertMiAcceptsToken(await res.text()) };
}

const jar = new CookieJar();
const authUrl =
  OPENAUTH.authorizeBase + "gs" + Math.random().toString(36).slice(2);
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
const gstaticUrl = extractAccountsSignInUiScriptUrl(html);

const variants = [];

// 1) interpreter only (baseline shipped shape)
process.env.BOTGUARD_COLLECT_MS = "5000";
delete process.env.OPENCODE_MINT_GSTATIC;
const base = await mintBotguardToken({
  ...pack,
  pageUrl,
  email: acc.email,
  html,
  cookie: jar.header(pageUrl),
});
variants.push({
  label: "interpreter_only",
  bang: base.bang,
  r52: r52(base.token),
  mi: await mi(jar, base.token, wiz, pageUrl),
  len: base.token?.length,
});

// 2) manual: fingerprint + gstatic eval + interpreter + mint with streamz observe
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

const streamz = { json: [], xhr: [], fetch: [], err: null };
const ojs = w.JSON.stringify.bind(w.JSON);
w.JSON.stringify = function (v, ...a) {
  const s = ojs(v, ...a);
  if (s.length > 40 && streamz.json.length < 20)
    streamz.json.push({
      len: s.length,
      streamz: /streamz|\/bg\//i.test(s),
      layout: /^\s*\[9,/.test(s),
      browserinfo: /browserinfo/i.test(s),
      head: s.slice(0, 120),
    });
  return s;
};
try {
  const XO = w.XMLHttpRequest;
  if (XO) {
    const open = XO.prototype.open;
    const send = XO.prototype.send;
    XO.prototype.open = function (m, u, ...a) {
      this.__u = u;
      this.__m = m;
      return open.call(this, m, u, ...a);
    };
    XO.prototype.send = function (body) {
      streamz.xhr.push({
        m: this.__m,
        u: String(this.__u || "").slice(0, 160),
      });
      return send.call(this, body);
    };
  }
} catch {}

let loadVia = "none";
let gstaticLen = 0;
if (gstaticUrl) {
  try {
    const res = await ufetch(gstaticUrl, {
      headers: {
        "User-Agent": CHROME_UA,
        Accept: "*/*",
        Referer: pageUrl,
        Cookie: jar.header(pageUrl) || "",
      },
      dispatcher: getGlobalDispatcher(),
    });
    const bundle = await res.text();
    gstaticLen = bundle.length;
    try {
      w.eval(bundle);
      loadVia = "gstatic";
    } catch (e) {
      streamz.err = "gstatic eval: " + e.message;
    }
  } catch (e) {
    streamz.err = "gstatic fetch: " + e.message;
  }
}

// always ensure interpreter
if (!w.botguard?.a) {
  try {
    w.eval(pack.interpreter);
    loadVia = loadVia === "gstatic" ? "gstatic+interpreter" : "interpreter";
  } catch (e) {
    streamz.err = (streamz.err || "") + " interp: " + e.message;
  }
}

const bg = w.botguard;
const keys = bg ? Object.keys(bg) : null;
const el =
  w.document.querySelector("#identifierId") ||
  w.document.createElement("input");
if (!el.id) {
  el.id = "identifierId";
  w.document.body.appendChild(el);
}
el.value = acc.email;
el.setAttribute("data-initial-value", acc.email);
if (typeof bg?.f === "function") {
  try {
    bg.f(() => {});
  } catch {}
}

const emptyFns = [() => {}, () => {}, () => {}, () => {}];
const tok = await new Promise((resolve) => {
  const t = setTimeout(() => resolve(null), 20000);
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
  try {
    if (typeof bg.f === "function") bg.f(() => {});
  } catch {}
  // longer collect for streamz path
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

const gMi = await mi(jar, tok, wiz, pageUrl);
variants.push({
  label: "manual_gstatic",
  loadVia,
  gstaticUrl: gstaticUrl?.slice(0, 100),
  gstaticLen,
  keys,
  bang: !!tok?.startsWith("!"),
  r52: r52(tok),
  mi: gMi,
  len: tok?.length,
  streamzN: streamz.json.filter((j) => j.streamz).length,
  layoutN: streamz.json.filter((j) => j.layout).length,
  json: streamz.json,
  xhr: streamz.xhr.slice(0, 10),
  err: streamz.err,
  head: tok?.slice?.(0, 48),
});

// 3) env OPENCODE_MINT_GSTATIC=1 shipped
process.env.OPENCODE_MINT_GSTATIC = "1";
const shipG = await mintBotguardToken({
  ...pack,
  pageUrl,
  email: acc.email,
  html,
  cookie: jar.header(pageUrl),
});
variants.push({
  label: "shipped_gstatic_env",
  bang: shipG.bang,
  r52: r52(shipG.token),
  mi: await mi(jar, shipG.token, wiz, pageUrl),
  len: shipG.token?.length,
});
delete process.env.OPENCODE_MINT_GSTATIC;

const out = {
  programPrefix: pack.program.slice(0, 4),
  programLen: pack.program.length,
  variants,
};
writeFileSync(S + "/gstatic_streamz_mint.json", JSON.stringify(out, null, 2));

const win = variants.find((v) => v.mi?.TL);
if (win) {
  writeFileSync(
    S + "/mint-accept.json",
    JSON.stringify(
      {
        engine: "jsdom",
        bang: true,
        tokenLen: win.len,
        hasAAAA: win.r52?.hasAAAA,
        ...win.mi,
        r52: win.r52,
        via: "gstatic_streamz_mint:" + win.label,
        ts: Date.now(),
      },
      null,
      2
    )
  );
} else {
  const best = variants.find((v) => v.bang) || variants[0];
  writeFileSync(
    S + "/mint-accept.json",
    JSON.stringify(
      {
        engine: "jsdom",
        bang: !!best?.bang,
        tokenLen: best?.len,
        hasAAAA: best?.r52?.hasAAAA,
        r52: best?.r52,
        ...best?.mi,
        miStatus: best?.mi?.status,
        via: "gstatic_streamz_mint_uicd",
        streamzN: best?.streamzN,
        layoutN: best?.layoutN,
        loadVia: best?.loadVia,
        ts: Date.now(),
      },
      null,
      2
    )
  );
}
console.log(JSON.stringify(out, null, 2));
process.exit(win ? 0 : 3);
