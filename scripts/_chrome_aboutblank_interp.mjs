/**
 * about:blank Chrome mint with ONLY eval(interpreter)+program — no accounts.google page scripts.
 * Proves residual is Blink host, not page DOM/gstatic.
 */
import { readFileSync, writeFileSync } from "node:fs";
import puppeteer from "puppeteer";
import {
  CookieJar, resolveProxy, installProxy, jarFetch, absUrl, batchUrl, batchBody, googleBatch,
} from "../src/httpJar.js";
import { extractBotguardPack, extractWizContext } from "../src/botguardMint.js";
import { buildMi613eParams, assertMiAcceptsToken } from "../src/protocolLoginZero.js";
import { CHROME_UA, OPENAUTH, RPC } from "../src/env.js";
import { parseAccounts } from "../src/accountParser.js";

const SCRATCH =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());

// HTTP session for program+wiz+MI
const jar = new CookieJar();
const authUrl = OPENAUTH.authorizeBase + "ab" + Math.random().toString(36).slice(2);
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
const wiz = extractWizContext(html, pageUrl);
const pack = extractBotguardPack(html);

const browser = await puppeteer.launch({
  headless: "new",
  args: ["--disable-blink-features=AutomationControlled", "--proxy-server=http://127.0.0.1:7897"],
});
const page = await browser.newPage();
await page.setUserAgent(CHROME_UA);
await page.goto("about:blank");

// Inject minimal DOM + mint like jsdom does
const mint = await page.evaluate(
  async (interp, program, email, ua) => {
    // minimal navigator already chrome
    Object.defineProperty(navigator, "webdriver", { get: () => false });
    // identifier
    const el = document.createElement("input");
    el.id = "identifierId";
    el.type = "text";
    document.body.appendChild(el);
    el.value = email;
    el.setAttribute("data-initial-value", email);
    // eval interpreter only
    try {
      (0, eval)(interp);
    } catch (e) {
      return { err: "interp: " + e.message };
    }
    if (!window.botguard?.a) return { err: "no a", keys: Object.keys(window).filter((k) => /bot|guard/i.test(k)) };
    const emptyFns = [() => {}, () => {}, () => {}, () => {}];
    const token = await new Promise((resolve) => {
      const t = setTimeout(() => resolve(null), 16000);
      let snap = null;
      window.botguard.a(
        program,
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
      setTimeout(() => {
        if (typeof snap === "function") {
          snap((tok) => {
            clearTimeout(t);
            resolve(tok);
          }, [null, null, null, null]);
        } else {
          clearTimeout(t);
          resolve(null);
        }
      }, 4000);
    });
    return {
      bang: !!(token && token.startsWith("!") && token.length > 800),
      len: token?.length,
      token,
      keys: Object.keys(window.botguard || {}),
      ua: navigator.userAgent.slice(0, 40),
    };
  },
  pack.interpreter,
  pack.program,
  acc.email,
  CHROME_UA
);
await browser.close();

let accept = { TL: false, uicd: null };
if (mint.bang) {
  const miParams = buildMi613eParams({ email: acc.email, bgToken: mint.token, wiz });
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
  accept = assertMiAcceptsToken(await miRes.text());
}

const out = {
  mint: { bang: mint.bang, len: mint.len, err: mint.err, keys: mint.keys, ua: mint.ua },
  accept,
  conclusion: accept.TL
    ? "about:blank+interp in Blink = TL — residual is host not page"
    : "about:blank failed — need full page context",
};
writeFileSync(SCRATCH + "/chrome_aboutblank_interp.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
process.exit(accept.TL ? 0 : 1);
