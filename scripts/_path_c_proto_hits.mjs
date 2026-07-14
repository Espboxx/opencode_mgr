/**
 * path_c host hits with prototype-level wraps (chrome Screen getters live on
 * Screen.prototype — own-property wrapGet misses them → false "chrome screen=0").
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
          bodyHex: buf.subarray(i + 5, Math.min(i + 40, buf.length)).toString("hex"),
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

// Instrument that wraps prototypes correctly
const instrumentSrc = `
async function mintProtoHits(interp, program, email) {
  const hits = {};
  const bump = (k) => { hits[k] = (hits[k]||0)+1; };
  const createTags = {};
  const wrapProtoGet = (proto, key, label) => {
    try {
      const d = Object.getOwnPropertyDescriptor(proto, key);
      if (!d || !d.get) return false;
      const g = d.get;
      Object.defineProperty(proto, key, {
        configurable: true,
        enumerable: d.enumerable,
        get: function() { bump(label||key); return g.call(this); }
      });
      return true;
    } catch (e) { return false; }
  };
  // window dims
  wrapProtoGet(Window.prototype, 'devicePixelRatio', 'dpr');
  wrapProtoGet(Window.prototype, 'innerWidth', 'innerWidth');
  wrapProtoGet(Window.prototype, 'innerHeight', 'innerHeight');
  wrapProtoGet(Window.prototype, 'outerWidth', 'outerWidth');
  wrapProtoGet(Window.prototype, 'outerHeight', 'outerHeight');
  // screen on Screen.prototype (chrome)
  if (typeof Screen !== 'undefined' && Screen.prototype) {
    for (const k of ['width','height','availWidth','availHeight','colorDepth','pixelDepth','availLeft','availTop']) {
      wrapProtoGet(Screen.prototype, k, 'screen.'+k);
    }
  }
  // also own if present
  for (const k of ['width','height','availWidth','availHeight']) {
    try {
      const d = Object.getOwnPropertyDescriptor(screen, k);
      if (d && d.get) {
        const g = d.get.bind(screen);
        Object.defineProperty(screen, k, {
          configurable: true, enumerable: true,
          get() { bump('screen.'+k); return g(); }
        });
      }
    } catch {}
  }
  const OD = Date.now.bind(Date);
  Date.now = function now() { bump('Date.now'); return OD(); };
  const MR = Math.random.bind(Math);
  Math.random = function random() { bump('Math.random'); return MR(); };
  try {
    const OP = performance.now.bind(performance);
    performance.now = function now() { bump('performance.now'); return OP(); };
  } catch {}
  try {
    if (window.visualViewport) {
      wrapProtoGet(Object.getPrototypeOf(visualViewport), 'scale', 'vv.scale');
      // own
      try {
        const d = Object.getOwnPropertyDescriptor(visualViewport, 'scale');
        if (d?.get) {
          const g = d.get.bind(visualViewport);
          Object.defineProperty(visualViewport, 'scale', {
            configurable: true, enumerable: true,
            get() { bump('vv.scale'); return g(); }
          });
        }
      } catch {}
    }
  } catch {}
  let stN = 0, rafN = 0;
  const stVals = [];
  try {
    const oST = setTimeout.bind(window);
    window.setTimeout = function(cb, ms, ...r) {
      stN++; if (stVals.length < 20) stVals.push(ms);
      bump('setTimeout');
      return oST(cb, ms, ...r);
    };
  } catch {}
  try {
    const oRAF = requestAnimationFrame.bind(window);
    window.requestAnimationFrame = function(cb) {
      rafN++; bump('rAF');
      return oRAF(cb);
    };
  } catch {}
  const oce = document.createElement.bind(document);
  document.createElement = function(tag, ...rest) {
    const t = String(tag).toLowerCase();
    createTags[t] = (createTags[t]||0)+1;
    bump('createElement');
    return oce(tag, ...rest);
  };

  // clear pre-mint
  for (const k of Object.keys(hits)) delete hits[k];
  for (const k of Object.keys(createTags)) delete createTags[k];
  stN = 0; rafN = 0; stVals.length = 0;

  eval(interp);
  const bg = window.botguard;
  if (!bg?.a) return { err: 'no a', hits };
  const el = document.querySelector('#identifierId');
  if (el) { el.value = email; el.setAttribute('data-initial-value', email); }

  // reset after email set
  for (const k of Object.keys(hits)) delete hits[k];
  for (const k of Object.keys(createTags)) delete createTags[k];
  stN = 0; rafN = 0; stVals.length = 0;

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
    stN, rafN, stVals,
    outer: [outerWidth, outerHeight, innerWidth, innerHeight],
    dpr: devicePixelRatio,
    screen: [screen.width, screen.height, screen.availWidth, screen.availHeight],
  };
}
`;

const jar = new CookieJar();
const authUrl =
  OPENAUTH.authorizeBase + "ph" + Math.random().toString(36).slice(2);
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
    OPENAUTH.authorizeBase + "phc" + Math.random().toString(36).slice(2);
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
      instrumentSrc + "\nreturn mintProtoHits(interp, program, email);"
    ),
    pack.interpreter,
    pack.program,
    acc.email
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

const mintFn = new w.Function(
  "interp",
  "program",
  "email",
  instrumentSrc + "\nreturn mintProtoHits(interp, program, email);"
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
const hitDelta = {};
for (const k of [...allKeys].sort()) {
  const c = cOut?.hits?.[k] || 0;
  const j = jOut?.hits?.[k] || 0;
  if (c !== j) hitDelta[k] = { chrome: c, jsdom: j };
}

const out = {
  programHead: pack.program.slice(0, 40),
  chrome: {
    mi: cMi,
    tok: cA,
    hits: cOut?.hits,
    createTags: cOut?.createTags,
    stVals: cOut?.stVals,
    outer: cOut?.outer,
    screen: cOut?.screen,
  },
  jsdom: {
    mi: jMi,
    tok: jA,
    hits: jOut?.hits,
    createTags: jOut?.createTags,
    stVals: jOut?.stVals,
    outer: jOut?.outer,
    screen: jOut?.screen,
  },
  hitDelta,
  sharedMid: cA?.r52?.midHex && cA.r52.midHex === jA?.r52?.midHex,
  bodyEqual: cA?.r52?.bodyHex && cA.r52.bodyHex === jA?.r52?.bodyHex,
};
writeFileSync(S + "/path_c_proto_hits.json", JSON.stringify(out, null, 2));
console.log(
  JSON.stringify(
    {
      chrome: { TL: cMi.TL, AAAA: cA.hasAAAA, hits: cOut?.hits, tags: cOut?.createTags, st: cOut?.stVals },
      jsdom: { TL: jMi.TL, AAAA: jA.hasAAAA, hits: jOut?.hits, tags: jOut?.createTags, st: jOut?.stVals },
      hitDelta,
      sharedMid: out.sharedMid,
    },
    null,
    2
  )
);
