/**
 * Mint BotGuard using isolated-vm or vm module with chrome-like globals
 * built from env.js — alternative to jsdom document.
 * Also try: run interpreter in node vm.Context with minimal DOM.
 */
import { readFileSync, writeFileSync } from "node:fs";
import vm from "node:vm";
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
  buildMi613eParams,
  parseWrbFr,
  extractTL,
  extractTLFromText,
} from "../src/protocolLoginZero.js";
import {
  OPENAUTH,
  RPC,
  CHROME_UA,
  createFingerprintEnv,
  applyChromeFingerprint,
} from "../src/env.js";
import { parseAccounts } from "../src/accountParser.js";

const SCRATCH =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());

async function session() {
  const jar = new CookieJar();
  const authUrl = OPENAUTH.authorizeBase + "vm" + Math.random().toString(36).slice(2);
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
    pack: extractBotguardPack(html),
    wiz: extractWizContext(html, pageUrl),
  };
}

async function postMi(jar, wiz, token, pageUrl) {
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
  const miText = await miRes.text();
  const TL =
    extractTL(parseWrbFr(miText, RPC.email)?.data) || extractTLFromText(miText);
  return {
    TL: !!TL,
    uicd: miText.includes("gf.uicd"),
    firstAuth: miText.includes("firstAuth"),
    len: token.length,
  };
}

// A: current mintBotguardToken path
const s1 = await session();
const pack1 = {
  ...s1.pack,
  pageUrl: s1.pageUrl,
  email: acc.email,
  html: s1.html,
  cookie: s1.jar.header(s1.pageUrl),
};
const m1 = await mintBotguardToken(pack1);
const r1 = m1.bang
  ? await postMi(s1.jar, s1.wiz, m1.token, s1.pageUrl)
  : { mint: false };
console.log("A current", r1);

// B: createFingerprintEnv + runScripts + eval in same tick after long warm
const s2 = await session();
const { window } = await createFingerprintEnv({
  url: s2.pageUrl,
  userAgent: CHROME_UA,
});
// warm: create webgl, touch nav, type email
{
  const c = window.document.createElement("canvas");
  c.width = 300;
  c.height = 150;
  const gl = c.getContext("webgl");
  if (gl) {
    gl.getExtension("WEBGL_debug_renderer_info");
    gl.getParameter(0x9245);
    gl.getParameter(0x9246);
    gl.getParameter(0x0d56);
  }
  const el = window.document.createElement("input");
  el.id = "identifierId";
  el.type = "text";
  el.autocomplete = "username webauthn";
  window.document.body.appendChild(el);
  for (let i = 0; i < acc.email.length; i++) {
    el.value = acc.email.slice(0, i + 1);
    el.setAttribute("data-initial-value", el.value);
    el.dispatchEvent(
      new window.KeyboardEvent("keydown", { key: acc.email[i], bubbles: true })
    );
    el.dispatchEvent(new window.Event("input", { bubbles: true }));
  }
  el.value = acc.email;
  el.setAttribute("data-initial-value", acc.email);
  await new Promise((r) => setTimeout(r, 2000));
}
window.eval(s2.pack.interpreter);
const bg = window.botguard;
const emptyFns = [() => {}, () => {}, () => {}, () => {}];
const tok2 = await new Promise((resolve) => {
  const t = setTimeout(() => resolve(null), 20000);
  let snap = null;
  bg.a(
    s2.pack.program,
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
  // longer collect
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
  }, 5000);
});
const r2 =
  tok2?.startsWith("!") &&
  (await postMi(s2.jar, s2.wiz, tok2, s2.pageUrl));
console.log("B warm5s", r2);

// C: use Function constructor realm vs window.eval
const s3 = await session();
const env3 = await createFingerprintEnv({ url: s3.pageUrl, userAgent: CHROME_UA });
const w3 = env3.window;
const el3 = w3.document.createElement("input");
el3.id = "identifierId";
el3.value = acc.email;
el3.setAttribute("data-initial-value", acc.email);
w3.document.body.appendChild(el3);
// Run interpreter via script element text (more chrome-like)
const script = w3.document.createElement("script");
script.textContent = s3.pack.interpreter;
w3.document.body.appendChild(script);
// jsdom may not exec textContent scripts with runScripts outside-only —
// force eval
try {
  w3.eval(s3.pack.interpreter);
} catch {
  /* already */
}
const bg3 = w3.botguard;
const tok3 = await new Promise((resolve) => {
  const t = setTimeout(() => resolve(null), 18000);
  let snap = null;
  if (!bg3?.a) {
    clearTimeout(t);
    return resolve(null);
  }
  bg3.a(
    s3.pack.program,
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
  }, 3500);
});
const r3 =
  tok3?.startsWith("!") &&
  (await postMi(s3.jar, s3.wiz, tok3, s3.pageUrl));
console.log("C script-el", r3);

const out = { A: r1, B: r2, C: r3 };
writeFileSync(SCRATCH + "/vm_mint_mi.json", JSON.stringify(out, null, 2));
process.exit(Object.values(out).some((x) => x?.TL) ? 0 : 1);
