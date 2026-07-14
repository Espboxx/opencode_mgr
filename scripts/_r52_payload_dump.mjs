/**
 * Same-program chrome TL vs jsdom: dump full 0x52 field payloads + scan for
 * strings / patterns that explain next≈36 vs next≈400 bloat.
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
import { extractBotguardPack, extractWizContext } from "../src/botguardMint.js";
import {
  createFingerprintEnv,
  CHROME_UA,
  OPENAUTH,
  RPC,
} from "../src/env.js";
import {
  assertMiAcceptsToken,
  buildMi613eParams,
} from "../src/protocolLoginZero.js";
import { parseAccounts } from "../src/accountParser.js";

const S =
  process.env.OPENCODE_SCRATCH ||
  "C:/Users/93715/AppData/Local/Temp/grok-goal-449fced5b757/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
process.env.OPENCODE_BSC_BLANK_FAIL = "0";
process.env.OPENCODE_MINT_CALL_F = "0";
installProxy(resolveProxy());

function decBang(tok) {
  if (!tok?.startsWith("!")) return null;
  let b = tok.slice(1).replace(/-/g, "+").replace(/_/g, "/");
  while (b.length % 4) b += "=";
  return Buffer.from(b, "base64");
}

function r52full(tok) {
  const buf = decBang(tok);
  if (!buf) return null;
  for (let i = 85; i < 130 && i < buf.length - 8; i++) {
    if (buf[i] !== 0x52) continue;
    const prev = buf.readUInt32BE(i - 4);
    const next = buf.readUInt32BE(i + 1);
    const payloadStart = i + 5; // after 52 + 4-byte BE len
    const payload = buf.subarray(
      payloadStart,
      Math.min(payloadStart + next, buf.length)
    );
    // field before R: prev bytes ending at i
    const before = buf.subarray(Math.max(0, i - prev), i);
    // strings in payload
    const strings = [];
    let cur = "";
    for (let k = 0; k < payload.length; k++) {
      const c = payload[k];
      if (c >= 32 && c < 127) cur += String.fromCharCode(c);
      else {
        if (cur.length >= 4) strings.push(cur);
        cur = "";
      }
    }
    if (cur.length >= 4) strings.push(cur);
    return {
      at: i,
      prev,
      next,
      hasAAAA: tok.includes("AAAA"),
      len: tok.length,
      bytes: buf.length,
      beforeHex: before.toString("hex"),
      payloadHex: payload.toString("hex"),
      payloadLen: payload.length,
      marker: payload.subarray(0, 6).toString("hex"),
      bodyAfterMarker: payload.subarray(6).toString("hex"),
      strings: strings.slice(0, 40),
      headHex: buf.subarray(0, 48).toString("hex"),
      midHex: buf.subarray(5, 48).toString("hex"),
      // region 48..95 (between mid and R)
      preRHex: buf.subarray(48, i).toString("hex"),
    };
  }
  return { err: "no R", len: tok?.length };
}

async function mi(jar, tok, wiz, pageUrl) {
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

const mintSrc = `
async function mint(interp, program, email) {
  eval(interp);
  const bg = window.botguard;
  if (!bg?.a) return { err: 'no a' };
  const el = document.querySelector('#identifierId');
  if (el) {
    el.value = email;
    el.setAttribute('data-initial-value', email);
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
      '',
      false,
      emptyFns
    );
    setTimeout(() => {
      if (typeof snap === 'function') {
        snap(
          (t2) => {
            clearTimeout(t);
            resolve(String(t2));
          },
          [null, null, null, null]
        );
      } else {
        clearTimeout(t);
        resolve(null);
      }
    }, 5500);
  });
  return { tok, outer: [outerWidth, outerHeight, innerWidth, innerHeight] };
}
`;

const jar = new CookieJar();
const authUrl =
  OPENAUTH.authorizeBase + "rpd" + Math.random().toString(36).slice(2);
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
let cTok = null;
try {
  const page = await browser.newPage();
  await page.setUserAgent(CHROME_UA);
  await page.setViewport({ width: 1525, height: 904, deviceScaleFactor: 1.5 });
  const aurl =
    OPENAUTH.authorizeBase + "rpdc" + Math.random().toString(36).slice(2);
  await page.goto(aurl, { waitUntil: "networkidle2", timeout: 90000 });
  await page.waitForSelector('a[href*="/google/authorize"]', {
    timeout: 15000,
  });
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
    await new Promise((rr) => setTimeout(rr, 300));
  }
  const cOut = await page.evaluate(
    new Function(
      "interp",
      "program",
      "email",
      mintSrc + "\nreturn mint(interp, program, email);"
    ),
    pack.interpreter,
    pack.program,
    acc.email
  );
  cTok = cOut?.tok;
} finally {
  await browser.close().catch(() => {});
}

const shell = html.replace(
  /<script\b([^>]*)\bsrc\s*=\s*(["'])([^"']*)\2([^>]*)>\s*<\/script>/gi,
  (full, pre, q, src, post) => {
    const attrs = String(pre) + String(post);
    if (/\bid\s*=\s*["']base-js["']/i.test(attrs)) {
      return (
        "<script" +
        pre +
        ' id="base-js" data-src=' +
        q +
        src +
        q +
        post +
        "></script>"
      );
    }
    return "";
  }
);
const { window: w } = await createFingerprintEnv({
  url: pageUrl,
  html: shell,
  userAgent: CHROME_UA,
});
for (const part of (jar.header(pageUrl) || "").split(";")) {
  const t = part.trim();
  if (t)
    try {
      w.document.cookie = t + "; path=/";
    } catch {
      /* ignore */
    }
}
Object.defineProperty(w, "outerWidth", {
  configurable: true,
  get: () => 1898,
});
Object.defineProperty(w, "outerHeight", {
  configurable: true,
  get: () => 2058,
});

// Hook large binary writes during jsdom mint
const writes = [];
try {
  const OUA = w.Uint8Array;
  w.Uint8Array = function Uint8Array(...args) {
    const a = args[0];
    if (typeof a === "number" && a > 64 && writes.length < 40) {
      writes.push({ k: "U8.new", n: a });
    }
    return new OUA(...args);
  };
  w.Uint8Array.prototype = OUA.prototype;
  Object.setPrototypeOf(w.Uint8Array, OUA);
} catch {
  /* ignore */
}
try {
  const ob = w.btoa?.bind(w);
  if (ob) {
    w.btoa = function btoa(s) {
      const str = String(s);
      if (str.length > 20 && writes.length < 50)
        writes.push({
          k: "btoa",
          len: str.length,
          head: str.slice(0, 50),
        });
      return ob(str);
    };
  }
} catch {
  /* ignore */
}

const mintFn = new w.Function(
  "interp",
  "program",
  "email",
  mintSrc + "\nreturn mint(interp, program, email);"
);
const jOut = await mintFn(pack.interpreter, pack.program, acc.email);
const jTok = jOut?.tok;

const cA = r52full(cTok);
const jA = r52full(jTok);
const cMi = await mi(jar, cTok, wiz, pageUrl);
const jMi = await mi(jar, jTok, wiz, pageUrl);

// byte-diff payloads after shared marker
let bodyDiff = null;
if (cA?.bodyAfterMarker && jA?.bodyAfterMarker) {
  const cb = Buffer.from(cA.bodyAfterMarker, "hex");
  const jb = Buffer.from(jA.bodyAfterMarker, "hex");
  const n = Math.min(cb.length, jb.length);
  let at = 0;
  while (at < n && cb[at] === jb[at]) at++;
  bodyDiff = {
    at,
    cLen: cb.length,
    jLen: jb.length,
    cAround: cb.subarray(Math.max(0, at - 4), at + 16).toString("hex"),
    jAround: jb.subarray(Math.max(0, at - 4), at + 16).toString("hex"),
  };
}

const out = {
  programHead: pack.program.slice(0, 40),
  chrome: { mi: cMi, r52: cA },
  jsdom: { mi: jMi, r52: jA, writes },
  sharedMid: cA?.midHex === jA?.midHex,
  bodyDiff,
};
writeFileSync(S + "/r52_payload_dump.json", JSON.stringify(out, null, 2));
// also write raw payload hex files
if (cA?.payloadHex)
  writeFileSync(S + "/r52_chrome_payload.hex", cA.payloadHex);
if (jA?.payloadHex) writeFileSync(S + "/r52_jsdom_payload.hex", jA.payloadHex);

console.log(
  JSON.stringify(
    {
      chrome: {
        TL: cMi.TL,
        AAAA: cA?.hasAAAA,
        prev: cA?.prev,
        next: cA?.next,
        payloadLen: cA?.payloadLen,
        marker: cA?.marker,
        strings: cA?.strings,
        preRLen: cA?.preRHex?.length / 2,
      },
      jsdom: {
        TL: jMi.TL,
        AAAA: jA?.hasAAAA,
        prev: jA?.prev,
        next: jA?.next,
        payloadLen: jA?.payloadLen,
        marker: jA?.marker,
        strings: jA?.strings,
        preRLen: jA?.preRHex?.length / 2,
        writes: writes.slice(0, 20),
      },
      sharedMid: out.sharedMid,
      bodyDiff,
      cBodyHead: cA?.bodyAfterMarker?.slice(0, 80),
      jBodyHead: jA?.bodyAfterMarker?.slice(0, 80),
      cBefore: cA?.beforeHex?.slice(0, 80),
      jBefore: jA?.beforeHex?.slice(0, 80),
      cPreR: cA?.preRHex,
      jPreR: jA?.preRHex,
    },
    null,
    2
  )
);
