/**
 * Eval ALL inline scripts from identifier HTML (AF_initDataCallback etc.)
 * before/with interpreter, then mint + MI.
 * Tests whether missing AF_initData / WIZ_global_data hurts attestation.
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
import { fetch as ufetch, getGlobalDispatcher } from "undici";

const SCRATCH =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());

const jar = new CookieJar();
const authUrl = OPENAUTH.authorizeBase + "af" + Math.random().toString(36).slice(2);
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

// Keep inline scripts, strip external src
const shell = html.replace(
  /<script\b([^>]*)\bsrc\s*=\s*(["'])[^"']*\2([^>]*)>\s*<\/script>/gi,
  ""
);

const { window: w } = await createFingerprintEnv({
  url: pageUrl,
  html: shell,
  userAgent: CHROME_UA,
});

// inject cookies
for (const part of (jar.header(pageUrl) || "").split(";")) {
  const t = part.trim();
  if (t) try { w.document.cookie = t + "; path=/"; } catch {}
}

// Collect and eval inline scripts manually (jsdom may not run them all)
const inlines = [];
const re = /<script\b(?![^>]*\bsrc\s*=)[^>]*>([\s\S]*?)<\/script>/gi;
let m;
while ((m = re.exec(html))) {
  const code = m[1].trim();
  if (code.length > 20) inlines.push(code);
}

const inlineResults = [];
for (const code of inlines) {
  try {
    w.eval(code);
    inlineResults.push({ ok: true, len: code.length });
  } catch (e) {
    inlineResults.push({ ok: false, len: code.length, err: e.message.slice(0, 80) });
  }
}

// Optionally load gstatic (env OPENCODE_MINT_GSTATIC)
let gstatic = { tried: false };
if (process.env.OPENCODE_MINT_GSTATIC === "1" && gstaticUrl) {
  gstatic.tried = true;
  try {
    const res = await ufetch(gstaticUrl, {
      headers: {
        "User-Agent": CHROME_UA,
        Referer: pageUrl,
        Cookie: jar.header(pageUrl) || "",
      },
      dispatcher: getGlobalDispatcher(),
    });
    const bundle = await res.text();
    gstatic.len = bundle.length;
    try {
      w.eval(bundle);
      gstatic.ok = true;
    } catch (e) {
      gstatic.ok = false;
      gstatic.err = e.message.slice(0, 100);
    }
  } catch (e) {
    gstatic.ok = false;
    gstatic.err = e.message;
  }
}

// Ensure interpreter
if (!w.botguard?.a) {
  try {
    w.eval(pack.interpreter);
  } catch (e) {
    console.log("interp fail", e.message);
  }
}

// type email
let id = w.document.querySelector("#identifierId");
if (!id) {
  id = w.document.createElement("input");
  id.id = "identifierId";
  id.type = "text";
  w.document.body.appendChild(id);
}
id.focus?.();
for (let i = 0; i < acc.email.length; i++) {
  const partial = acc.email.slice(0, i + 1);
  id.value = partial;
  id.setAttribute("data-initial-value", partial);
  try {
    id.dispatchEvent(
      new w.KeyboardEvent("keydown", { key: acc.email[i], bubbles: true })
    );
    id.dispatchEvent(new w.Event("input", { bubbles: true }));
  } catch {}
  await new Promise((r) => setTimeout(r, 10));
}
id.value = acc.email;
id.setAttribute("data-initial-value", acc.email);

const bg = w.botguard;
const emptyFns = [() => {}, () => {}, () => {}, () => {}];
const collectMs = Number(process.env.BOTGUARD_COLLECT_MS || 5000);

const token = await new Promise((resolve) => {
  if (!bg?.a) return resolve({ err: "no bg.a", keys: Object.keys(bg || {}) });
  const t = setTimeout(() => resolve({ err: "timeout" }), 20000);
  let snap = null;
  let ret = null;
  try {
    ret = bg.a(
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
      emptyFns
    );
  } catch (e) {
    clearTimeout(t);
    return resolve({ err: e.message });
  }
  setTimeout(() => {
    // poll ret0
    if (Array.isArray(ret) && typeof ret[0] === "function") {
      try {
        const s = ret[0](() => {});
        if (typeof s === "string" && s.startsWith("!") && s.length > 800) {
          clearTimeout(t);
          return resolve({ token: s, via: "ret0", len: s.length });
        }
      } catch {}
    }
    if (typeof snap === "function") {
      snap((tok) => {
        clearTimeout(t);
        resolve({
          token: String(tok),
          via: "async",
          len: String(tok).length,
          bang: String(tok).startsWith("!") && String(tok).length > 800,
        });
      }, [null, null, null, null]);
    } else {
      clearTimeout(t);
      resolve({ err: "no snap", retType: typeof ret });
    }
  }, collectMs);
});

const out = {
  inlineN: inlines.length,
  inlineOk: inlineResults.filter((x) => x.ok).length,
  inlineFail: inlineResults.filter((x) => !x.ok).slice(0, 5),
  hasBg: typeof bg?.a,
  bgKeys: Object.keys(bg || {}),
  wizKeys: w.WIZ_global_data ? Object.keys(w.WIZ_global_data).slice(0, 15) : null,
  gstatic,
  mint: token,
};

if (token?.bang || (token?.token?.startsWith("!") && token.token.length > 800)) {
  const tok = token.token;
  const miParams = buildMi613eParams({
    email: acc.email,
    bgToken: tok,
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
  const text = await miRes.text();
  out.mi = {
    ...assertMiAcceptsToken(text),
    status: miRes.status,
    engine: "jsdom",
  };
  // also write mint-accept if TL
  if (out.mi.TL) {
    writeFileSync(
      SCRATCH + "/mint-accept.json",
      JSON.stringify(
        {
          engine: "jsdom",
          bang: true,
          tokenLen: tok.length,
          tokenHead: tok.slice(0, 48),
          ...out.mi,
          miStatus: miRes.status,
          ts: Date.now(),
          via: "inline_af",
        },
        null,
        2
      )
    );
  }
}

writeFileSync(SCRATCH + "/mint_inline_af.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
