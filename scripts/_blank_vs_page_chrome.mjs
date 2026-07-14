/**
 * Chrome: mint on about:blank (interp only) vs accounts page cold reeval.
 * Proves whether AccountsSignInUi page shell (streamz/layout JSON) is required for TL.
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
  assertMiAcceptsToken,
  buildMi613eParams,
} from "../src/protocolLoginZero.js";
import { parseAccounts } from "../src/accountParser.js";

const S =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-01f64fa3363a/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());

function r52(tok) {
  if (!tok?.startsWith("!")) return null;
  let b = tok.slice(1).replace(/-/g, "+").replace(/_/g, "/");
  while (b.length % 4) b += "=";
  const buf = Buffer.from(b, "base64");
  for (let i = 85; i < 130 && i < buf.length - 8; i++) {
    if (buf[i] === 0x52)
      return {
        at: i,
        prev: buf.readUInt32BE(i - 4),
        next: buf.readUInt32BE(i + 1),
        hasAAAA: tok.includes("AAAA"),
        len: tok.length,
      };
  }
  return { hasAAAA: tok?.includes("AAAA"), len: tok?.length };
}

async function mi(jar, tok, wiz, pageUrl) {
  if (!tok?.startsWith("!")) return { err: "no bang" };
  const p = buildMi613eParams({ email: acc.email, bgToken: tok, wiz });
  const url = batchUrl({
    rpcids: RPC.email,
    sourcePath: RPC.sourceIdentifier,
    fSid: wiz.fSid,
    bl: wiz.bl,
    dsh: wiz.dsh,
    hl: "zh-CN",
  });
  const body = batchBody(RPC.email, p, wiz.at);
  const res = await googleBatch(jar, {
    url,
    dsh: wiz.dsh,
    body,
    referer: pageUrl,
  });
  return { status: res.status, ...assertMiAcceptsToken(await res.text()) };
}

async function mintInPage(page, interp, program, email) {
  return page.evaluate(
    async (interp, program, email) => {
      try {
        delete window.botguard;
      } catch {
        window.botguard = undefined;
      }
      const json = [];
      const ojs = JSON.stringify;
      JSON.stringify = function (v, ...a) {
        const s = ojs(v, ...a);
        if (s.length > 40 && json.length < 12)
          json.push({
            len: s.length,
            streamz: /streamz|\/bg\//i.test(s),
            layout: /^\s*\[9,/.test(s),
            head: s.slice(0, 100),
          });
        return s;
      };
      try {
        eval(interp);
      } catch (e) {
        return { err: "interp " + e.message };
      }
      const bg = window.botguard;
      if (!bg?.a) return { err: "no a", keys: bg && Object.keys(bg) };
      // ensure identifier-like input
      let el = document.querySelector("#identifierId");
      if (!el) {
        el = document.createElement("input");
        el.id = "identifierId";
        el.type = "text";
        document.body.appendChild(el);
      }
      el.value = email;
      el.setAttribute("data-initial-value", email);
      if (typeof bg.f === "function") {
        try {
          bg.f(() => {});
        } catch {}
      }
      const emptyFns = [() => {}, () => {}, () => {}, () => {}];
      const tok = await new Promise((resolve) => {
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
            snap((t2) => {
              clearTimeout(t);
              resolve(String(t2));
            }, [null, null, null, null]);
          } else {
            clearTimeout(t);
            resolve(null);
          }
        }, 4500);
      });
      return {
        tok,
        keys: Object.keys(bg),
        json,
        url: location.href.slice(0, 80),
      };
    },
    interp,
    program,
    email
  );
}

// undici pack
const jar = new CookieJar();
const authUrl =
  OPENAUTH.authorizeBase + "bv" + Math.random().toString(36).slice(2);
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

const browser = await puppeteer.launch({
  headless: "new",
  args: [
    "--disable-blink-features=AutomationControlled",
    "--proxy-server=http://127.0.0.1:7897",
  ],
});
const results = {};
try {
  // A) about:blank
  const p1 = await browser.newPage();
  await p1.setUserAgent(CHROME_UA);
  await p1.setViewport({ width: 1525, height: 904, deviceScaleFactor: 1.5 });
  await p1.goto("about:blank");
  await p1.evaluate(() => {
    document.body.innerHTML = '<input id="identifierId" type="text" />';
  });
  const blank = await mintInPage(
    p1,
    pack.interpreter,
    pack.program,
    acc.email
  );
  results.blank = {
    ...blank,
    r52: r52(blank.tok),
    mi: await mi(jar, blank.tok, wiz, pageUrl),
  };
  await p1.close();

  // B) accounts page cold
  const p2 = await browser.newPage();
  await p2.setUserAgent(CHROME_UA);
  await p2.setViewport({ width: 1525, height: 904, deviceScaleFactor: 1.5 });
  const aurl =
    OPENAUTH.authorizeBase + "bvc" + Math.random().toString(36).slice(2);
  await p2.goto(aurl, { waitUntil: "networkidle2", timeout: 90000 });
  await p2.waitForSelector('a[href*="/google/authorize"]', { timeout: 15000 });
  await Promise.all([
    p2
      .waitForNavigation({ waitUntil: "domcontentloaded", timeout: 90000 })
      .catch(() => {}),
    p2.click('a[href*="/google/authorize"]'),
  ]);
  await p2.waitForSelector("#identifierId", { timeout: 60000 });
  for (let i = 0; i < 50; i++) {
    if (await p2.evaluate(() => !!(window.botguard && window.botguard.a)))
      break;
    await new Promise((r) => setTimeout(r, 300));
  }
  const pageCold = await mintInPage(
    p2,
    pack.interpreter,
    pack.program,
    acc.email
  );
  results.accountsCold = {
    ...pageCold,
    r52: r52(pageCold.tok),
    mi: await mi(jar, pageCold.tok, wiz, pageUrl),
  };
  await p2.close();
} finally {
  await browser.close().catch(() => {});
}

// C) jsdom shipped
process.env.BOTGUARD_COLLECT_MS = "4500";
const shipped = await mintBotguardToken({
  ...pack,
  pageUrl,
  email: acc.email,
  html,
  cookie: jar.header(pageUrl),
});
results.jsdom = {
  bang: shipped.bang,
  r52: r52(shipped.token),
  mi: await mi(jar, shipped.token, wiz, pageUrl),
  len: shipped.token?.length,
};

// D) jsdom + gstatic opt-in
process.env.OPENCODE_MINT_GSTATIC = "1";
const gstatic = await mintBotguardToken({
  ...pack,
  pageUrl,
  email: acc.email,
  html,
  cookie: jar.header(pageUrl),
});
results.jsdomGstatic = {
  bang: gstatic.bang,
  r52: r52(gstatic.token),
  mi: await mi(jar, gstatic.token, wiz, pageUrl),
  len: gstatic.token?.length,
};
delete process.env.OPENCODE_MINT_GSTATIC;

const out = {
  programPrefix: pack.program.slice(0, 4),
  programLen: pack.program.length,
  results,
  conclusion: (() => {
    const b = results.blank?.mi?.TL;
    const a = results.accountsCold?.mi?.TL;
    const j = results.jsdom?.mi?.TL;
    const g = results.jsdomGstatic?.mi?.TL;
    if (a && !b)
      return "accounts page shell required for chrome TL (streamz/gstatic)";
    if (a && b) return "chrome TL without page shell — pure host";
    if (!a && b) return "unexpected blank TL";
    return `blankTL=${b} accountsTL=${a} jsdomTL=${j} gstaticTL=${g}`;
  })(),
};
writeFileSync(S + "/blank_vs_page_chrome.json", JSON.stringify(out, null, 2));
if (results.jsdom?.mi?.TL || results.jsdomGstatic?.mi?.TL) {
  const which = results.jsdomGstatic?.mi?.TL ? "gstatic" : "jsdom";
  const tok =
    which === "gstatic" ? gstatic.token : shipped.token;
  const m = which === "gstatic" ? results.jsdomGstatic.mi : results.jsdom.mi;
  writeFileSync(
    S + "/mint-accept.json",
    JSON.stringify(
      {
        engine: "jsdom",
        bang: true,
        tokenLen: tok?.length,
        hasAAAA: String(tok || "").includes("AAAA"),
        ...m,
        via: "blank_vs_page:" + which,
        ts: Date.now(),
      },
      null,
      2
    )
  );
} else {
  writeFileSync(
    S + "/mint-accept.json",
    JSON.stringify(
      {
        engine: "jsdom",
        bang: !!shipped.bang,
        tokenLen: shipped.token?.length,
        hasAAAA: String(shipped.token || "").includes("AAAA"),
        r52: r52(shipped.token),
        ...results.jsdom?.mi,
        miStatus: results.jsdom?.mi?.status,
        via: "blank_vs_page_jsdom_uicd",
        blankChromeTL: !!results.blank?.mi?.TL,
        accountsChromeTL: !!results.accountsCold?.mi?.TL,
        gstaticTL: !!results.jsdomGstatic?.mi?.TL,
        ts: Date.now(),
      },
      null,
      2
    )
  );
}
console.log(JSON.stringify(out, null, 2));
process.exit(
  results.jsdom?.mi?.TL || results.jsdomGstatic?.mi?.TL ? 0 : 3
);
