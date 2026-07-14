/**
 * Full gstatic AccountsSignInUi init in jsdom (with working undici proxy),
 * then mint + MI. Also A/B: interpreter-only vs gstatic-first.
 */
import { readFileSync, writeFileSync } from "node:fs";
import {
  CookieJar, resolveProxy, installProxy, jarFetch, absUrl, batchUrl, batchBody, googleBatch,
} from "../src/httpJar.js";
import {
  extractBotguardPack, extractWizContext, extractAccountsSignInUiScriptUrl, mintBotguardToken,
} from "../src/botguardMint.js";
import { createFingerprintEnv, OPENAUTH, RPC, CHROME_UA } from "../src/env.js";
import { assertMiAcceptsToken, buildMi613eParams } from "../src/protocolLoginZero.js";
import { parseAccounts } from "../src/accountParser.js";
import { fetch as ufetch, getGlobalDispatcher } from "undici";

const SCRATCH =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
const proxy = resolveProxy();
installProxy(proxy);
console.log("proxy", proxy);

async function session() {
  const jar = new CookieJar();
  const authUrl = OPENAUTH.authorizeBase + "gs" + Math.random().toString(36).slice(2);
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
  return {
    jar,
    html,
    pageUrl,
    wiz: extractWizContext(html, pageUrl),
    pack: extractBotguardPack(html),
    gstaticUrl: extractAccountsSignInUiScriptUrl(html),
  };
}

async function mi(jar, pageUrl, wiz, email, token) {
  const miParams = buildMi613eParams({ email, bgToken: token, wiz });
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
  return { ...assertMiAcceptsToken(text), status: miRes.status, bodyLen: text.length };
}

async function mintInWindow(w, pack, email, collectMs = 3500) {
  let id = w.document.querySelector("#identifierId");
  if (!id) {
    id = w.document.createElement("input");
    id.id = "identifierId";
    id.type = "text";
    id.name = "identifier";
    id.autocomplete = "username webauthn";
    id.className = "whsOnd zHQkBf";
    id.setAttribute("jsname", "YPqjbf");
    w.document.body.appendChild(id);
  }
  // type-like
  id.focus?.();
  id.value = "";
  id.setAttribute("data-initial-value", "");
  for (let i = 0; i < email.length; i++) {
    const partial = email.slice(0, i + 1);
    id.value = partial;
    id.setAttribute("data-initial-value", partial);
    try {
      id.dispatchEvent(
        new w.KeyboardEvent("keydown", { key: email[i], bubbles: true })
      );
      id.dispatchEvent(
        new (w.InputEvent || w.Event)("input", {
          bubbles: true,
          data: email[i],
          inputType: "insertText",
        })
      );
      id.dispatchEvent(
        new w.KeyboardEvent("keyup", { key: email[i], bubbles: true })
      );
    } catch {}
    await new Promise((r) => setTimeout(r, 8));
  }
  id.value = email;
  id.setAttribute("data-initial-value", email);
  try {
    id.setSelectionRange?.(email.length, email.length);
    id.dispatchEvent(new w.Event("change", { bubbles: true }));
  } catch {}

  const bg = w.botguard || w[pack.globalName || "botguard"];
  if (!bg?.a) return { err: "no botguard.a", keys: Object.keys(w).filter((k) => /bot|bg/i.test(k)) };

  try {
    if (typeof bg.f === "function") bg.f(() => {});
  } catch {}

  return new Promise((resolve) => {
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
        [() => {}, () => {}, () => {}, () => {}]
      );
    } catch (e) {
      clearTimeout(t);
      return resolve({ err: e.message });
    }
    setTimeout(() => {
      const tryFinish = (tok, via) => {
        const full = String(tok || "");
        const bang =
          full.startsWith("!") &&
          full.length >= 800 &&
          full.length <= 4000 &&
          !full.startsWith("!uOa") &&
          !full.startsWith("!EOa");
        if (bang) {
          clearTimeout(t);
          resolve({ token: full, bang: true, via, len: full.length });
        }
      };
      if (typeof snap === "function") {
        try {
          snap((tok) => tryFinish(tok, "async"), [null, null, null, null]);
        } catch (e) {
          /* fall */
        }
      }
      if (Array.isArray(ret) && typeof ret[0] === "function") {
        try {
          const s = ret[0](() => {});
          if (typeof s === "string") tryFinish(s, "ret0");
        } catch {}
      }
      setTimeout(() => {
        clearTimeout(t);
        resolve({ err: "no bang", snap: typeof snap, ret0: Array.isArray(ret) });
      }, 6000);
    }, collectMs);
  });
}

const results = [];

// --- A: interpreter only (baseline via mintBotguardToken) ---
{
  const s = await session();
  const m = await mintBotguardToken({
    ...s.pack,
    email: acc.email,
    html: s.html,
    pageUrl: s.pageUrl,
    cookie: s.jar.header(s.pageUrl),
  });
  let a = { TL: false };
  if (m.bang) a = await mi(s.jar, s.pageUrl, s.wiz, acc.email, m.token);
  results.push({
    mode: "interpreter",
    bang: m.bang,
    len: m.token?.length,
    loadVia: m.loadVia,
    ...a,
  });
  console.log("A", results[results.length - 1]);
}

// --- B: gstatic full with proxy fetch ---
{
  const s = await session();
  console.log("gstaticUrl", s.gstaticUrl?.slice(0, 100));
  const htmlOpt = s.html.replace(
    /<script\b([^>]*)\bsrc\s*=\s*(["'])[^"']*\2([^>]*)>\s*<\/script>/gi,
    ""
  );
  const { window: w } = await createFingerprintEnv({
    url: s.pageUrl,
    html: htmlOpt,
  });
  // seed cookies
  for (const part of (s.jar.header(s.pageUrl) || "").split(";")) {
    const t = part.trim();
    if (t) try { w.document.cookie = t + "; path=/"; } catch {}
  }
  // run inline AF scripts
  const inlines = [...s.html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)]
    .map((m) => m[1])
    .filter((c) => c && /AF_initDataCallback|WIZ_global_data|_F_installCss|botguard|bfkj/i.test(c));
  let inlineOk = 0;
  let inlineErr = null;
  for (const code of inlines) {
    try {
      w.eval(code);
      inlineOk++;
    } catch (e) {
      if (!inlineErr) inlineErr = e.message.slice(0, 80);
    }
  }
  // fetch gstatic with undici (proxy already global)
  let gstaticOk = false;
  let gstaticErr = null;
  let gstaticLen = 0;
  if (s.gstaticUrl) {
    try {
      const res = await ufetch(s.gstaticUrl, {
        headers: {
          "User-Agent": CHROME_UA,
          Accept: "*/*",
          "Accept-Language": "zh-CN,zh;q=0.9",
          Referer: s.pageUrl,
          Cookie: s.jar.header(s.pageUrl) || "",
        },
        dispatcher: getGlobalDispatcher(),
      });
      const bundle = await res.text();
      gstaticLen = bundle.length;
      console.log("gstatic fetch", res.status, gstaticLen);
      try {
        w.eval(bundle);
        gstaticOk = true;
      } catch (e) {
        gstaticErr = "eval:" + e.message.slice(0, 100);
      }
    } catch (e) {
      gstaticErr = "fetch:" + e.message;
    }
  }
  // fallback interpreter if no botguard
  let loadVia = gstaticOk ? "gstatic" : "none";
  if (!w.botguard?.a) {
    try {
      w.eval(s.pack.interpreter);
      loadVia = gstaticOk ? "gstatic+interp" : "interp";
    } catch (e) {
      gstaticErr = (gstaticErr || "") + ";interp:" + e.message;
    }
  }
  const mint = await mintInWindow(w, s.pack, acc.email, 3500);
  let a = { TL: false };
  if (mint.bang) a = await mi(s.jar, s.pageUrl, s.wiz, acc.email, mint.token);
  results.push({
    mode: "gstatic-full",
    inlineOk,
    inlineErr,
    gstaticOk,
    gstaticErr,
    gstaticLen,
    loadVia,
    hasBg: typeof w.botguard?.a,
    bang: !!mint.bang,
    len: mint.len || mint.token?.length,
    via: mint.via,
    err: mint.err,
    ...a,
  });
  console.log("B", results[results.length - 1]);
}

// --- C: chrome timing: 1200 type + 3000 collect ---
{
  process.env.BOTGUARD_COLLECT_MS = "3000";
  const s = await session();
  const m = await mintBotguardToken({
    ...s.pack,
    email: acc.email,
    html: s.html,
    pageUrl: s.pageUrl,
    cookie: s.jar.header(s.pageUrl),
  });
  let a = { TL: false };
  if (m.bang) a = await mi(s.jar, s.pageUrl, s.wiz, acc.email, m.token);
  results.push({ mode: "collect3s", bang: m.bang, len: m.token?.length, ...a });
  console.log("C", results[results.length - 1]);
  delete process.env.BOTGUARD_COLLECT_MS;
}

writeFileSync(SCRATCH + "/mint_gstatic_ab.json", JSON.stringify(results, null, 2));
const best = results.find((r) => r.TL) || results.find((r) => r.bang) || results[0];
writeFileSync(
  SCRATCH + "/mint-accept.json",
  JSON.stringify(
    {
      engine: "jsdom",
      bang: !!best.bang,
      tokenLen: best.len || 0,
      tokenHead: null,
      TL: !!best.TL,
      uicd: !!best.uicd,
      mode: best.mode,
      matrix: results.map((r) => ({
        mode: r.mode,
        bang: r.bang,
        len: r.len,
        TL: r.TL,
        uicd: r.uicd,
        gstaticOk: r.gstaticOk,
        loadVia: r.loadVia,
      })),
      ts: Date.now(),
    },
    null,
    2
  )
);
console.log("BEST", best);
process.exit(results.some((r) => r.TL) ? 0 : 1);
