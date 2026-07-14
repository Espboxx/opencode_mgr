/**
 * path_c with jsdom mid-iframe block (same as shipped mintBotguardToken).
 * Prove whether mid-block alone gets TL or only shrinks r52 next.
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
process.env.OPENCODE_BLOCK_MID_IFRAME = "1";
installProxy(resolveProxy());

function r52(tok) {
  if (!tok?.startsWith("!")) return null;
  let b = tok.slice(1).replace(/-/g, "+").replace(/_/g, "/");
  while (b.length % 4) b += "=";
  const buf = Buffer.from(b, "base64");
  for (let i = 85; i < 130 && i < buf.length - 8; i++) {
    if (buf[i] === 0x52) {
      return {
        prev: buf.readUInt32BE(i - 4),
        next: buf.readUInt32BE(i + 1),
        hasAAAA: tok.includes("AAAA"),
        len: tok.length,
        bodyHex: buf.subarray(i + 5, i + 41).toString("hex"),
      };
    }
  }
  return null;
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
async function mint(interp, program, email, blockMid) {
  let iframeN = 0;
  const t0 = Date.now();
  if (blockMid) {
    const oce = document.createElement.bind(document);
    document.createElement = function(tag, ...rest) {
      const el = oce(tag, ...rest);
      if (String(tag).toLowerCase() === 'iframe') {
        iframeN++;
        if (iframeN === 2 && Date.now() - t0 < 3000) {
          const kill = () => { try { if (el.parentNode) el.parentNode.removeChild(el); } catch {} };
          try {
            const obs = new MutationObserver(kill);
            obs.observe(document.documentElement, { childList: true, subtree: true });
            setTimeout(() => obs.disconnect(), 4000);
          } catch {}
          queueMicrotask(kill);
          setTimeout(kill, 0);
          setTimeout(kill, 10);
        }
      }
      return el;
    };
  } else {
    const oce = document.createElement.bind(document);
    document.createElement = function(tag, ...rest) {
      const el = oce(tag, ...rest);
      if (String(tag).toLowerCase() === 'iframe') iframeN++;
      return el;
    };
  }
  // early f after 40ms
  eval(interp);
  const bg = window.botguard;
  const el = document.querySelector('#identifierId');
  if (el) { el.value = email; el.setAttribute('data-initial-value', email); }
  const empty = [()=>{},()=>{},()=>{},()=>{}];
  const tok = await new Promise((resolve) => {
    const t = setTimeout(() => resolve(null), 16000);
    let snap = null;
    bg.a(program, (s)=>{ snap=s; }, true, undefined, ()=>{}, [[],[]], '', false, empty);
    setTimeout(() => { try { if (typeof bg.f === 'function') bg.f(()=>{}); } catch {} }, 40);
    setTimeout(() => {
      if (typeof snap === 'function') {
        snap((t2)=>{ clearTimeout(t); resolve(String(t2)); }, [null,null,null,null]);
      } else { clearTimeout(t); resolve(null); }
    }, 5500);
  });
  return { tok, iframeN, outer: [outerWidth, outerHeight, innerWidth, innerHeight] };
}
`;

const jar = new CookieJar();
const authUrl =
  OPENAUTH.authorizeBase + "pcm" + Math.random().toString(36).slice(2);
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
let cOut = null;
try {
  const page = await browser.newPage();
  await page.setUserAgent(CHROME_UA);
  await page.setViewport({ width: 1525, height: 904, deviceScaleFactor: 1.5 });
  const aurl =
    OPENAUTH.authorizeBase + "pcmc" + Math.random().toString(36).slice(2);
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
  cOut = await page.evaluate(
    new Function(
      "interp",
      "program",
      "email",
      "blockMid",
      instrumentSrc + "\nreturn mint(interp, program, email, blockMid);"
    ),
    pack.interpreter,
    pack.program,
    acc.email,
    false // chrome: no block
  );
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
const co = cOut?.outer || [1898, 2058, 1525, 904];
Object.defineProperty(w, "outerWidth", {
  configurable: true,
  get: () => co[0],
});
Object.defineProperty(w, "outerHeight", {
  configurable: true,
  get: () => co[1],
});
const mintFn = new w.Function(
  "interp",
  "program",
  "email",
  "blockMid",
  instrumentSrc + "\nreturn mint(interp, program, email, blockMid);"
);
const jOut = await mintFn(pack.interpreter, pack.program, acc.email, true);

const cR = r52(cOut?.tok);
const jR = r52(jOut?.tok);
const cMi = await mi(jar, cOut?.tok, wiz, pageUrl);
const jMi = await mi(jar, jOut?.tok, wiz, pageUrl);

const out = {
  programHead: pack.program.slice(0, 40),
  prefix: pack.program.slice(0, 4),
  chrome: {
    mi: cMi,
    r52: cR,
    iframeN: cOut?.iframeN,
  },
  jsdom: {
    mi: jMi,
    r52: jR,
    iframeN: jOut?.iframeN,
  },
};
writeFileSync(S + "/path_c_midblock.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
if (jMi.TL) {
  writeFileSync(
    S + "/mint-accept.json",
    JSON.stringify(
      {
        engine: "jsdom",
        TL: true,
        uicd: false,
        via: "path_c_midblock",
        r52: jR,
        prefix: out.prefix,
        ts: Date.now(),
      },
      null,
      2
    )
  );
}
process.exit(jMi.TL ? 0 : 3);
