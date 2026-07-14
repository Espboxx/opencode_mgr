/**
 * Capture LIVE natural submit program from Chrome bg.a hook, then:
 * A) mint that program inside Chrome (control TL)
 * B) mint same program in jsdom
 * C) MI both on undici session
 * Also dump token length band and a() call counts.
 */
import { readFileSync, writeFileSync } from "node:fs";
import puppeteer from "puppeteer";
import {
  CookieJar, resolveProxy, installProxy, jarFetch, absUrl, batchUrl, batchBody, googleBatch,
} from "../src/httpJar.js";
import { extractBotguardPack, extractWizContext, mintBotguardToken } from "../src/botguardMint.js";
import { buildMi613eParams, assertMiAcceptsToken } from "../src/protocolLoginZero.js";
import { createFingerprintEnv, OPENAUTH, RPC, CHROME_UA } from "../src/env.js";
import { parseAccounts } from "../src/accountParser.js";

const SCRATCH =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer";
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
await page.evaluateOnNewDocument(() => {
  Object.defineProperty(navigator, "webdriver", { get: () => undefined });
});

const authUrl = OPENAUTH.authorizeBase + "lp" + Math.random().toString(36).slice(2);
await page.goto(authUrl, { waitUntil: "networkidle2", timeout: 60000 });
const gl = await page.waitForSelector('a[href*="/google/authorize"]', { timeout: 10000 });
await Promise.all([
  page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 60000 }).catch(() => {}),
  gl.click(),
]);
await page.waitForSelector("#identifierId", { visible: true, timeout: 30000 });
await page.waitForFunction(() => window.botguard && typeof window.botguard.a === "function", {
  timeout: 30000,
});
await new Promise((r) => setTimeout(r, 1500));

// Hook ALL bg methods before typing
await page.evaluate(() => {
  window.__CAP = { calls: [], toks: [] };
  const bg = window.botguard;
  for (const name of Object.keys(bg)) {
    if (typeof bg[name] !== "function") continue;
    const orig = bg[name].bind(bg);
    bg[name] = function (...args) {
      const rec = {
        name,
        n: args.length,
        progLen: typeof args[0] === "string" ? args[0].length : null,
        progHead: typeof args[0] === "string" ? args[0].slice(0, 24) : null,
        progPrefix: typeof args[0] === "string" ? args[0].slice(0, 3) : null,
      };
      if (typeof args[0] === "string" && args[0].length > 5000) {
        window.__CAP.lastProg = args[0];
        window.__CAP.calls.push(rec);
      }
      // wrap asyncSnap
      if (typeof args[1] === "function") {
        const ocb = args[1];
        args[1] = function (snap) {
          if (typeof snap === "function") {
            const os = snap;
            return ocb.call(this, function (cb, conf) {
              return os.call(this, function (tok) {
                window.__CAP.toks.push({
                  via: name,
                  len: String(tok).length,
                  bang: String(tok).startsWith("!"),
                  head: String(tok).slice(0, 40),
                  token: String(tok),
                });
                return cb.apply(this, arguments);
              }, conf);
            });
          }
          return ocb.apply(this, arguments);
        };
      }
      return orig(...args);
    };
  }
});

const pageUrl = page.url();
const html = await page.content();
const wiz = extractWizContext(html, pageUrl);
const pack = extractBotguardPack(html);

// Natural type + enter to trigger submit mint
await page.click("#identifierId", { clickCount: 3 });
await page.keyboard.press("Backspace");
await page.type("#identifierId", acc.email, { delay: 14 });
await page.keyboard.press("Enter");
// wait for password or captcha
await Promise.race([
  page.waitForSelector('input[type="password"]', { visible: true, timeout: 45000 }),
  page.waitForSelector("#captchaimg", { timeout: 45000 }),
  new Promise((r) => setTimeout(r, 20000)),
]).catch(() => {});
await new Promise((r) => setTimeout(r, 1500));

const cap = await page.evaluate(() => ({
  calls: window.__CAP?.calls || [],
  toks: (window.__CAP?.toks || []).map((t) => ({
    via: t.via,
    len: t.len,
    bang: t.bang,
    head: t.head,
  })),
  lastProgLen: window.__CAP?.lastProg?.length || 0,
  lastProgHead: window.__CAP?.lastProg?.slice(0, 40) || null,
  lastProgPrefix: window.__CAP?.lastProg?.slice(0, 3) || null,
  hasLastProg: !!window.__CAP?.lastProg,
  ds4Len: (() => {
    try {
      const html = document.documentElement.innerHTML;
      const start = html.indexOf("key: 'ds:4'");
      const chunk = html.slice(start, start + 250000);
      const dataPart = chunk.slice(chunk.indexOf("data:") + 5);
      const data = new Function(
        "return (" + dataPart.slice(0, dataPart.indexOf(", sideChannel")) + ")"
      )();
      return data[4][4]?.length;
    } catch {
      return null;
    }
  })(),
}));

// Save natural program
const lastProg = await page.evaluate(() => window.__CAP?.lastProg || null);
if (lastProg) {
  writeFileSync(SCRATCH + "/live_submit_prog.txt", lastProg);
}

// Best natural token from hooks
const bestNat = (await page.evaluate(() => {
  const toks = window.__CAP?.toks || [];
  const bangs = toks.filter((t) => t.bang && t.len > 800);
  bangs.sort((a, b) => b.len - a.len);
  return bangs[0] || null;
}));

// jar from chrome cookies
const jar = new CookieJar();
for (const c of await page.cookies()) {
  jar.setRaw(
    `${c.name}=${c.value}; Domain=${c.domain}; Path=${c.path || "/"}`,
    (c.domain || "accounts.google.com").replace(/^\./, "")
  );
}

async function miToken(token, label) {
  if (!token) return { label, skip: true };
  const miParams = buildMi613eParams({ email: acc.email, bgToken: token, wiz });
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
  return { label, status: miRes.status, ...assertMiAcceptsToken(text), tokenLen: token.length };
}

const results = {
  cap,
  bestNat: bestNat
    ? { len: bestNat.len, bang: bestNat.bang, head: bestNat.head, via: bestNat.via }
    : null,
  miNatural: null,
  miJsdomSubmitProg: null,
  miJsdomDs4: null,
  miChromeManualDs4: null,
};

if (bestNat?.token) {
  results.miNatural = await miToken(bestNat.token, "natural-hook");
}

// Manual chrome mint with ds4 program (control)
const chromeManual = await page.evaluate(async (program) => {
  const emptyFns = [() => {}, () => {}, () => {}, () => {}];
  // restore original? may be wrapped — still works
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
        snap((tok) => {
          clearTimeout(t);
          resolve(tok);
        }, [null, null, null, null]);
      } else {
        clearTimeout(t);
        resolve(null);
      }
    }, 3000);
  });
  return {
    bang: !!(token && String(token).startsWith("!") && token.length > 800),
    len: token?.length,
    token,
  };
}, pack.program);
results.miChromeManualDs4 = await miToken(chromeManual.token, "chrome-manual-ds4");

await browser.close();

// jsdom mint with submit program if available, else ds4
const progForJsdom = lastProg || pack.program;
const jsdomMint = await mintBotguardToken({
  interpreter: pack.interpreter,
  program: progForJsdom,
  pageUrl,
  email: acc.email,
  html,
  cookie: jar.header(pageUrl),
});
results.jsdomMint = {
  bang: jsdomMint.bang,
  len: jsdomMint.token?.length,
  head: jsdomMint.token?.slice(0, 40),
  loadVia: jsdomMint.loadVia,
};
if (jsdomMint.bang) {
  results.miJsdomSubmitProg = await miToken(jsdomMint.token, "jsdom-submit-or-ds4");
}

// also ds4-only jsdom
if (lastProg && lastProg !== pack.program) {
  const j2 = await mintBotguardToken({
    interpreter: pack.interpreter,
    program: pack.program,
    pageUrl,
    email: acc.email,
    html,
    cookie: jar.header(pageUrl),
  });
  results.jsdomDs4 = { bang: j2.bang, len: j2.token?.length };
  if (j2.bang) results.miJsdomDs4 = await miToken(j2.token, "jsdom-ds4");
}

// write mint-accept from best jsdom attempt
const jsAccept = results.miJsdomSubmitProg || results.miJsdomDs4;
if (jsAccept && !jsAccept.skip) {
  writeFileSync(
    SCRATCH + "/mint-accept.json",
    JSON.stringify(
      {
        engine: "jsdom",
        bang: true,
        tokenLen: jsAccept.tokenLen,
        TL: jsAccept.TL,
        uicd: jsAccept.uicd,
        firstAuth: jsAccept.firstAuth,
        pwd: jsAccept.pwd,
        tlValue: jsAccept.tlValue,
        miStatus: jsAccept.status,
        via: jsAccept.label,
        ts: Date.now(),
      },
      null,
      2
    )
  );
}

writeFileSync(SCRATCH + "/live_prog_matrix.json", JSON.stringify(results, null, 2));
console.log(JSON.stringify(results, null, 2));
process.exit(jsAccept?.TL ? 0 : 1);
