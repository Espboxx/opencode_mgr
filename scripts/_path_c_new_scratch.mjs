/**
 * Path-C oracle into grok-goal-01f64fa3363a scratch.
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
import { CHROME_UA, OPENAUTH, RPC } from "../src/env.js";
import { parseAccounts } from "../src/accountParser.js";

const S = "C:/Users/93715/AppData/Local/Temp/grok-goal-01f64fa3363a/implementer";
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
  const text = await miRes.text();
  return { ...assertMiAcceptsToken(text), status: miRes.status };
}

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

const jsMint = await mintBotguardToken({
  ...pack,
  pageUrl,
  email: acc.email,
  html,
  cookie: jar.header(pageUrl),
});
const jsMi = jsMint.bang
  ? await mi(jar, pageUrl, wiz, jsMint.token)
  : { err: "no js" };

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
  let program = null;
  let idx = 0;
  while (true) {
    const s = html.indexOf("key: 'ds:", idx);
    if (s < 0) break;
    const chunk = html.slice(s, s + 300000);
    const ds = chunk.indexOf("data:");
    if (ds < 0) {
      idx = s + 5;
      continue;
    }
    const dataPart = chunk.slice(ds + 5);
    const end = dataPart.indexOf(", sideChannel");
    if (end <= 0) {
      idx = s + 5;
      continue;
    }
    try {
      const data = new Function(
        "return (" + dataPart.slice(0, end) + ")"
      )();
      const walk = (n) => {
        if (!n) return;
        if (Array.isArray(n)) {
          if (
            n[0] === "bfkj" &&
            typeof n[4] === "string" &&
            n[4].length > (program?.length || 0)
          ) {
            program = n[4];
          }
          n.forEach(walk);
        }
      };
      walk(data);
    } catch {
      /* next */
    }
    idx = s + 5;
  }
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
    programLen: program?.length,
    programHead: program?.slice(0, 24),
  };
});
await browser.close();

const chMi = chromeMint.token?.startsWith("!")
  ? await mi(jar, pageUrl, wiz, chromeMint.token)
  : { err: "no ch" };

const out = {
  ts: Date.now(),
  jsdom: {
    bang: jsMint.bang,
    len: jsMint.token?.length,
    head: jsMint.token?.slice(0, 32),
    packLen: pack.program?.length,
    mi: jsMi,
  },
  chrome: {
    bang: !!chromeMint.token?.startsWith("!"),
    len: chromeMint.token?.length,
    head: chromeMint.token?.slice(0, 32),
    programLen: chromeMint.programLen,
    mi_on_undici_session: chMi,
  },
  conclusion:
    chMi.TL && !jsMi.TL
      ? "host residual confirmed"
      : JSON.stringify({ chMi, jsMi }),
};
writeFileSync(S + "/path_c_oracle.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
