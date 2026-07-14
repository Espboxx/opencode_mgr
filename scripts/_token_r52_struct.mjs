/**
 * Same-program path_c: decode bang token structure around 0x52 for chrome TL
 * vs jsdom uicd. Focus on prev (bytes before R) and body after 6801077e004b.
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

function analyze(tok) {
  const buf = decBang(tok);
  if (!buf) return { err: "no bang" };
  const out = {
    chars: tok.length,
    bytes: buf.length,
    hasAAAA: tok.includes("AAAA"),
    headHex: buf.subarray(0, 48).toString("hex"),
    midHex: buf.subarray(5, 48).toString("hex"),
  };
  // find all 0x52 in first 200 bytes
  const Rs = [];
  for (let i = 0; i < Math.min(200, buf.length - 5); i++) {
    if (buf[i] === 0x52) {
      Rs.push({
        at: i,
        prev4: buf.subarray(i - 4, i).toString("hex"),
        prevBE: i >= 4 ? buf.readUInt32BE(i - 4) : null,
        next4: buf.subarray(i + 1, i + 5).toString("hex"),
        nextBE: buf.readUInt32BE(i + 1),
        after: buf.subarray(i + 5, Math.min(i + 64, buf.length)).toString("hex"),
      });
    }
  }
  out.R = Rs;
  // protobuf-ish walk first 120 bytes
  const fields = [];
  let i = 0;
  let n = 0;
  while (i < Math.min(buf.length, 160) && n < 30) {
    const start = i;
    let tag = 0;
    let s = 0;
    let b;
    do {
      b = buf[i++];
      tag |= (b & 0x7f) << s;
      s += 7;
    } while (b & 0x80 && i < buf.length);
    const field = tag >> 3;
    const wt = tag & 7;
    let head = "";
    let payload = null;
    if (wt === 0) {
      let v = 0;
      let ss = 0;
      do {
        b = buf[i++];
        v |= (b & 0x7f) << ss;
        ss += 7;
      } while (b & 0x80);
      head = "varint " + v;
    } else if (wt === 2) {
      let l = 0;
      let ss = 0;
      do {
        b = buf[i++];
        l |= (b & 0x7f) << ss;
        ss += 7;
      } while (b & 0x80);
      payload = buf.subarray(i, i + Math.min(l, 48)).toString("hex");
      head = "len " + l;
      i += l;
    } else if (wt === 5) {
      head = "i32 " + buf.readUInt32LE(i).toString(16);
      i += 4;
    } else if (wt === 1) {
      head = "i64";
      i += 8;
    } else {
      head = "wt" + wt;
      break;
    }
    fields.push({ at: start, field, wt, head, payload });
    n++;
  }
  out.fields = fields;
  return out;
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

const instrumentSrc = `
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
  return {
    tok,
    tags: (() => {
      const m = {};
      // not instrumented — outer only
      return m;
    })(),
    outer: [outerWidth, outerHeight, innerWidth, innerHeight],
  };
}
`;

const jar = new CookieJar();
const authUrl =
  OPENAUTH.authorizeBase + "trs" + Math.random().toString(36).slice(2);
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
    OPENAUTH.authorizeBase + "trsc" + Math.random().toString(36).slice(2);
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
      instrumentSrc + "\nreturn mint(interp, program, email);"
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
const mintFn = new w.Function(
  "interp",
  "program",
  "email",
  instrumentSrc + "\nreturn mint(interp, program, email);"
);
const jOut = await mintFn(pack.interpreter, pack.program, acc.email);
const jTok = jOut?.tok;

const cA = analyze(cTok);
const jA = analyze(jTok);
const cMi = await mi(jar, cTok, wiz, pageUrl);
const jMi = await mi(jar, jTok, wiz, pageUrl);

// first diverge after shared mid
const cBuf = decBang(cTok);
const jBuf = decBang(jTok);
let divergeAt = null;
if (cBuf && jBuf) {
  const n = Math.min(cBuf.length, jBuf.length);
  for (let i = 0; i < n; i++) {
    if (cBuf[i] !== jBuf[i]) {
      divergeAt = {
        at: i,
        c: cBuf.subarray(Math.max(0, i - 4), i + 16).toString("hex"),
        j: jBuf.subarray(Math.max(0, i - 4), i + 16).toString("hex"),
      };
      break;
    }
  }
}

const out = {
  programHead: pack.program.slice(0, 40),
  prefix: pack.program.slice(0, 4),
  chrome: { mi: cMi, tok: cA },
  jsdom: { mi: jMi, tok: jA },
  sharedMid: cA.midHex === jA.midHex,
  divergeAt,
};
writeFileSync(S + "/token_r52_struct.json", JSON.stringify(out, null, 2));
console.log(
  JSON.stringify(
    {
      prefix: out.prefix,
      chrome: {
        TL: cMi.TL,
        AAAA: cA.hasAAAA,
        bytes: cA.bytes,
        R0: cA.R?.[0],
        fields: cA.fields?.slice(0, 12),
      },
      jsdom: {
        TL: jMi.TL,
        AAAA: jA.hasAAAA,
        bytes: jA.bytes,
        R0: jA.R?.[0],
        fields: jA.fields?.slice(0, 12),
      },
      sharedMid: out.sharedMid,
      divergeAt,
    },
    null,
    2
  )
);
