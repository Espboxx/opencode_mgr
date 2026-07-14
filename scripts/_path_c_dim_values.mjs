/**
 * Path-C: log VALUE+ORDER of dimension/Date/Math reads during mint.
 * chrome puppeteer cold TL vs jsdom same program+jar.
 * Fixed: no Date.now recursion in push().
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
  let r52 = null;
  for (let i = 85; i < 130 && i < buf.length - 8; i++) {
    if (buf[i] === 0x52) {
      r52 = {
        at: i,
        next: buf[i + 1],
        prev: buf.readUInt32BE(i - 4),
        bodyHex: buf
          .subarray(i + 5, Math.min(i + 48, buf.length))
          .toString("hex"),
        midHex: buf.subarray(5, 48).toString("hex"),
        headHex: buf.subarray(0, 12).toString("hex"),
      };
      break;
    }
  }
  return {
    len: tok.length,
    bytes: buf.length,
    hasAAAA: tok.includes("AAAA"),
    r52,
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

const instrumentSrc = `
async function mintDimLog(interp, program, email) {
  const log = [];
  const hostNow = Date.now.bind(Date);
  const t0 = hostNow();
  const push = (k, v) => {
    if (log.length < 200) log.push({ t: hostNow() - t0, k, v });
  };
  const wrapGet = (obj, key, label) => {
    try {
      const d = Object.getOwnPropertyDescriptor(obj, key);
      if (!d) return false;
      if (d.get) {
        const g = d.get.bind(obj);
        Object.defineProperty(obj, key, {
          configurable: true,
          enumerable: d.enumerable,
          get() {
            const v = g();
            push(label || key, v);
            return v;
          }
        });
        return true;
      }
    } catch (e) { push('wrap_err_'+(label||key), String(e).slice(0,60)); }
    return false;
  };

  wrapGet(window, 'devicePixelRatio', 'dpr');
  wrapGet(window, 'outerWidth', 'outerWidth');
  wrapGet(window, 'outerHeight', 'outerHeight');
  wrapGet(window, 'innerWidth', 'innerWidth');
  wrapGet(window, 'innerHeight', 'innerHeight');
  wrapGet(screen, 'width', 'screen.width');
  wrapGet(screen, 'height', 'screen.height');
  wrapGet(screen, 'availWidth', 'screen.availWidth');
  wrapGet(screen, 'availHeight', 'screen.availHeight');
  wrapGet(screen, 'colorDepth', 'screen.colorDepth');

  const OD = Date.now.bind(Date);
  Date.now = function now() {
    const v = OD();
    push('Date.now', v);
    return v;
  };
  const MR = Math.random.bind(Math);
  Math.random = function random() {
    const v = MR();
    push('Math.random', Math.round(v * 1e6) / 1e6);
    return v;
  };
  try {
    const OP = performance.now.bind(performance);
    performance.now = function now() {
      const v = OP();
      push('performance.now', Math.round(v * 10) / 10);
      return v;
    };
  } catch {}
  try {
    const OGE = performance.getEntriesByType.bind(performance);
    performance.getEntriesByType = function getEntriesByType(t) {
      const v = OGE(t);
      push('getEntriesByType', String(t) + ':' + v.length);
      return v;
    };
  } catch {}
  try {
    if (window.visualViewport) {
      wrapGet(visualViewport, 'width', 'vv.width');
      wrapGet(visualViewport, 'height', 'vv.height');
      wrapGet(visualViewport, 'scale', 'vv.scale');
    }
  } catch {}
  try {
    wrapGet(document.documentElement, 'clientWidth', 'docEl.clientWidth');
    wrapGet(document.documentElement, 'clientHeight', 'docEl.clientHeight');
  } catch {}

  // rAF / setTimeout counts
  let rafN = 0, stN = 0;
  try {
    const oRAF = requestAnimationFrame.bind(window);
    window.requestAnimationFrame = function(cb) {
      rafN++;
      push('rAF', rafN);
      return oRAF(cb);
    };
  } catch {}
  try {
    const oST = setTimeout.bind(window);
    window.setTimeout = function(cb, ms, ...rest) {
      stN++;
      if (stN <= 30) push('setTimeout', ms);
      return oST(cb, ms, ...rest);
    };
  } catch {}

  const createTags = {};
  const origCE = document.createElement.bind(document);
  document.createElement = function(tag, ...rest) {
    createTags[tag] = (createTags[tag]||0)+1;
    push('createElement', String(tag).toLowerCase());
    return origCE(tag, ...rest);
  };

  log.length = 0;
  try { delete window.botguard; } catch { window.botguard = undefined; }
  eval(interp);
  const bg = window.botguard;
  if (!bg?.a) return { err: 'no a', log };
  const el = document.querySelector('#identifierId');
  if (el) { el.value = email; el.setAttribute('data-initial-value', email); }
  log.length = 0;
  for (const k of Object.keys(createTags)) delete createTags[k];
  rafN = 0; stN = 0;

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

  const seq = {};
  for (const e of log) {
    if (!seq[e.k]) seq[e.k] = [];
    if (seq[e.k].length < 30) seq[e.k].push(e.v);
  }
  return {
    tok,
    outer: [outerWidth, outerHeight, innerWidth, innerHeight],
    dpr: devicePixelRatio,
    screen: [screen.width, screen.height, screen.availWidth, screen.availHeight],
    seq,
    createTags,
    log: log.slice(0, 100),
    logN: log.length,
    rafN, stN,
  };
}
`;

const jar = new CookieJar();
const authUrl =
  OPENAUTH.authorizeBase + "tdv" + Math.random().toString(36).slice(2);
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
    OPENAUTH.authorizeBase + "tdvc" + Math.random().toString(36).slice(2);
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
      instrumentSrc + "\nreturn mintDimLog(interp, program, email);"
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
// Match chrome path_c screen exactly (incl availHeight 1440 headless)
if (cOut?.screen) {
  try {
    Object.defineProperty(w.screen, "width", {
      configurable: true,
      get: () => cOut.screen[0],
    });
    Object.defineProperty(w.screen, "height", {
      configurable: true,
      get: () => cOut.screen[1],
    });
    Object.defineProperty(w.screen, "availWidth", {
      configurable: true,
      get: () => cOut.screen[2],
    });
    Object.defineProperty(w.screen, "availHeight", {
      configurable: true,
      get: () => cOut.screen[3],
    });
  } catch {}
}

const mintFn = new w.Function(
  "interp",
  "program",
  "email",
  instrumentSrc + "\nreturn mintDimLog(interp, program, email);"
);
const jOut = await mintFn(pack.interpreter, pack.program, acc.email);

const cA = analyze(cOut?.tok);
const jA = analyze(jOut?.tok);
const cMi = await mi(jar, cOut?.tok, wiz, pageUrl);
const jMi = await mi(jar, jOut?.tok, wiz, pageUrl);

const keys = new Set([
  ...Object.keys(cOut?.seq || {}),
  ...Object.keys(jOut?.seq || {}),
]);
const seqDelta = {};
for (const k of [...keys].sort()) {
  const c = cOut?.seq?.[k] || [];
  const j = jOut?.seq?.[k] || [];
  if (JSON.stringify(c) !== JSON.stringify(j)) {
    seqDelta[k] = { chrome: c, jsdom: j, cN: c.length, jN: j.length };
  }
}

// interleaved timeline summary: only key events
const slimLog = (log) =>
  (log || [])
    .filter((e) =>
      [
        "Date.now",
        "dpr",
        "innerWidth",
        "innerHeight",
        "outerWidth",
        "outerHeight",
        "createElement",
        "Math.random",
        "performance.now",
        "getEntriesByType",
        "rAF",
        "setTimeout",
        "screen.availHeight",
        "vv.scale",
      ].includes(e.k)
    )
    .slice(0, 80);

const out = {
  programHead: pack.program.slice(0, 40),
  programLen: pack.program.length,
  chrome: {
    mi: cMi,
    tok: cA,
    outer: cOut?.outer,
    dpr: cOut?.dpr,
    screen: cOut?.screen,
    seq: cOut?.seq,
    createTags: cOut?.createTags,
    log: slimLog(cOut?.log),
    logN: cOut?.logN,
    rafN: cOut?.rafN,
    stN: cOut?.stN,
  },
  jsdom: {
    mi: jMi,
    tok: jA,
    outer: jOut?.outer,
    dpr: jOut?.dpr,
    screen: jOut?.screen,
    seq: jOut?.seq,
    createTags: jOut?.createTags,
    log: slimLog(jOut?.log),
    logN: jOut?.logN,
    rafN: jOut?.rafN,
    stN: jOut?.stN,
  },
  seqDelta,
  sharedMid:
    cA.r52?.midHex && jA.r52?.midHex
      ? cA.r52.midHex === jA.r52.midHex
      : null,
  bodyEqual:
    cA.r52?.bodyHex && jA.r52?.bodyHex
      ? cA.r52.bodyHex === jA.r52.bodyHex
      : null,
};
writeFileSync(S + "/path_c_dim_values.json", JSON.stringify(out, null, 2));
console.log(
  JSON.stringify(
    {
      chrome: {
        TL: cMi?.TL,
        AAAA: cA.hasAAAA,
        prev: cA.r52?.prev,
        dateN: cOut?.seq?.["Date.now"]?.length,
        dprN: cOut?.seq?.dpr?.length,
        innerN: cOut?.seq?.innerWidth?.length,
        rafN: cOut?.rafN,
        stN: cOut?.stN,
        log: slimLog(cOut?.log),
      },
      jsdom: {
        TL: jMi?.TL,
        uicd: jMi?.uicd,
        AAAA: jA.hasAAAA,
        prev: jA.r52?.prev,
        dateN: jOut?.seq?.["Date.now"]?.length,
        dprN: jOut?.seq?.dpr?.length,
        innerN: jOut?.seq?.innerWidth?.length,
        rafN: jOut?.rafN,
        stN: jOut?.stN,
        log: slimLog(jOut?.log),
      },
      seqDelta: Object.fromEntries(
        Object.entries(seqDelta).map(([k, v]) => [
          k,
          { cN: v.cN, jN: v.jN, c: v.chrome, j: v.jsdom },
        ])
      ),
      sharedMid: out.sharedMid,
      bodyEqual: out.bodyEqual,
    },
    null,
    2
  )
);
