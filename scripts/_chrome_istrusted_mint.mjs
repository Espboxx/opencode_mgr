/**
 * Count Event.isTrusted during chrome mint; confirm TL still holds.
 */
import { readFileSync, writeFileSync } from "node:fs";
import puppeteer from "puppeteer";
import {
  CookieJar,
  resolveProxy,
  installProxy,
  batchUrl,
  batchBody,
  googleBatch,
} from "../src/httpJar.js";
import { extractBotguardPack, extractWizContext } from "../src/botguardMint.js";
import {
  buildMi613eParams,
  assertMiAcceptsToken,
} from "../src/protocolLoginZero.js";
import { CHROME_UA, OPENAUTH, RPC } from "../src/env.js";
import { parseAccounts } from "../src/accountParser.js";

const S =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-01f64fa3363a/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());

const browser = await puppeteer.launch({
  headless: "new",
  args: [
    "--disable-blink-features=AutomationControlled",
    "--proxy-server=http://127.0.0.1:7897",
  ],
});
const page = await browser.newPage();
await page.setUserAgent(CHROME_UA);
const authUrl = OPENAUTH.authorizeBase + "it" + Math.random().toString(36).slice(2);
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
await page.waitForSelector("#identifierId", { timeout: 30000 });
await page.waitForFunction(() => window.botguard?.a, { timeout: 30000 });
const pageUrl = page.url();
const html = await page.content();
const pack = extractBotguardPack(html);
const wiz = extractWizContext(html, pageUrl);

const mint = await page.evaluate(async (program, email) => {
  const log = [];
  const odisp = EventTarget.prototype.dispatchEvent;
  EventTarget.prototype.dispatchEvent = function (ev) {
    try {
      log.push({ type: ev?.type, isTrusted: ev?.isTrusted });
    } catch {}
    return odisp.call(this, ev);
  };
  // also count isTrusted getter on Event.prototype if possible
  let itReads = 0;
  try {
    const d = Object.getOwnPropertyDescriptor(Event.prototype, "isTrusted");
    if (d?.get) {
      Object.defineProperty(Event.prototype, "isTrusted", {
        configurable: true,
        get() {
          itReads++;
          return d.get.call(this);
        },
      });
    }
  } catch {}

  const el = document.querySelector("#identifierId");
  if (el) {
    el.value = email;
    el.setAttribute("data-initial-value", email);
  }
  const emptyFns = [() => {}, () => {}, () => {}, () => {}];
  const token = await new Promise((resolve) => {
    const t = setTimeout(() => resolve(null), 16000);
    let snap = null;
    botguard.a(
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
    bang: !!(token && token[0] === "!"),
    len: token?.length,
    hasAAAA: !!(token && token.includes("AAAA")),
    token,
    dispatchN: log.length,
    trustedN: log.filter((x) => x.isTrusted).length,
    untrustedN: log.filter((x) => x.isTrusted === false).length,
    itReads,
    dispatchLog: log.slice(0, 40),
  };
}, pack.program, acc.email);

const jar = new CookieJar();
for (const c of await page.cookies()) {
  jar.setRaw(
    `${c.name}=${c.value}; Domain=${c.domain}; Path=${c.path || "/"}`,
    (c.domain || "accounts.google.com").replace(/^\./, "")
  );
}
let mi = null;
if (mint.bang) {
  const miParams = buildMi613eParams({
    email: acc.email,
    bgToken: mint.token,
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
  mi = { ...assertMiAcceptsToken(await miRes.text()), status: miRes.status };
}
await browser.close();
const out = {
  mint: {
    bang: mint.bang,
    len: mint.len,
    hasAAAA: mint.hasAAAA,
    dispatchN: mint.dispatchN,
    trustedN: mint.trustedN,
    untrustedN: mint.untrustedN,
    itReads: mint.itReads,
    dispatchLog: mint.dispatchLog,
  },
  mi,
};
writeFileSync(S + "/chrome_istrusted_mint.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
process.exit(mi?.TL ? 0 : 1);
