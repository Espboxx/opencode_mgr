/**
 * Same undici program → jsdom mint vs chrome-devtools cold mint.
 * Binary-diff tokens; MI both via undici jar.
 * Proves residual is host-derived payload content (not AAAA presence alone).
 */
import { readFileSync, writeFileSync } from "node:fs";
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
import { OPENAUTH, RPC, CHROME_UA } from "../src/env.js";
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
  if (!buf) return { err: "decode", tok: String(tok).slice(0, 40) };
  const zeros = [];
  for (let i = 0; i < buf.length - 1; i++) {
    if (buf[i] === 0 && buf[i + 1] === 0) {
      let j = i;
      while (j < buf.length && buf[j] === 0) j++;
      zeros.push({
        at: i,
        run: j - i,
        next: buf.subarray(i, Math.min(i + 16, buf.length)).toString("hex"),
      });
      i = j;
    }
  }
  return {
    len: tok.length,
    bytes: buf.length,
    hasAAAA: tok.includes("AAAA"),
    aaaaAt: tok.indexOf("AAAA"),
    zeros: zeros.slice(0, 8),
    headHex: buf.subarray(0, 64).toString("hex"),
    region85: buf.subarray(85, Math.min(150, buf.length)).toString("hex"),
    fullHex: buf.toString("hex"),
  };
}

function binDiff(aHex, bHex) {
  const a = Buffer.from(aHex, "hex");
  const b = Buffer.from(bHex, "hex");
  let first = -1;
  const diffs = [];
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) {
    if (a[i] !== b[i]) {
      if (first < 0) first = i;
      if (diffs.length < 20)
        diffs.push({
          at: i,
          a: a[i].toString(16).padStart(2, "0"),
          b: b[i].toString(16).padStart(2, "0"),
        });
    }
  }
  return {
    first,
    sharedEqual: first < 0 ? n : first,
    lenA: a.length,
    lenB: b.length,
    diffs,
    aAtFirst: first >= 0 ? a.subarray(first, first + 24).toString("hex") : null,
    bAtFirst: first >= 0 ? b.subarray(first, first + 24).toString("hex") : null,
  };
}

async function miUndici(jar, tok, wiz, pageUrl) {
  const miParams = buildMi613eParams({
    email: acc.email,
    bgToken: tok,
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
    status: miRes.status,
    ...assertMiAcceptsToken(await miRes.text()),
  };
}

// 1) undici session + pack
const jar = new CookieJar();
const authUrl = OPENAUTH.authorizeBase + "sp" + Math.random().toString(36).slice(2);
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

// 2) jsdom mint with this pack
process.env.BOTGUARD_COLLECT_MS = "4000";
const jMint = await mintBotguardToken({
  ...pack,
  pageUrl,
  email: acc.email,
  html,
  cookie: jar.header(pageUrl),
});
const jTok = jMint.token;
const jA = analyze(jTok);
const jMi = jTok?.startsWith("!")
  ? await miUndici(jar, jTok, wiz, pageUrl)
  : { err: "no bang" };

// 3) chrome cold mint via puppeteer research (same program + interpreter)
import puppeteer from "puppeteer";
const browser = await puppeteer.launch({
  headless: "new",
  args: [
    "--disable-blink-features=AutomationControlled",
    "--proxy-server=http://127.0.0.1:7897",
  ],
});
let cTok = null;
let cKeys = null;
let cA = null;
let cMi = null;
try {
  const page = await browser.newPage();
  await page.setUserAgent(CHROME_UA);
  const aurl = OPENAUTH.authorizeBase + "spc" + Math.random().toString(36).slice(2);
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
    if (await page.evaluate(() => !!(window.botguard && window.botguard.a))) break;
    await new Promise((r) => setTimeout(r, 300));
  }

  const cold = await page.evaluate(
    async (interp, program, email) => {
      try {
        delete window.botguard;
      } catch {
        window.botguard = undefined;
      }
      eval(interp);
      const bg = window.botguard;
      const keys = bg ? Object.keys(bg) : [];
      if (!bg?.a) return { err: "no a", keys };
      const el = document.querySelector("#identifierId");
      if (el) {
        el.value = email;
        el.setAttribute("data-initial-value", email);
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
        }, 4000);
      });
      return { tok, keys, aSrc: String(bg.a).slice(0, 100) };
    },
    pack.interpreter,
    pack.program,
    acc.email
  );
  cTok = cold.tok;
  cKeys = cold.keys;
  cA = analyze(cTok);
  if (cTok?.startsWith("!")) {
    cMi = await miUndici(jar, cTok, wiz, pageUrl);
  } else {
    cMi = { err: "no bang", cold };
  }
} finally {
  await browser.close().catch(() => {});
}

const diff =
  jA.fullHex && cA?.fullHex ? binDiff(jA.fullHex, cA.fullHex) : null;

// strip fullHex from output (huge) keep heads
const slim = (a) => {
  if (!a) return a;
  const { fullHex, ...rest } = a;
  return rest;
};

const out = {
  programHead: pack.program.slice(0, 48),
  prefix: pack.program.slice(0, 3),
  programLen: pack.program.length,
  jsdom: { ...slim(jA), mi: jMi, bang: !!jTok?.startsWith("!") },
  chromeCold: {
    ...slim(cA),
    mi: cMi,
    keys: cKeys,
    bang: !!cTok?.startsWith("!"),
  },
  binDiff: diff,
  conclusion:
    cMi?.TL && !jMi?.TL
      ? "same program: chrome TL jsdom uicd — host residual in token bytes"
      : cMi?.TL && jMi?.TL
        ? "both TL unexpected"
        : !cMi?.TL && !jMi?.TL
          ? "both uicd — check mint quality"
          : "mixed",
};
writeFileSync(S + "/same_prog_token_bin.json", JSON.stringify(out, null, 2));
// also refresh mint-accept if somehow TL
if (jMi?.TL) {
  writeFileSync(
    S + "/mint-accept.json",
    JSON.stringify(
      {
        engine: "jsdom",
        bang: true,
        tokenLen: jA.len,
        hasAAAA: jA.hasAAAA,
        ...jMi,
        via: "same_prog_token_bin",
        ts: Date.now(),
      },
      null,
      2
    )
  );
}
console.log(JSON.stringify(out, null, 2));
process.exit(jMi?.TL ? 0 : 3);
