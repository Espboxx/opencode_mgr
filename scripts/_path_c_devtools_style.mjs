/**
 * Path-C with tight timing: puppeteer chrome mint → immediate undici MI
 * + jsdom mint same undici session.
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

// undici session first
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
  };
}

// jsdom mint
const mintJ = await mintBotguardToken({
  interpreter: pack.interpreter,
  program: pack.program,
  email: acc.email,
  html,
  pageUrl,
  cookie: jar.header(pageUrl),
});
const jsdomMi = mintJ.bang ? await mi(mintJ.token) : { err: "no bang" };

// chrome mint with undici program — tight
const browser = await puppeteer.launch({
  headless: "new",
  args: [
    "--disable-blink-features=AutomationControlled",
    "--proxy-server=http://127.0.0.1:7897",
  ],
});
let chromeTok = null;
let chromeErr = null;
try {
  const page = await browser.newPage();
  await page.setUserAgent(CHROME_UA);
  page.setDefaultTimeout(90000);
  const aurl = OPENAUTH.authorizeBase + "px" + Math.random().toString(36).slice(2);
  await page.goto(aurl, { waitUntil: "domcontentloaded", timeout: 90000 });
  await page.waitForSelector('a[href*="/google/authorize"]', { timeout: 30000 });
  await Promise.all([
    page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 90000 }).catch(() => {}),
    page.click('a[href*="/google/authorize"]'),
  ]);
  await page.waitForSelector("#identifierId", { timeout: 60000 });
  // wait botguard with longer timeout
  for (let i = 0; i < 60; i++) {
    const ok = await page.evaluate(() => !!(window.botguard && window.botguard.a));
    if (ok) break;
    await new Promise((r) => setTimeout(r, 500));
  }
  await page.type("#identifierId", acc.email, { delay: 5 });
  chromeTok = await page.evaluate(async (program) => {
    const emptyFns = [() => {}, () => {}, () => {}, () => {}];
    return await new Promise((resolve) => {
      const t = setTimeout(() => resolve(null), 18000);
      let snap = null;
      try {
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
      } catch (e) {
        clearTimeout(t);
        return resolve(null);
      }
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
  }, pack.program);
} catch (e) {
  chromeErr = e.message;
} finally {
  await browser.close().catch(() => {});
}

const chromeMi =
  chromeTok && chromeTok.startsWith("!")
    ? await mi(chromeTok)
    : { err: chromeErr || "no chrome token" };

const out = {
  ts: Date.now(),
  programLen: pack.program.length,
  programHead: pack.program.slice(0, 40),
  jsdom: {
    bang: mintJ.bang,
    len: mintJ.token?.length,
    head: mintJ.token?.slice(0, 40),
    mi: jsdomMi,
  },
  chrome: {
    bang: !!(chromeTok && chromeTok.startsWith("!")),
    len: chromeTok?.length,
    head: chromeTok?.slice(0, 40),
    err: chromeErr,
    mi_on_undici_session: chromeMi,
  },
  conclusion:
    chromeMi?.TL && !jsdomMi?.TL
      ? "host residual confirmed"
      : chromeMi?.TL && jsdomMi?.TL
        ? "jsdom accepted"
        : "inconclusive",
};

writeFileSync(S + "/path_c_oracle.json", JSON.stringify(out, null, 2));
if (jsdomMi?.TL) {
  writeFileSync(
    S + "/mint-accept.json",
    JSON.stringify(
      {
        engine: "jsdom",
        bang: true,
        tokenLen: mintJ.token.length,
        tokenHead: mintJ.token.slice(0, 48),
        ...jsdomMi,
        miStatus: jsdomMi.status,
        ts: Date.now(),
        via: "path_c_jsdom",
      },
      null,
      2
    )
  );
}
console.log(JSON.stringify(out, null, 2));
process.exit(jsdomMi?.TL ? 0 : chromeMi?.TL ? 2 : 1);
