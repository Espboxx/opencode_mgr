/**
 * Eval chrome interpreter in jsdom, assert AOa_ + f present, mint, MI.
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
import {
  createFingerprintEnv,
  OPENAUTH,
  RPC,
  CHROME_UA,
} from "../src/env.js";
import {
  assertMiAcceptsToken,
  buildMi613eParams,
} from "../src/protocolLoginZero.js";
import { parseAccounts } from "../src/accountParser.js";

const S =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-01f64fa3363a/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
const live = JSON.parse(readFileSync(S + "/chrome_now_mint.json", "utf8"));
installProxy(resolveProxy());

const jar = new CookieJar();
const authUrl = OPENAUTH.authorizeBase + "ik" + Math.random().toString(36).slice(2);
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
const undiciPack = extractBotguardPack(html);
const wiz = extractWizContext(html, pageUrl);

async function mi(token) {
  const miParams = buildMi613eParams({
    email: acc.email,
    bgToken: token,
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
  return {
    ...assertMiAcceptsToken(await miRes.text()),
    status: miRes.status,
    tokenLen: token.length,
    head: token.slice(0, 40),
    hasAAAA: token.includes("AAAA"),
  };
}

const results = {
  undiciInterpLen: undiciPack.interpreter.length,
  chromeInterpLen: live.interpreter.length,
  undiciProg: undiciPack.program.slice(0, 40),
  chromeProg: live.program.slice(0, 40),
  interpEqual: undiciPack.interpreter === live.interpreter,
};

// A: undici interp only
{
  const { window: w } = await createFingerprintEnv({
    url: pageUrl,
    userAgent: CHROME_UA,
  });
  w.eval(undiciPack.interpreter);
  results.A_undiciKeys = w.botguard ? Object.keys(w.botguard) : [];
  results.A_m = w.botguard?.m;
}

// B: chrome interp only
{
  const { window: w } = await createFingerprintEnv({
    url: pageUrl,
    userAgent: CHROME_UA,
  });
  w.eval(live.interpreter);
  results.B_chromeKeys = w.botguard ? Object.keys(w.botguard) : [];
  results.B_m = w.botguard?.m;
  results.B_hasAOa = typeof w.botguard?.AOa_ === "function";
  results.B_hasF = typeof w.botguard?.f === "function";
}

// C: mint shipped path with chrome pair (mintBotguardToken)
{
  const mint = await mintBotguardToken({
    interpreter: live.interpreter,
    program: live.program,
    email: acc.email,
    html,
    pageUrl,
    cookie: jar.header(pageUrl),
  });
  results.C = {
    bang: mint.bang,
    len: mint.token?.length,
    head: mint.token?.slice(0, 40),
    hasAAAA: mint.token?.includes("AAAA"),
    loadVia: mint.loadVia,
  };
  if (mint.bang) results.C_mi = await mi(mint.token);
}

// D: manual with chrome interp, use AOa_ if present else a
{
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
  w.eval(live.interpreter);
  results.D_keys = w.botguard ? Object.keys(w.botguard) : [];
  let id = w.document.querySelector("#identifierId");
  if (!id) {
    id = w.document.createElement("input");
    id.id = "identifierId";
    id.type = "text";
    w.document.body.appendChild(id);
  }
  id.value = acc.email;
  id.setAttribute("data-initial-value", acc.email);
  try {
    if (typeof w.botguard?.f === "function") w.botguard.f(() => {});
  } catch {}

  const emptyFns = [() => {}, () => {}, () => {}, () => {}];
  const method = typeof w.botguard?.AOa_ === "function" ? "AOa_" : "a";
  const prog = live.program;
  const token = await new Promise((resolve) => {
    const t = setTimeout(() => resolve(null), 18000);
    let snap = null;
    try {
      if (method === "AOa_") {
        // Natural AOa_ signature from chrome: similar to a but may differ
        w.botguard.AOa_(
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
      } else {
        w.botguard.a(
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
      }
    } catch (e) {
      clearTimeout(t);
      return resolve({ err: e.message });
    }
    try {
      if (typeof w.botguard?.f === "function") w.botguard.f(() => {});
    } catch {}
    setTimeout(() => {
      if (typeof snap === "function") {
        snap(
          (tok) => {
            clearTimeout(t);
            resolve(String(tok));
          },
          [null, null, null, null]
        );
      } else {
        clearTimeout(t);
        resolve(null);
      }
    }, 5000);
  });
  const bang =
    typeof token === "string" && token.startsWith("!") && token.length > 800;
  results.D = {
    method,
    bang,
    len: bang ? token.length : 0,
    head: bang ? token.slice(0, 40) : token?.err,
    hasAAAA: bang && token.includes("AAAA"),
  };
  if (bang) results.D_mi = await mi(token);
}

// E: a() with chrome prog after chrome interp (not AOa_)
{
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
  w.eval(live.interpreter);
  let id = w.document.querySelector("#identifierId");
  if (!id) {
    id = w.document.createElement("input");
    id.id = "identifierId";
    w.document.body.appendChild(id);
  }
  id.value = acc.email;
  id.setAttribute("data-initial-value", acc.email);
  // call f multiple times like interaction
  for (let i = 0; i < 5; i++) {
    try {
      w.botguard.f(() => {});
    } catch {}
    await new Promise((r) => setTimeout(r, 50));
  }
  const emptyFns = [() => {}, () => {}, () => {}, () => {}];
  const token = await new Promise((resolve) => {
    const t = setTimeout(() => resolve(null), 18000);
    let snap = null;
    w.botguard.a(
      live.program,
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
    const piv = setInterval(() => {
      try {
        w.botguard.f(() => {});
      } catch {}
    }, 200);
    setTimeout(() => {
      clearInterval(piv);
      if (typeof snap === "function") {
        snap(
          (tok) => {
            clearTimeout(t);
            resolve(String(tok));
          },
          [null, null, null, null]
        );
      } else {
        clearTimeout(t);
        resolve(null);
      }
    }, 6000);
  });
  const bang =
    typeof token === "string" && token.startsWith("!") && token.length > 800;
  results.E = {
    bang,
    len: bang ? token.length : 0,
    head: bang ? token.slice(0, 40) : null,
    hasAAAA: bang && token.includes("AAAA"),
  };
  if (bang) results.E_mi = await mi(token);
}

writeFileSync(S + "/mint_chrome_interp_keys.json", JSON.stringify(results, null, 2));
console.log(JSON.stringify(results, null, 2));

const win = [results.C_mi, results.D_mi, results.E_mi].find((x) => x?.TL);
if (win) {
  writeFileSync(
    S + "/mint-accept.json",
    JSON.stringify(
      {
        engine: "jsdom",
        bang: true,
        tokenLen: win.tokenLen,
        tokenHead: win.head,
        TL: true,
        uicd: false,
        firstAuth: win.firstAuth,
        pwd: win.pwd,
        tlValue: win.tlValue,
        miStatus: win.status,
        ts: Date.now(),
        via: "chrome_interp_keys",
      },
      null,
      2
    )
  );
}
process.exit(win ? 0 : 1);
