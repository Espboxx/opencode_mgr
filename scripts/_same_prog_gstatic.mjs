/**
 * Same undici program: jsdom (gstatic+xga shipped) vs chrome cold.
 * Prove residual after gstatic shell is available under jsdom.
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

function decodeBang(tok) {
  if (!tok?.startsWith("!")) return null;
  let b = tok.slice(1).replace(/-/g, "+").replace(/_/g, "/");
  while (b.length % 4) b += "=";
  return Buffer.from(b, "base64");
}
function analyze(tok) {
  const buf = decodeBang(tok);
  if (!buf) return { err: "decode", head: String(tok).slice(0, 40) };
  let r52 = null;
  for (let i = 85; i < 130 && i < buf.length - 8; i++) {
    if (buf[i] === 0x52) {
      r52 = {
        at: i,
        prev: buf.readUInt32BE(i - 4),
        next: buf.readUInt32BE(i + 1),
      };
      break;
    }
  }
  return {
    len: tok.length,
    bytes: buf.length,
    hasAAAA: tok.includes("AAAA"),
    r52,
    headHex: buf.subarray(0, 48).toString("hex"),
    midHex: buf.subarray(5, 48).toString("hex"),
    bodyHex: r52
      ? buf.subarray(r52.at + 5, Math.min(r52.at + 45, buf.length)).toString("hex")
      : null,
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
  OPENAUTH.authorizeBase + "spg" + Math.random().toString(36).slice(2);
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

process.env.BOTGUARD_COLLECT_MS = "6000";
process.env.OPENCODE_MINT_CALL_F = "0";
// gstatic on by default
const jMint = await mintBotguardToken({
  ...pack,
  pageUrl,
  email: acc.email,
  html,
  cookie: jar.header(pageUrl),
});
const jTok = jMint.token;
const jA = analyze(jTok);
const jMi = await mi(jar, jTok, wiz, pageUrl);

const browser = await puppeteer.launch({
  headless: "new",
  args: [
    "--disable-blink-features=AutomationControlled",
    "--proxy-server=http://127.0.0.1:7897",
  ],
});
let cTok = null;
let cKeys = null;
let cLoad = null;
try {
  const page = await browser.newPage();
  await page.setUserAgent(CHROME_UA);
  await page.setViewport({ width: 1525, height: 904, deviceScaleFactor: 1.5 });
  const aurl =
    OPENAUTH.authorizeBase + "spgc" + Math.random().toString(36).slice(2);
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
  cLoad = await page.evaluate(() => ({
    keys: window.botguard ? Object.keys(window.botguard) : null,
    baseJs: !!document.getElementById("base-js"),
    baseSrc: document.getElementById("base-js")?.src?.slice?.(0, 80),
    outer: [outerWidth, outerHeight, innerWidth, innerHeight],
    dpr: devicePixelRatio,
  }));

  const cold = await page.evaluate(
    async (interp, program, email) => {
      try {
        delete window.botguard;
      } catch {
        window.botguard = undefined;
      }
      eval(interp);
      const bg = window.botguard;
      if (!bg?.a) return { err: "no a", keys: bg && Object.keys(bg) };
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
        }, 4500);
      });
      return { tok, keys: Object.keys(bg) };
    },
    pack.interpreter,
    pack.program,
    acc.email
  );
  cTok = cold.tok;
  cKeys = cold.keys;
} finally {
  await browser.close().catch(() => {});
}

const cA = analyze(cTok);
const cMi = await mi(jar, cTok, wiz, pageUrl);

const slim = (a) => {
  if (!a) return a;
  const { fullHex, ...rest } = a;
  return rest;
};

const out = {
  programHead: pack.program.slice(0, 48),
  prefix: pack.program.slice(0, 4),
  programLen: pack.program.length,
  jsdom: {
    ...slim(jA),
    mi: jMi,
    loadVia: jMint.loadVia,
    bang: !!jTok?.startsWith("!"),
  },
  chrome: {
    ...slim(cA),
    mi: cMi,
    keys: cKeys,
    load: cLoad,
    bang: !!cTok?.startsWith("!"),
  },
  sharedMid: jA.midHex && cA.midHex ? jA.midHex === cA.midHex : null,
  bodyEqual: jA.bodyHex && cA.bodyHex ? jA.bodyHex === cA.bodyHex : null,
  conclusion:
    cMi?.TL && !jMi?.TL
      ? "after gstatic+xga still host residual (chrome TL jsdom uicd)"
      : cMi?.TL && jMi?.TL
        ? "both TL"
        : "mixed/fail",
};
writeFileSync(S + "/same_prog_gstatic.json", JSON.stringify(out, null, 2));

// honest mint-accept
writeFileSync(
  S + "/mint-accept.json",
  JSON.stringify(
    {
      engine: "jsdom",
      bang: !!jTok?.startsWith("!"),
      tokenLen: jA.len,
      hasAAAA: jA.hasAAAA,
      programPrefix: pack.program.slice(0, 4),
      loadVia: jMint.loadVia,
      r52: jA.r52,
      ...jMi,
      miStatus: jMi?.status,
      via: "same_prog_gstatic",
      chromeTL: !!cMi?.TL,
      sharedMid: out.sharedMid,
      onceTLFile: "mint-accept-once-TL-true.json",
      ts: Date.now(),
    },
    null,
    2
  )
);
console.log(JSON.stringify(out, null, 2));
process.exit(jMi?.TL ? 0 : 3);
