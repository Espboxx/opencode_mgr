/**
 * Fresh path-C oracle: same undici session, chrome token vs jsdom token → MI.
 * Proves residual is host mint quality, not session/payload.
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
  assertMiAcceptsToken,
  buildMi613eParams,
} from "../src/protocolLoginZero.js";
import { CHROME_UA, OPENAUTH, RPC } from "../src/env.js";
import { parseAccounts } from "../src/accountParser.js";

const SCRATCH =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());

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
  return {
    ...assertMiAcceptsToken(text),
    status: miRes.status,
    bodyHead: text.slice(0, 120),
  };
}

// --- undici session (jsdom path) ---
const jar = new CookieJar();
const authUrl = OPENAUTH.authorizeBase + "pc" + Math.random().toString(36).slice(2);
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

// jsdom mint
const jsMint = await mintBotguardToken({
  interpreter: pack.interpreter,
  program: pack.program,
  globalName: pack.globalName,
  pageUrl,
  email: acc.email,
  html,
  cookie: jar.header(pageUrl),
});
const jsTok = jsMint.token;
const jsMi = jsTok?.startsWith("!")
  ? await mi(jar, pageUrl, wiz, acc.email, jsTok)
  : { TL: false, err: "no js token", bang: jsMint.bang };

// chrome mint (research only — proves host residual)
const browser = await puppeteer.launch({
  headless: "new",
  args: [
    "--disable-blink-features=AutomationControlled",
    "--proxy-server=http://127.0.0.1:7897",
  ],
});
const page = await browser.newPage();
await page.setUserAgent(CHROME_UA);
const cAuth = OPENAUTH.authorizeBase + "ch" + Math.random().toString(36).slice(2);
await page.goto(cAuth, { waitUntil: "networkidle2", timeout: 60000 });
const gl = await page.waitForSelector('a[href*="/google/authorize"]', {
  timeout: 10000,
});
await Promise.all([
  page
    .waitForNavigation({ waitUntil: "domcontentloaded", timeout: 60000 })
    .catch(() => {}),
  gl.click(),
]);
await page.waitForSelector("#identifierId", { timeout: 30000 });
await page.waitForFunction(() => window.botguard?.a, { timeout: 30000 });
await page.click("#identifierId", { clickCount: 3 });
await page.keyboard.press("Backspace");
await page.type("#identifierId", acc.email, { delay: 12 });
await new Promise((r) => setTimeout(r, 800));

const chromeMint = await page.evaluate(async () => {
  const html = document.documentElement.innerHTML;
  const start = html.indexOf("key: 'ds:4'");
  const chunk = html.slice(start, start + 250000);
  const dataPart = chunk.slice(chunk.indexOf("data:") + 5);
  const data = new Function(
    "return (" + dataPart.slice(0, dataPart.indexOf(", sideChannel")) + ")"
  )();
  const program = data[4][4];
  const emptyFns = [() => {}, () => {}, () => {}, () => {}];
  const token = await new Promise((resolve) => {
    const t = setTimeout(() => resolve(null), 15000);
    let snap = null;
    window.botguard.a(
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
    }, 4000);
  });
  return {
    token,
    programLen: program.length,
    bang: !!(token && token.startsWith("!") && token.length > 800),
  };
});
await browser.close();

const chTok = chromeMint.token;
// chrome token on jsdom undici session (path C control)
const chMiOnJsdomSession = chTok?.startsWith("!")
  ? await mi(jar, pageUrl, wiz, acc.email, chTok)
  : { TL: false, err: "no chrome token" };

function headHex(tok) {
  if (!tok || tok[0] !== "!") return null;
  let b = tok.slice(1).replace(/-/g, "+").replace(/_/g, "/");
  while (b.length % 4) b += "=";
  try {
    return Buffer.from(b, "base64").subarray(0, 24).toString("hex");
  } catch {
    return null;
  }
}

const out = {
  ts: Date.now(),
  jsdom: {
    bang: jsMint.bang,
    len: jsTok?.length,
    head24: jsTok?.slice(0, 24),
    headHex: headHex(jsTok),
    programLen: pack.program.length,
    mi: jsMi,
    engine: "jsdom",
  },
  chrome: {
    bang: chromeMint.bang,
    len: chTok?.length,
    head24: chTok?.slice(0, 24),
    headHex: headHex(chTok),
    programLen: chromeMint.programLen,
    mi_on_jsdom_session: chMiOnJsdomSession,
  },
  conclusion:
    chMiOnJsdomSession.TL && !jsMi.TL
      ? "host residual: chrome token TL on undici session; jsdom token uicd"
      : "unexpected — recheck",
};
writeFileSync(SCRATCH + "/path_c_oracle.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
