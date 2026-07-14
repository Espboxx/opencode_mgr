/**
 * Same-session same-program chrome vs jsdom mint → MI accept + binary token diff.
 * Proves residual host gap; does not put chrome on zero path.
 */
import { readFileSync, writeFileSync } from "node:fs";
import puppeteer from "puppeteer";
import {
  CookieJar, resolveProxy, installProxy, jarFetch, absUrl, batchUrl, batchBody, googleBatch,
} from "../src/httpJar.js";
import {
  extractBotguardPack, extractWizContext, mintBotguardToken,
} from "../src/botguardMint.js";
import { assertMiAcceptsToken, buildMi613eParams } from "../src/protocolLoginZero.js";
import { OPENAUTH, RPC, CHROME_UA } from "../src/env.js";
import { parseAccounts } from "../src/accountParser.js";

const SCRATCH =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());

function b64urlDecode(tok) {
  let t = tok.startsWith("!") ? tok.slice(1) : tok;
  // tokens mix base64url segments; decode whole after !
  t = t.replace(/-/g, "+").replace(/_/g, "/");
  while (t.length % 4) t += "=";
  try {
    return Buffer.from(t, "base64");
  } catch {
    return Buffer.alloc(0);
  }
}

function tokenMeta(tok) {
  const t = String(tok || "");
  const i = t.indexOf("AAAA");
  return {
    len: t.length,
    head24: t.slice(0, 24),
    mid40: t.slice(40, 80),
    marker: i >= 0 ? t.slice(i, i + 24) : null,
    markerAt: i,
    bang: t.startsWith("!"),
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
  return { ...assertMiAcceptsToken(text), status: miRes.status, bodyHead: text.slice(0, 120) };
}

// --- undici session for jsdom path ---
const jarJ = new CookieJar();
let authUrl = OPENAUTH.authorizeBase + "ab" + Math.random().toString(36).slice(2);
let r = await jarFetch(jarJ, authUrl);
r = await jarFetch(jarJ, OPENAUTH.googleAuthorize, { referer: authUrl });
let loc = absUrl(OPENAUTH.googleAuthorize, r.headers.get("location"));
r = await jarFetch(jarJ, loc);
loc = absUrl(loc, r.headers.get("location"));
let pageUrlJ = loc;
while (loc && r.status >= 300 && r.status < 400) {
  pageUrlJ = loc;
  r = await jarFetch(jarJ, loc);
  const n = absUrl(loc, r.headers.get("location"));
  if (!n) break;
  loc = n;
}
const htmlJ = await r.text();
pageUrlJ = loc || pageUrlJ;
const packJ = extractBotguardPack(htmlJ);
const wizJ = extractWizContext(htmlJ, pageUrlJ);

const mintJ = await mintBotguardToken({
  ...packJ,
  email: acc.email,
  html: htmlJ,
  pageUrl: pageUrlJ,
  cookie: jarJ.header(pageUrlJ),
});
const miJ = mintJ.bang
  ? await mi(jarJ, pageUrlJ, wizJ, acc.email, mintJ.token)
  : { TL: false, err: "no bang" };

// --- chrome mint same program source (ds4 from chrome page) ---
const browser = await puppeteer.launch({
  headless: "new",
  args: [
    "--disable-blink-features=AutomationControlled",
    "--proxy-server=http://127.0.0.1:7897",
  ],
});
let mintC = { bang: false };
let miC = { TL: false };
let chromeEnv = null;
let programLen = 0;
try {
  const page = await browser.newPage();
  await page.setUserAgent(CHROME_UA);
  await page.evaluateOnNewDocument(() => {
    Object.defineProperty(navigator, "webdriver", { get: () => undefined });
  });
  authUrl = OPENAUTH.authorizeBase + "ac" + Math.random().toString(36).slice(2);
  await page.goto(authUrl, { waitUntil: "networkidle2", timeout: 60000 });
  const gl = await page.waitForSelector('a[href*="/google/authorize"]', { timeout: 15000 });
  await Promise.all([
    page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 60000 }).catch(() => {}),
    gl.click(),
  ]);
  await page.waitForSelector("#identifierId", { visible: true, timeout: 30000 });
  await page.waitForFunction(
    () => window.botguard && typeof window.botguard.a === "function",
    { timeout: 30000 }
  );
  await page.click("#identifierId", { clickCount: 3 });
  await page.keyboard.press("Backspace");
  await page.type("#identifierId", acc.email, { delay: 14 });
  await new Promise((r) => setTimeout(r, 1500));

  mintC = await page.evaluate(async () => {
    const html = document.documentElement.innerHTML;
    const start = html.indexOf("key: 'ds:4'");
    if (start < 0) return { err: "no ds4" };
    const chunk = html.slice(start, start + 250000);
    const dataPart = chunk.slice(chunk.indexOf("data:") + 5);
    let data;
    try {
      data = new Function(
        "return (" + dataPart.slice(0, dataPart.indexOf(", sideChannel")) + ")"
      )();
    } catch (e) {
      return { err: "parse " + e.message };
    }
    const program = data[4] && data[4][4];
    const bg = window.botguard;
    const emptyFns = [() => {}, () => {}, () => {}, () => {}];
    const token = await new Promise((resolve) => {
      const t = setTimeout(() => resolve(null), 16000);
      let snap = null;
      try {
        bg.a(
          program,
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
    const c = document.createElement("canvas");
    const g = c.getContext("webgl");
    const ext = g && g.getExtension("WEBGL_debug_renderer_info");
    return {
      token,
      bang: !!(token && token.startsWith("!") && token.length > 800),
      programLen: program ? program.length : 0,
      env: {
        hw: navigator.hardwareConcurrency,
        languages: [...navigator.languages],
        unmasked: ext ? g.getParameter(ext.UNMASKED_RENDERER_WEBGL) : null,
        process: typeof process,
        chrome: Object.keys(chrome || {}),
        cookie: document.cookie.slice(0, 80),
      },
    };
  });
  programLen = mintC.programLen;
  chromeEnv = mintC.env;

  // undici MI with chrome token + chrome cookies from page
  const cookies = await page.cookies();
  const jarC = new CookieJar();
  // inject cookies into jar via set from chrome
  for (const c of cookies) {
    try {
      jarC.set(c.name, c.value, {
        domain: c.domain,
        path: c.path || "/",
        secure: c.secure,
      });
    } catch {
      /* jar API may differ — use header string path */
    }
  }
  // Prefer building cookie header manually for googleBatch
  const cookieHeader = cookies.map((c) => c.name + "=" + c.value).join("; ");
  // Get wiz from chrome page url + html
  const pageUrlC = page.url();
  const htmlC = await page.content();
  const wizC = extractWizContext(htmlC, pageUrlC);

  if (mintC.bang) {
    // Use chrome cookies by temporary jar that returns fixed header
    const jarFake = {
      header: () => cookieHeader,
      store: jarC.store,
      setFromResponse: (...a) => jarC.setFromResponse?.(...a),
    };
    // googleBatch needs jar.header(url) — provide thin wrapper
    const jarWrap = Object.create(jarC);
    jarWrap.header = () => cookieHeader;
    miC = await mi(jarWrap, pageUrlC, wizC, acc.email, mintC.token);
  }
} finally {
  await browser.close().catch(() => {});
}

// Cross: chrome token + jsdom session
let miCross = { TL: false };
if (mintC.bang) {
  miCross = await mi(jarJ, pageUrlJ, wizJ, acc.email, mintC.token);
}

const bufC = mintC.bang ? b64urlDecode(mintC.token) : Buffer.alloc(0);
const bufJ = mintJ.bang ? b64urlDecode(mintJ.token) : Buffer.alloc(0);
let divergeAt = -1;
const n = Math.min(bufC.length, bufJ.length);
for (let i = 0; i < n; i++) {
  if (bufC[i] !== bufJ[i]) {
    divergeAt = i;
    break;
  }
}

const out = {
  jsdom: {
    ...tokenMeta(mintJ.token),
    mi: miJ,
    programLen: packJ.program?.length,
  },
  chrome: {
    ...tokenMeta(mintC.token),
    mi: miC,
    programLen,
    env: chromeEnv,
  },
  cross_chromeTok_jsdomSession: miCross,
  binary: {
    chromeBytes: bufC.length,
    jsdomBytes: bufJ.length,
    divergeAt,
    chromeHeadHex: bufC.slice(0, 32).toString("hex"),
    jsdomHeadHex: bufJ.slice(0, 32).toString("hex"),
    sharedPrefix: divergeAt < 0 ? n : divergeAt,
  },
  conclusion:
    miC.TL && !miJ.TL
      ? "chrome token accepted, jsdom rejected — host residual"
      : miC.TL && miJ.TL
        ? "both TL"
        : !miC.TL && !miJ.TL
          ? "both rejected (env/account?)"
          : "mixed",
};
writeFileSync(SCRATCH + "/path_c_oracle.json", JSON.stringify(out, null, 2));
writeFileSync(
  SCRATCH + "/mint-accept.json",
  JSON.stringify(
    {
      engine: "jsdom",
      bang: !!mintJ.bang,
      tokenLen: mintJ.token?.length || 0,
      tokenHead: (mintJ.token || "").slice(0, 48),
      TL: !!miJ.TL,
      uicd: !!miJ.uicd,
      firstAuth: !!miJ.firstAuth,
      pwd: !!miJ.pwd,
      tlValue: miJ.tlValue || null,
      miStatus: miJ.status || null,
      chromeTL: !!miC.TL,
      crossChromeTokTL: !!miCross.TL,
      ts: Date.now(),
    },
    null,
    2
  )
);
console.log(JSON.stringify(out, null, 2));
process.exit(miJ.TL ? 0 : 1);
