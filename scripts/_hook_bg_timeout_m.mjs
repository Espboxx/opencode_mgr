/**
 * Capture setTimeout args + stack + nearby BG source when ms is 0 or 30000
 * during chrome vs jsdom mint. Goal: learn branch that chooses 0 vs 30000.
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
  "C:/Users/93715/AppData/Local/Temp/grok-goal-449fced5b757/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());

function analyze(tok) {
  if (!tok?.startsWith("!")) return { err: "no bang" };
  let b = tok.slice(1).replace(/-/g, "+").replace(/_/g, "/");
  while (b.length % 4) b += "=";
  const buf = Buffer.from(b, "base64");
  for (let i = 85; i < 130 && i < buf.length - 8; i++) {
    if (buf[i] === 0x52) {
      return {
        len: tok.length,
        hasAAAA: tok.includes("AAAA"),
        r52: {
          at: i,
          prev: buf.readUInt32BE(i - 4),
          next: buf[i + 1],
          bodyHex: buf.subarray(i + 5, Math.min(i + 36, buf.length)).toString("hex"),
          midHex: buf.subarray(5, 48).toString("hex"),
        },
      };
    }
  }
  return { len: tok.length, hasAAAA: tok.includes("AAAA") };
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

// Instrument: log interesting timeouts + capture iframe load timing
const instrumentSrc = `
async function mintTimeoutHook(interp, program, email) {
  const log = [];
  const hostNow = Date.now.bind(Date);
  const t0 = hostNow();
  const push = (k, v) => { if (log.length < 120) log.push({ t: hostNow()-t0, k, v }); };

  const oST = setTimeout.bind(window);
  window.setTimeout = function(cb, ms, ...rest) {
    const m = Number(ms);
    const interesting = m === 0 || m === 30000 || m === 10000 || m === 5500 || m === 16000 || m === 32;
    if (interesting) {
      let stack = '';
      try { stack = (new Error('st')).stack || ''; } catch {}
      const lines = String(stack).split('\\n').slice(1, 8).map(s => s.trim().slice(0, 140));
      // try to grab CB source snippet
      let cbSrc = '';
      try { cbSrc = Function.prototype.toString.call(cb).slice(0, 200); } catch {}
      push('setTimeout', { ms: m, lines, cbSrc });
    }
    return oST(cb, ms, ...rest);
  };

  // iframe load timing
  const oce = document.createElement.bind(document);
  let iframeN = 0;
  document.createElement = function(tag, ...rest) {
    const el = oce(tag, ...rest);
    const t = String(tag).toLowerCase();
    if (t === 'iframe') {
      const n = iframeN++;
      push('iframe.create', { n });
      try {
        el.addEventListener('load', () => {
          push('iframe.load', { n, src: String(el.src||'').slice(0,80), t: hostNow()-t0 });
        });
      } catch {}
      try {
        const desc = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'src');
        // already may be hooked; just log sets via attribute
      } catch {}
    }
    return el;
  };

  // also hook src setter if possible after create
  try {
    const proto = HTMLIFrameElement.prototype;
    const desc = Object.getOwnPropertyDescriptor(proto, 'src');
    if (desc && desc.set && !desc.set.__hooked) {
      const os = desc.set, og = desc.get;
      const set = function(v) {
        push('iframe.src', { v: String(v).slice(0,80), t: hostNow()-t0 });
        return os.call(this, v);
      };
      set.__hooked = true;
      Object.defineProperty(proto, 'src', { configurable: true, enumerable: true, get: og, set });
    }
  } catch {}

  eval(interp);
  const bg = window.botguard;
  if (!bg?.a) return { err: 'no a', log };
  const el = document.querySelector('#identifierId');
  if (el) { el.value = email; el.setAttribute('data-initial-value', email); }
  log.length = 0;
  iframeN = 0;

  const emptyFns = [()=>{},()=>{},()=>{},()=>{}];
  const tok = await new Promise((resolve) => {
    const t = setTimeout(() => resolve(null), 16000);
    let snap = null;
    bg.a(program, (s)=>{ snap=s; }, true, undefined, ()=>{}, [[],[]], '', false, emptyFns);
    setTimeout(() => {
      if (typeof snap === 'function') {
        snap((t2)=>{ clearTimeout(t); resolve(String(t2)); }, [null,null,null,null]);
      } else { clearTimeout(t); resolve(null); }
    }, 5500);
  });

  return {
    tok,
    log,
    timeouts: log.filter(e => e.k === 'setTimeout').map(e => e.v),
    iframeEvents: log.filter(e => String(e.k).startsWith('iframe')),
  };
}
`;

const jar = new CookieJar();
const authUrl =
  OPENAUTH.authorizeBase + "tm" + Math.random().toString(36).slice(2);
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

// chrome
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
    OPENAUTH.authorizeBase + "tmc" + Math.random().toString(36).slice(2);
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
    new Function(
      "interp",
      "program",
      "email",
      instrumentSrc + "\nreturn mintTimeoutHook(interp, program, email);"
    ),
    pack.interpreter,
    pack.program,
    acc.email
  );
} finally {
  await browser.close().catch(() => {});
}

// jsdom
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
const co = [1898, 2058, 1525, 904];
Object.defineProperty(w, "outerWidth", { configurable: true, get: () => co[0] });
Object.defineProperty(w, "outerHeight", { configurable: true, get: () => co[1] });
Object.defineProperty(w, "innerWidth", { configurable: true, get: () => co[2] });
Object.defineProperty(w, "innerHeight", { configurable: true, get: () => co[3] });

const mintFn = new w.Function(
  "interp",
  "program",
  "email",
  instrumentSrc + "\nreturn mintTimeoutHook(interp, program, email);"
);
const jOut = await mintFn(pack.interpreter, pack.program, acc.email);

const cA = analyze(cOut?.tok);
const jA = analyze(jOut?.tok);
const cMi = await mi(jar, cOut?.tok, wiz, pageUrl);
const jMi = await mi(jar, jOut?.tok, wiz, pageUrl);

// Also dump BG interpreter snippet around setTimeout call site for offline read
const interp = pack.interpreter;
const stIdx = [];
let idx = 0;
while ((idx = interp.indexOf("setTimeout", idx)) >= 0 && stIdx.length < 15) {
  stIdx.push({
    at: idx,
    snip: interp.slice(Math.max(0, idx - 80), idx + 120),
  });
  idx += 10;
}

const out = {
  chrome: {
    mi: cMi,
    tok: cA,
    timeouts: cOut?.timeouts,
    iframeEvents: cOut?.iframeEvents,
    log: cOut?.log?.slice(0, 40),
  },
  jsdom: {
    mi: jMi,
    tok: jA,
    timeouts: jOut?.timeouts,
    iframeEvents: jOut?.iframeEvents,
    log: jOut?.log?.slice(0, 40),
  },
  interpSetTimeoutSnips: stIdx,
  sharedMid: cA?.r52?.midHex && cA.r52.midHex === jA?.r52?.midHex,
};
writeFileSync(S + "/hook_bg_timeout_m.json", JSON.stringify(out, null, 2));
console.log(
  JSON.stringify(
    {
      chrome: {
        TL: cMi.TL,
        AAAA: cA.hasAAAA,
        timeouts: cOut?.timeouts?.map((t) => t.ms),
        iframeEvents: cOut?.iframeEvents,
        timeoutDetail: cOut?.timeouts,
      },
      jsdom: {
        TL: jMi.TL,
        AAAA: jA.hasAAAA,
        timeouts: jOut?.timeouts?.map((t) => t.ms),
        iframeEvents: jOut?.iframeEvents,
        timeoutDetail: jOut?.timeouts,
      },
      snipN: stIdx.length,
      snips: stIdx.slice(0, 5),
    },
    null,
    2
  )
);
