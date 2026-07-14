/**
 * Same-program path_c: instrument host hits on chrome (puppeteer) AND jsdom.
 * No blind env patch — pure evidence of residual host calls.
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
  "C:/Users/93715/AppData/Local/Temp/grok-goal-9fa9d0f211cd/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());

function analyze(tok) {
  if (!tok?.startsWith("!")) return { err: "no bang" };
  let b = tok.slice(1).replace(/-/g, "+").replace(/_/g, "/");
  while (b.length % 4) b += "=";
  const buf = Buffer.from(b, "base64");
  let r52 = null;
  for (let i = 85; i < 130 && i < buf.length - 8; i++) {
    if (buf[i] === 0x52) {
      r52 = {
        at: i,
        next: buf[i + 1],
        prev: buf.readUInt32BE(i - 4),
        bodyHex: buf.subarray(i + 5, Math.min(i + 40, buf.length)).toString("hex"),
        midHex: buf.subarray(5, 48).toString("hex"),
        hasAAAA: tok.includes("AAAA"),
      };
      break;
    }
  }
  return { len: tok.length, bytes: buf.length, hasAAAA: tok.includes("AAAA"), r52 };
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
  OPENAUTH.authorizeBase + "thh" + Math.random().toString(36).slice(2);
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

const instrumentSrc = `
async function mintInstrumented(interp, program, email) {
  const hits = Object.create(null);
  const touch = (n) => { hits[n] = (hits[n]||0)+1; };
  const wrapFn = (obj, key, label) => {
    try {
      const o = obj[key];
      if (typeof o !== 'function') return false;
      obj[key] = function(...a) { touch(label||key); return o.apply(this, a); };
      return true;
    } catch { return false; }
  };
  const wrapGet = (obj, key, label) => {
    try {
      const d = Object.getOwnPropertyDescriptor(obj, key);
      if (!d || !d.get) return false;
      const g = d.get.bind(obj);
      Object.defineProperty(obj, key, {
        configurable: true, enumerable: d.enumerable,
        get() { touch(label||key); return g(); }
      });
      return true;
    } catch { return false; }
  };
  wrapFn(Date, 'now', 'Date.now');
  wrapFn(performance, 'now', 'performance.now');
  wrapFn(performance, 'getEntriesByType', 'getEntriesByType');
  wrapFn(crypto, 'getRandomValues', 'grv');
  wrapFn(Math, 'random', 'Math.random');
  wrapFn(document, 'createElement', 'createElement');
  wrapFn(document, 'getElementById', 'getElementById');
  wrapFn(window, 'atob', 'atob');
  wrapFn(window, 'btoa', 'btoa');
  wrapGet(window, 'outerWidth', 'outerWidth');
  wrapGet(window, 'outerHeight', 'outerHeight');
  wrapGet(window, 'innerWidth', 'innerWidth');
  wrapGet(window, 'innerHeight', 'innerHeight');
  wrapGet(window, 'devicePixelRatio', 'devicePixelRatio');
  wrapGet(navigator, 'userAgent', 'nav.userAgent');
  wrapGet(navigator, 'webdriver', 'nav.webdriver');
  wrapGet(navigator, 'hardwareConcurrency', 'nav.hw');
  wrapGet(navigator, 'deviceMemory', 'nav.dm');
  wrapGet(navigator, 'connection', 'nav.connection');
  wrapGet(navigator, 'plugins', 'nav.plugins');
  wrapGet(screen, 'width', 'screen.width');
  wrapGet(screen, 'height', 'screen.height');
  wrapGet(screen, 'availHeight', 'screen.availHeight');
  try { wrapFn(chrome, 'csi', 'chrome.csi'); } catch {}
  try { wrapFn(chrome, 'loadTimes', 'chrome.loadTimes'); } catch {}
  try {
    if (navigator.userAgentData) wrapFn(navigator.userAgentData, 'getHighEntropyValues', 'uad.getHighEntropyValues');
  } catch {}
  try {
    if (crypto.subtle) {
      for (const k of ['digest','encrypt','sign','importKey','exportKey','generateKey']) {
        wrapFn(crypto.subtle, k, 'subtle.'+k);
      }
    }
  } catch {}
  const createTags = {};
  const origCE = document.createElement.bind(document);
  document.createElement = function(tag, ...rest) {
    touch('createElement');
    createTags[tag] = (createTags[tag]||0)+1;
    const el = origCE(tag, ...rest);
    if (String(tag).toLowerCase()==='canvas') {
      const og = el.getContext?.bind(el);
      if (og) el.getContext = function(type, ...a) {
        touch('getContext:'+type);
        const ctx = og(type, ...a);
        if (ctx && /webgl/i.test(String(type))) {
          const ogp = ctx.getParameter?.bind(ctx);
          if (ogp) ctx.getParameter = function(p) {
            touch('gl.getParameter');
            return ogp(p);
          };
          const oex = ctx.getExtension?.bind(ctx);
          if (oex) ctx.getExtension = function(n) {
            touch('gl.getExtension:'+n);
            return oex(n);
          };
        }
        return ctx;
      };
    }
    return el;
  };
  const OrigImage = window.Image;
  window.Image = function(...a) {
    touch('new Image');
    return new OrigImage(...a);
  };
  window.Image.prototype = OrigImage.prototype;

  for (const k of Object.keys(hits)) delete hits[k];
  for (const k of Object.keys(createTags)) delete createTags[k];

  try { delete window.botguard; } catch { window.botguard = undefined; }
  eval(interp);
  const bg = window.botguard;
  if (!bg?.a) return { err: 'no a', hits };
  const el = document.querySelector('#identifierId');
  if (el) { el.value = email; el.setAttribute('data-initial-value', email); }
  for (const k of Object.keys(hits)) delete hits[k];
  for (const k of Object.keys(createTags)) delete createTags[k];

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
    hits,
    createTags,
    outer: [outerWidth, outerHeight, innerWidth, innerHeight],
    screen: [screen.width, screen.height, screen.availWidth, screen.availHeight],
    keys: Object.keys(bg),
  };
}
`;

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
    OPENAUTH.authorizeBase + "thhc" + Math.random().toString(36).slice(2);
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
      instrumentSrc +
        "\nreturn mintInstrumented(interp, program, email);"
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
    if (/\bid\s*=\s*["']base-js["']/i.test(attrs)) return full;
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
    } catch {}
}
const co = cOut?.outer || [1898, 2058, 1525, 904];
Object.defineProperty(w, "outerWidth", { configurable: true, get: () => co[0] });
Object.defineProperty(w, "outerHeight", { configurable: true, get: () => co[1] });
Object.defineProperty(w, "innerWidth", {
  configurable: true,
  get: () => co[2] ?? 1525,
});
Object.defineProperty(w, "innerHeight", {
  configurable: true,
  get: () => co[3] ?? 904,
});

// run instrument in jsdom via Function constructed in window realm
const mintFn = new w.Function(
  "interp",
  "program",
  "email",
  instrumentSrc + "\nreturn mintInstrumented(interp, program, email);"
);
const jOut = await mintFn(pack.interpreter, pack.program, acc.email);

const cA = analyze(cOut?.tok);
const jA = analyze(jOut?.tok);
const cMi = await mi(jar, cOut?.tok, wiz, pageUrl);
const jMi = await mi(jar, jOut?.tok, wiz, pageUrl);

const allKeys = new Set([
  ...Object.keys(cOut?.hits || {}),
  ...Object.keys(jOut?.hits || {}),
]);
const delta = {};
for (const k of [...allKeys].sort()) {
  const c = cOut?.hits?.[k] || 0;
  const j = jOut?.hits?.[k] || 0;
  if (c !== j) delta[k] = { chrome: c, jsdom: j };
}

const out = {
  programHead: pack.program.slice(0, 40),
  chrome: {
    mi: cMi,
    tok: cA,
    hits: cOut?.hits,
    createTags: cOut?.createTags,
    outer: cOut?.outer,
  },
  jsdom: {
    mi: jMi,
    tok: jA,
    hits: jOut?.hits,
    createTags: jOut?.createTags,
    outer: jOut?.outer,
  },
  hitDelta: delta,
  createTagDelta: {
    chrome: cOut?.createTags,
    jsdom: jOut?.createTags,
  },
  sharedMid:
    cA.r52?.midHex && jA.r52?.midHex
      ? cA.r52.midHex === jA.r52.midHex
      : null,
};
writeFileSync(S + "/path_c_host_hits.json", JSON.stringify(out, null, 2));
console.log(
  JSON.stringify(
    {
      chrome: { TL: cMi?.TL, AAAA: cA.hasAAAA, next: cA.r52?.next, hits: cOut?.hits, tags: cOut?.createTags },
      jsdom: { TL: jMi?.TL, uicd: jMi?.uicd, AAAA: jA.hasAAAA, next: jA.r52?.next, hits: jOut?.hits, tags: jOut?.createTags },
      hitDelta: delta,
      sharedMid: out.sharedMid,
    },
    null,
    2
  )
);
