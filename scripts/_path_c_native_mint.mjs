/**
 * Path-C style same program+jar, but jsdom WITHOUT wrapping Date/perf/grv
 * (preserve native toString marks). Match chrome cold outer from puppeteer.
 * Goal: AAAA + body residual isolation without counter-wrap pollution.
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
  "C:/Users/93715/AppData/Local/Temp/grok-goal-9fa9d0f211cd/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());

function analyze(tok) {
  if (!tok?.startsWith("!")) return { err: "no bang", head: String(tok).slice(0, 40) };
  let b = tok.slice(1).replace(/-/g, "+").replace(/_/g, "/");
  while (b.length % 4) b += "=";
  const buf = Buffer.from(b, "base64");
  let r52 = null;
  for (let i = 85; i < 130 && i < buf.length - 8; i++) {
    if (buf[i] === 0x52) {
      r52 = {
        at: i,
        prev: buf.readUInt32BE(i - 4),
        next: buf[i + 1],
        bodyHex: buf
          .subarray(i + 5, Math.min(i + 64, buf.length))
          .toString("hex"),
        midHex: buf.subarray(5, 48).toString("hex"),
        headHex: buf.subarray(0, 16).toString("hex"),
      };
      break;
    }
  }
  return {
    len: tok.length,
    bytes: buf.length,
    hasAAAA: tok.includes("AAAA"),
    r52,
    fullHex: buf.toString("hex"),
  };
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

const jar = new CookieJar();
const authUrl =
  OPENAUTH.authorizeBase + "tpn" + Math.random().toString(36).slice(2);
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

// chrome cold — no Date wrap (preserve native)
const browser = await puppeteer.launch({
  headless: "new",
  args: [
    "--disable-blink-features=AutomationControlled",
    "--proxy-server=http://127.0.0.1:7897",
  ],
});
let cOut = null;
try {
  const page = await browser.newPage();
  await page.setUserAgent(CHROME_UA);
  await page.setViewport({ width: 1525, height: 904, deviceScaleFactor: 1.5 });
  const aurl =
    OPENAUTH.authorizeBase + "tpnc" + Math.random().toString(36).slice(2);
  await page.goto(aurl, { waitUntil: "networkidle2", timeout: 90000 });
  await page.waitForSelector('a[href*="/google/authorize"]', { timeout: 15000 });
  await Promise.all([
    page
      .waitForNavigation({ waitUntil: "domcontentloaded", timeout: 90000 })
      .catch(() => {}),
    page.click('a[href*="/google/authorize"]'),
  ]);
  await page.waitForSelector("#identifierId", { timeout: 60000 });
  for (let i = 0; i < 50; i++) {
    if (await page.evaluate(() => !!(window.botguard && window.botguard.a)))
      break;
    await new Promise((r) => setTimeout(r, 300));
  }
  cOut = await page.evaluate(
    async (interp, program, email) => {
      try {
        delete window.botguard;
      } catch {
        window.botguard = undefined;
      }
      eval(interp);
      const bg = window.botguard;
      if (!bg?.a) return { err: "no a" };
      const el = document.querySelector("#identifierId");
      if (el) {
        el.value = email;
        el.setAttribute("data-initial-value", email);
      }
      const emptyFns = [() => {}, () => {}, () => {}, () => {}];
      const tok = await new Promise((resolve) => {
        const t = setTimeout(() => resolve(null), 16000);
        let snap = null;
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
        }, 5500);
      });
      return {
        tok,
        outer: [outerWidth, outerHeight, innerWidth, innerHeight],
        screen: [
          screen.width,
          screen.height,
          screen.availWidth,
          screen.availHeight,
        ],
        dpr: devicePixelRatio,
        keys: Object.keys(bg),
      };
    },
    pack.interpreter,
    pack.program,
    acc.email
  );
} finally {
  await browser.close().catch(() => {});
}

// Use shipped mintBotguardToken path (base-js no-load markers, no onJsLoad)
const jMint = await mintBotguardToken({
  interpreter: pack.interpreter,
  program: pack.program,
  globalName: pack.globalName,
  pageUrl,
  email: acc.email,
  html,
  cookie: jar.header(pageUrl) || "",
});
const jTok = jMint?.token || null;

const cA = analyze(cOut?.tok);
const jA = analyze(jTok);
const cMi = await mi(jar, cOut?.tok, wiz, pageUrl);
const jMi = await mi(jar, jTok, wiz, pageUrl);

const slim = (a) => {
  if (!a) return a;
  const { fullHex, ...rest } = a;
  return rest;
};

const out = {
  note: "no counter wraps; native Date.now/perf marks preserved on jsdom",
  programHead: pack.program.slice(0, 48),
  programLen: pack.program.length,
  chrome: {
    ...slim(cA),
    mi: cMi,
    outer: cOut?.outer,
    screen: cOut?.screen,
    keys: cOut?.keys,
    bang: !!cOut?.tok?.startsWith("!"),
  },
  jsdom: {
    ...slim(jA),
    mi: jMi,
    via: "mintBotguardToken shipped path",
    bang: !!jTok?.startsWith("!"),
  },
  sharedMid: cA.midHex && jA.midHex ? cA.midHex === jA.midHex : null,
  bodyEqual: cA.bodyHex && jA.bodyHex ? cA.bodyHex === jA.bodyHex : null,
  conclusion:
    cMi?.TL && jMi?.TL
      ? "both TL"
      : cMi?.TL && !jMi?.TL
        ? "path_c residual: chrome TL jsdom uicd"
        : "mixed",
};

writeFileSync(S + "/path_c_native_mint.json", JSON.stringify(out, null, 2));
if (jMi?.TL) {
  writeFileSync(
    S + "/mint-accept.json",
    JSON.stringify(
      {
        engine: "jsdom",
        TL: true,
        uicd: false,
        via: "path_c_native_mint no counter wraps",
        chromeTL: !!cMi?.TL,
        sharedMid: out.sharedMid,
        bodyEqual: out.bodyEqual,
        ts: Date.now(),
      },
      null,
      2
    )
  );
}
console.log(
  JSON.stringify(
    {
      conclusion: out.conclusion,
      chrome: {
        TL: cMi?.TL,
        AAAA: cA.hasAAAA,
        next: cA.r52?.next,
        bytes: cA.bytes,
      },
      jsdom: {
        TL: jMi?.TL,
        uicd: jMi?.uicd,
        AAAA: jA.hasAAAA,
        next: jA.r52?.next,
        bytes: jA.bytes,
        via: "mintBotguardToken",
      },
      sharedMid: out.sharedMid,
      bodyEqual: out.bodyEqual,
    },
    null,
    2
  )
);
