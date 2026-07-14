/**
 * Path C oracle: Chrome-minted token + undici MI (same or swapped session).
 * Proves residual is token content not HTTP session.
 * Does NOT change zero default path.
 */
import { readFileSync, writeFileSync } from "node:fs";
import puppeteer from "puppeteer";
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
  assertMiAcceptsToken,
} from "../src/protocolLoginZero.js";
import { OPENAUTH, RPC, CHROME_UA } from "../src/env.js";
import { parseAccounts } from "../src/accountParser.js";

const SCRATCH =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());

async function mintChrome() {
  const browser = await puppeteer.launch({
    headless: "new",
    args: [
      "--disable-blink-features=AutomationControlled",
      "--proxy-server=http://127.0.0.1:7897",
    ],
  });
  try {
    const page = await browser.newPage();
    await page.setUserAgent(CHROME_UA);
    await page.evaluateOnNewDocument(() => {
      Object.defineProperty(navigator, "webdriver", { get: () => undefined });
    });
    const authUrl = OPENAUTH.authorizeBase + "pc" + Math.random().toString(36).slice(2);
    await page.goto(authUrl, { waitUntil: "networkidle2", timeout: 60000 });
    const gl = await page.waitForSelector('a[href*="/google/authorize"]', {
      timeout: 10000,
    });
    await Promise.all([
      page
        .waitForNavigation({ waitUntil: "domcontentloaded", timeout: 60000 })
        .catch(() => {}),
      gl.click(),
    ]);
    await page.waitForSelector("#identifierId", { visible: true, timeout: 30000 });
    // Wait for botguard global to appear
    await page.waitForFunction(
      () => window.botguard && typeof window.botguard.a === "function",
      { timeout: 30000 }
    );
    await new Promise((r) => setTimeout(r, 1500));
    await page.click("#identifierId", { clickCount: 3 });
    await page.keyboard.press("Backspace");
    await page.type("#identifierId", acc.email, { delay: 16 });
    await new Promise((r) => setTimeout(r, 1200));

    const mint = await page.evaluate(async () => {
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
        return { err: "parse ds4 " + e.message };
      }
      const program = data[4] && data[4][4];
      const bg = window.botguard;
      if (!bg || typeof bg.a !== "function") {
        return { err: "no botguard.a", keys: Object.keys(window).filter((k) => /bot|bg/i.test(k)) };
      }
      if (!program) return { err: "no program", pack: data[4]?.slice?.(0, 3) };
      const emptyFns = [() => {}, () => {}, () => {}, () => {}];
      const el = document.querySelector("#identifierId");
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
        }, 3000);
      });
      const u = new URL(location.href);
      const W = window.WIZ_global_data || {};
      return {
        token,
        program,
        programLen: program.length,
        value: el?.value,
        dataInitial: el?.getAttribute("data-initial-value"),
        pageUrl: location.href,
        wiz: {
          at: W.SNlM0e,
          fSid: String(W.FdrFJe ?? ""),
          bl: W.cfb2h,
          dsh: u.searchParams.get("dsh") || W.Qzxixc,
          rart: u.searchParams.get("rart"),
          continue: u.searchParams.get("continue"),
          client_id: u.searchParams.get("client_id"),
          nonce: u.searchParams.get("nonce"),
          state: u.searchParams.get("state"),
          redirect_uri: u.searchParams.get("redirect_uri"),
          pageUrl: location.href,
        },
        env: {
          hw: navigator.hardwareConcurrency,
          languages: [...navigator.languages],
          webdriver: navigator.webdriver,
          outer: [outerWidth, outerHeight, innerWidth, innerHeight],
          screen: [screen.width, screen.height, screen.availLeft ?? 0, screen.availTop ?? 0],
          dpr: devicePixelRatio,
          chrome: Object.keys(window.chrome || {}),
          pluginsCtor: navigator.plugins?.constructor?.name,
        },
      };
    });
    if (mint?.err || !mint?.token?.startsWith?.("!")) {
      throw new Error("chrome mint failed: " + (mint?.err || mint?.token?.slice?.(0, 40)));
    }

    const cookies = await page.cookies(
      "https://accounts.google.com",
      "https://www.google.com"
    );
    const html = await page.content();
    return { ...mint, cookies, html };
  } finally {
    await browser.close();
  }
}

async function mintJsdom(html, pageUrl, email, cookie, program) {
  const pack = extractBotguardPack(html);
  pack.pageUrl = pageUrl;
  pack.email = email;
  pack.html = html;
  pack.cookie = cookie;
  if (program) pack.program = program;
  return mintBotguardToken(pack);
}

async function postMi(jar, wiz, email, token, pageUrl) {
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
  let lastErr;
  for (let i = 0; i < 4; i++) {
    try {
      const miRes = await googleBatch(jar, {
        url: miUrl,
        dsh: wiz.dsh,
        body: miBody,
        referer: pageUrl,
      });
      const miText = await miRes.text();
      return {
        ...assertMiAcceptsToken(miText),
        status: miRes.status,
        head: miText.slice(0, 120),
      };
    } catch (e) {
      lastErr = e;
      await new Promise((r) => setTimeout(r, 1200 * (i + 1)));
    }
  }
  return { TL: false, uicd: null, error: String(lastErr?.message || lastErr) };
}

function jarFromCookies(cookies) {
  const jar = new CookieJar();
  for (const c of cookies || []) {
    const domain = (c.domain || "accounts.google.com").replace(/^\./, "");
    jar.setRaw(
      `${c.name}=${c.value}; Domain=${c.domain || domain}; Path=${c.path || "/"}`,
      domain
    );
  }
  return jar;
}

async function undiciSession() {
  const jar = new CookieJar();
  const authUrl = OPENAUTH.authorizeBase + "uj" + Math.random().toString(36).slice(2);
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
  };
}

// --- A: chrome token + chrome cookies ---
const chrome = await mintChrome();
console.log("chrome mint", chrome.token?.length, chrome.value, chrome.env);
// Brief pause after browser close so proxy/TLS can settle
await new Promise((r) => setTimeout(r, 2000));
const jarChrome = jarFromCookies(chrome.cookies);
const A = await postMi(
  jarChrome,
  chrome.wiz,
  acc.email,
  chrome.token,
  chrome.pageUrl
);
console.log("A chrome+chrome", A);

// --- B: jsdom same program + undici session ---
const sess = await undiciSession();
const mintJ = await mintJsdom(
  sess.html,
  sess.pageUrl,
  acc.email,
  sess.jar.header(sess.pageUrl),
  chrome.program // force same program as chrome
);
console.log("jsdom mint", mintJ.bang, mintJ.token?.length);
const B =
  mintJ.bang &&
  (await postMi(sess.jar, sess.wiz, acc.email, mintJ.token, sess.pageUrl));
console.log("B jsdom+jsdom", B);

// --- C: chrome token + undici session (path C) ---
const C = await postMi(
  sess.jar,
  sess.wiz,
  acc.email,
  chrome.token,
  sess.pageUrl
);
console.log("C chrome-token+undici-session", C);

// --- D: jsdom token + chrome session ---
const D =
  mintJ.bang &&
  (await postMi(jarChrome, chrome.wiz, acc.email, mintJ.token, chrome.pageUrl));
console.log("D jsdom-token+chrome-session", D);

// token structure
function parts(tok) {
  if (!tok) return null;
  return {
    len: tok.length,
    head24: tok.slice(0, 24),
    mid40: tok.slice(40, 80),
    markers: [...tok.matchAll(/AAAA[A-Za-z0-9_-]{4,16}/g)].map((m) => m[0]),
  };
}

const out = {
  A: { label: "chrome-token+chrome-cookies", ...A, tokenLen: chrome.token?.length },
  B: { label: "jsdom-token+jsdom-session", ...B, tokenLen: mintJ.token?.length },
  C: { label: "chrome-token+undici-session", ...C, tokenLen: chrome.token?.length },
  D: { label: "jsdom-token+chrome-session", ...D, tokenLen: mintJ.token?.length },
  chromeTok: parts(chrome.token),
  jsdomTok: parts(mintJ.token),
  chromeEnv: chrome.env,
  programLen: chrome.programLen,
  sameProgram: true,
};
writeFileSync(SCRATCH + "/path_c_oracle.json", JSON.stringify(out, null, 2));
writeFileSync(
  SCRATCH + "/mint-accept.json",
  JSON.stringify(
    {
      engine: "jsdom",
      bang: mintJ.bang,
      tokenLen: mintJ.token?.length,
      TL: !!B?.TL,
      uicd: !!B?.uicd,
      ts: Date.now(),
    },
    null,
    2
  )
);
writeFileSync(
  SCRATCH + "/mint-accept-chrome.json",
  JSON.stringify(
    {
      engine: "chrome-mint-only",
      bang: true,
      tokenLen: chrome.token?.length,
      TL: !!A?.TL,
      uicd: !!A?.uicd,
      pathC_undici: !!C?.TL,
      ts: Date.now(),
    },
    null,
    2
  )
);
console.log(JSON.stringify(out, null, 2));
process.exit(A?.TL && C?.TL ? (B?.TL ? 0 : 2) : 1);
