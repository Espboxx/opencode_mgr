/**
 * Tight path-C: puppeteer mint → page.cookies() → immediate undici MI.
 * Same undici session also runs jsdom mint for comparison.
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
import { CHROME_UA, OPENAUTH, RPC } from "../src/env.js";
import {
  buildMi613eParams,
  assertMiAcceptsToken,
} from "../src/protocolLoginZero.js";
import { parseAccounts } from "../src/accountParser.js";

const S =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-01f64fa3363a/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());

async function mi(jar, pageUrl, wiz, token) {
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
  };
}

// --- undici session + jsdom first ---
const uJar = new CookieJar();
const authUrl = OPENAUTH.authorizeBase + "tt" + Math.random().toString(36).slice(2);
let r = await jarFetch(uJar, authUrl);
r = await jarFetch(uJar, OPENAUTH.googleAuthorize, { referer: authUrl });
let loc = absUrl(OPENAUTH.googleAuthorize, r.headers.get("location"));
r = await jarFetch(uJar, loc);
loc = absUrl(loc, r.headers.get("location"));
let uPageUrl = loc;
while (loc && r.status >= 300 && r.status < 400) {
  uPageUrl = loc;
  r = await jarFetch(uJar, loc);
  const n = absUrl(loc, r.headers.get("location"));
  if (!n) break;
  loc = n;
}
const uHtml = await r.text();
uPageUrl = loc || uPageUrl;
const uPack = extractBotguardPack(uHtml);
const uWiz = extractWizContext(uHtml, uPageUrl);

const mintJ = await mintBotguardToken({
  interpreter: uPack.interpreter,
  program: uPack.program,
  email: acc.email,
  html: uHtml,
  pageUrl: uPageUrl,
  cookie: uJar.header(uPageUrl),
});
const jsdomMi = mintJ.bang
  ? await mi(uJar, uPageUrl, uWiz, mintJ.token)
  : { err: "no bang" };

// --- chrome path with full cookie jar ---
const browser = await puppeteer.launch({
  headless: "new",
  args: [
    "--disable-blink-features=AutomationControlled",
    "--proxy-server=http://127.0.0.1:7897",
  ],
});
const out = { ts: Date.now(), jsdom: null, chrome: null };
try {
  const page = await browser.newPage();
  await page.setUserAgent(CHROME_UA);
  page.setDefaultTimeout(90000);
  const aurl = OPENAUTH.authorizeBase + "tc" + Math.random().toString(36).slice(2);
  await page.goto(aurl, { waitUntil: "networkidle2", timeout: 90000 });
  await page.waitForSelector('a[href*="/google/authorize"]', { timeout: 20000 });
  await Promise.all([
    page
      .waitForNavigation({ waitUntil: "domcontentloaded", timeout: 90000 })
      .catch(() => {}),
    page.click('a[href*="/google/authorize"]'),
  ]);
  await page.waitForSelector("#identifierId", { timeout: 60000 });
  for (let i = 0; i < 40; i++) {
    if (await page.evaluate(() => !!(window.botguard && window.botguard.a))) break;
    await new Promise((r) => setTimeout(r, 500));
  }
  const cPageUrl = page.url();
  const cHtml = await page.content();
  const cPack = extractBotguardPack(cHtml);
  const cWiz = extractWizContext(cHtml, cPageUrl);

  await page.click("#identifierId", { clickCount: 3 });
  await page.keyboard.press("Backspace");
  await page.type("#identifierId", acc.email, { delay: 8 });
  await new Promise((r) => setTimeout(r, 400));

  const chromeTok = await page.evaluate(async (program) => {
    const emptyFns = [() => {}, () => {}, () => {}, () => {}];
    return await new Promise((resolve) => {
      const t = setTimeout(() => resolve(null), 16000);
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
  }, cPack.program);

  // full cookie jar from chrome (includes httpOnly)
  const cJar = new CookieJar();
  for (const c of await page.cookies()) {
    cJar.setRaw(
      `${c.name}=${c.value}; Domain=${c.domain}; Path=${c.path || "/"}${c.httpOnly ? "; HttpOnly" : ""}${c.secure ? "; Secure" : ""}`,
      (c.domain || "accounts.google.com").replace(/^\./, "")
    );
  }

  const chromeOk = !!(chromeTok && chromeTok.startsWith("!") && chromeTok.length > 800);
  // MI on chrome cookies + chrome wiz IMMEDIATELY
  let chromeMiChromeJar = null;
  let chromeMiUndiciJar = null;
  if (chromeOk) {
    chromeMiChromeJar = await mi(cJar, cPageUrl, cWiz, chromeTok);
    // same token on undici session (path C classic)
    chromeMiUndiciJar = await mi(uJar, uPageUrl, uWiz, chromeTok);
  }

  out.chrome = {
    bang: chromeOk,
    len: chromeTok?.length,
    head: chromeTok?.slice(0, 40),
    hasAAAA: !!(chromeTok && chromeTok.includes("AAAA")),
    programLen: cPack.program.length,
    programHead: cPack.program.slice(0, 40),
    cookieN: (await page.cookies()).length,
    mi_chrome_jar: chromeMiChromeJar,
    mi_undici_jar: chromeMiUndiciJar,
  };

  // also mint jsdom with chrome program immediately on undici
  if (chromeOk) {
    const mintX = await mintBotguardToken({
      interpreter: cPack.interpreter,
      program: cPack.program,
      email: acc.email,
      html: uHtml,
      pageUrl: uPageUrl,
      cookie: uJar.header(uPageUrl),
    });
    out.jsdomChromeProg = {
      bang: mintX.bang,
      len: mintX.token?.length,
      head: mintX.token?.slice(0, 40),
      hasAAAA: mintX.token?.includes("AAAA"),
      mi: mintX.bang ? await mi(uJar, uPageUrl, uWiz, mintX.token) : null,
    };
  }
} catch (e) {
  out.chrome = { err: e.message, stack: String(e.stack).split("\n").slice(0, 8) };
} finally {
  await browser.close().catch(() => {});
}

out.jsdom = {
  bang: mintJ.bang,
  len: mintJ.token?.length,
  head: mintJ.token?.slice(0, 40),
  hasAAAA: mintJ.token?.includes("AAAA"),
  programLen: uPack.program.length,
  programHead: uPack.program.slice(0, 40),
  mi: jsdomMi,
};

out.conclusion =
  out.chrome?.mi_undici_jar?.TL && !jsdomMi?.TL
    ? "host residual confirmed"
    : out.chrome?.mi_chrome_jar?.TL && !out.chrome?.mi_undici_jar?.TL
      ? "chrome token needs chrome cookies"
      : out.jsdomChromeProg?.mi?.TL
        ? "jsdom chrome-prog accepted"
        : jsdomMi?.TL
          ? "jsdom accepted"
          : "no TL";

writeFileSync(S + "/path_c_tight.json", JSON.stringify(out, null, 2));
writeFileSync(S + "/path_c_oracle.json", JSON.stringify(out, null, 2));

if (jsdomMi?.TL || out.jsdomChromeProg?.mi?.TL) {
  const w = jsdomMi?.TL ? jsdomMi : out.jsdomChromeProg.mi;
  const tok = jsdomMi?.TL ? mintJ.token : null;
  writeFileSync(
    S + "/mint-accept.json",
    JSON.stringify(
      {
        engine: "jsdom",
        bang: true,
        tokenLen: w.tokenLen,
        tokenHead: w.head,
        TL: true,
        uicd: false,
        firstAuth: w.firstAuth,
        pwd: w.pwd,
        tlValue: w.tlValue,
        miStatus: w.status,
        ts: Date.now(),
        via: "path_c_tight",
      },
      null,
      2
    )
  );
}

console.log(JSON.stringify(out, null, 2));
process.exit(jsdomMi?.TL || out.jsdomChromeProg?.mi?.TL ? 0 : out.chrome?.mi_chrome_jar?.TL || out.chrome?.mi_undici_jar?.TL ? 2 : 1);
