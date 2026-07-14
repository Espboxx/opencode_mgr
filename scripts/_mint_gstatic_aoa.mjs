/**
 * Load gstatic AccountsSignInUi modules enough to get live botguard.AOa_ style API,
 * then mint with longest bfkj program and POST MI.
 * Scratch: grok-goal-01f64fa3363a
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

const S = "C:/Users/93715/AppData/Local/Temp/grok-goal-01f64fa3363a/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());

const jar = new CookieJar();
const authUrl = OPENAUTH.authorizeBase + "ga" + Math.random().toString(36).slice(2);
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
  if (t) try { w.document.cookie = t + "; path=/"; } catch {}
}

// Eval inlines first (AF_initDataCallback)
const re = /<script\b(?![^>]*\bsrc\s*=)[^>]*>([\s\S]*?)<\/script>/gi;
let m;
let inlineOk = 0;
while ((m = re.exec(html))) {
  const code = m[1].trim();
  if (code.length < 20) continue;
  try {
    w.eval(code);
    inlineOk++;
  } catch {
    /* ignore */
  }
}

// Fetch gstatic and try to eval; on Error:ib, still try interpreter
let gstatic = { url: gstaticUrl, ok: false };
if (gstaticUrl) {
  try {
    const res = await ufetch(gstaticUrl, {
      headers: {
        "User-Agent": CHROME_UA,
        Referer: pageUrl,
        Cookie: jar.header(pageUrl) || "",
        Accept: "*/*",
      },
      dispatcher: getGlobalDispatcher(),
    });
    const bundle = await res.text();
    gstatic.len = bundle.length;
    // Patch common gstatic hard fails: document.currentScript, trustedTypes
    try {
      if (!w.document.currentScript) {
        Object.defineProperty(w.document, "currentScript", {
          configurable: true,
          get: () => null,
        });
      }
    } catch {}
    try {
      w.eval(bundle);
      gstatic.ok = true;
    } catch (e) {
      gstatic.err = String(e.message || e).slice(0, 120);
      // Fallback: extract and eval only botguard-related substrings is hard;
      // use ds interpreter
    }
  } catch (e) {
    gstatic.fetchErr = e.message;
  }
}

if (!w.botguard?.a) {
  try {
    w.eval(pack.interpreter);
    gstatic.loadVia = "interpreter";
  } catch (e) {
    gstatic.interpErr = e.message;
  }
} else {
  gstatic.loadVia = "gstatic-or-inline";
}

// Type email
let id = w.document.querySelector("#identifierId");
if (!id) {
  id = w.document.createElement("input");
  id.id = "identifierId";
  w.document.body.appendChild(id);
}
for (let i = 0; i < acc.email.length; i++) {
  id.value = acc.email.slice(0, i + 1);
  id.setAttribute("data-initial-value", id.value);
  try {
    id.dispatchEvent(new w.Event("input", { bubbles: true }));
  } catch {}
  await new Promise((r) => setTimeout(r, 8));
}
id.value = acc.email;
id.setAttribute("data-initial-value", acc.email);

const bg = w.botguard;
const bgKeys = Object.keys(bg || {});
const emptyFns = [() => {}, () => {}, () => {}, () => {}];
const prog = pack.program;

// Prefer method matching program prefix (AOa_/EOa_/uOa_/pOa_)
const prefix = /^(AOa|EOa|uOa|pOa)/.test(prog) ? prog.slice(0, 3) : null;
const methodName = prefix ? prefix + "_" : null;
const mintFn =
  (methodName && typeof bg?.[methodName] === "function" && bg[methodName]) ||
  bg?.a;

const token = await new Promise((resolve) => {
  if (typeof mintFn !== "function") {
    return resolve({ err: "no mint fn", bgKeys });
  }
  const t = setTimeout(() => resolve({ err: "timeout" }), 20000);
  let snap = null;
  let ret = null;
  try {
    ret = mintFn.call(
      bg,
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
  } catch (e) {
    clearTimeout(t);
    return resolve({ err: e.message });
  }
  setTimeout(() => {
    const consider = (tok, via) => {
      if (typeof tok === "string" && tok.startsWith("!") && tok.length > 800) {
        clearTimeout(t);
        resolve({ token: tok, via, len: tok.length, bang: true });
        return true;
      }
      return false;
    };
    if (Array.isArray(ret) && typeof ret[0] === "function") {
      try {
        const s = ret[0](() => {});
        if (consider(s, "ret0")) return;
      } catch {}
    }
    if (typeof snap === "function") {
      snap((tok) => {
        if (!consider(tok, "async")) {
          clearTimeout(t);
          resolve({ token: String(tok), via: "async", len: String(tok).length });
        }
      }, [null, null, null, null]);
    } else {
      clearTimeout(t);
      resolve({ err: "no snap", bgKeys });
    }
  }, 5000);
});

const out = {
  inlineOk,
  gstatic,
  bgKeys,
  methodName,
  prefix,
  programLen: prog?.length,
  programHead: prog?.slice(0, 24),
  mint: token,
};

if (token?.bang || (token?.token?.startsWith?.("!") && token.token.length > 800)) {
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
  const accept = {
    engine: "jsdom",
    bang: true,
    tokenLen: tok.length,
    tokenHead: tok.slice(0, 48),
    ...out.mi,
    miStatus: miRes.status,
    ts: Date.now(),
    via: "gstatic_aoa",
  };
  writeFileSync(S + "/mint-accept-gstatic-aoa.json", JSON.stringify(accept, null, 2));
  if (out.mi.TL) {
    writeFileSync(S + "/mint-accept.json", JSON.stringify(accept, null, 2));
  }
}

writeFileSync(S + "/mint_gstatic_aoa.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
process.exit(out.mi?.TL ? 0 : 1);
