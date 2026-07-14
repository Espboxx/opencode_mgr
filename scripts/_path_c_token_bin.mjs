/**
 * Path-C full token binary: chrome cold TL vs jsdom same program+jar.
 * Save full hex for offline analysis; count host clocks/grv.
 * Outer: match chrome cold measured metrics.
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
      ? buf.subarray(r52.at + 5, Math.min(r52.at + 64, buf.length)).toString("hex")
      : null,
    fullHex: buf.toString("hex"),
  };
}

function binDiff(aHex, bHex) {
  if (!aHex || !bHex) return null;
  const a = Buffer.from(aHex, "hex");
  const b = Buffer.from(bHex, "hex");
  const n = Math.min(a.length, b.length);
  let first = -1;
  const diffs = [];
  for (let i = 0; i < n; i++) {
    if (a[i] !== b[i]) {
      if (first < 0) first = i;
      if (diffs.length < 40) diffs.push({ at: i, a: a[i].toString(16), b: b[i].toString(16) });
    }
  }
  return {
    first,
    sharedEqual: first < 0 ? n : first,
    aLen: a.length,
    bLen: b.length,
    diffs,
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
  OPENAUTH.authorizeBase + "tb" + Math.random().toString(36).slice(2);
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

// chrome cold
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
    OPENAUTH.authorizeBase + "tbc" + Math.random().toString(36).slice(2);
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
      let dateNow = 0;
      let dateCtor = 0;
      let perfNow = 0;
      let grv = 0;
      const OD = Date.now.bind(Date);
      Date.now = function now() {
        dateNow++;
        return OD();
      };
      // count bare new Date without replacing construct path fully
      const OrigDate = Date;
      // only wrap now - construct counts via Date.now if chrome routes
      try {
        const op = performance.now.bind(performance);
        performance.now = function now() {
          perfNow++;
          return op();
        };
      } catch {}
      try {
        const og = crypto.getRandomValues.bind(crypto);
        crypto.getRandomValues = function (a) {
          grv++;
          return og(a);
        };
      } catch {}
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
      dateNow = 0;
      perfNow = 0;
      grv = 0;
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
        keys: Object.keys(bg),
        dateNow,
        perfNow,
        grv,
        outer: [outerWidth, outerHeight, innerWidth, innerHeight],
        screen: [
          screen.width,
          screen.height,
          screen.availWidth,
          screen.availHeight,
        ],
        dpr: devicePixelRatio,
      };
    },
    pack.interpreter,
    pack.program,
    acc.email
  );
} finally {
  await browser.close().catch(() => {});
}

// jsdom match chrome outer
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
const co = cOut?.outer || [1898, 1058, 1525, 904];
Object.defineProperty(w, "outerWidth", {
  configurable: true,
  get: () => co[0],
});
Object.defineProperty(w, "outerHeight", {
  configurable: true,
  get: () => co[1],
});
Object.defineProperty(w, "innerWidth", {
  configurable: true,
  get: () => co[2] ?? 1525,
});
Object.defineProperty(w, "innerHeight", {
  configurable: true,
  get: () => co[3] ?? 904,
});
try {
  Object.defineProperty(w.screen, "availHeight", {
    configurable: true,
    get: () => cOut?.screen?.[3] ?? 1440,
  });
} catch {}

let jDate = 0;
let jPerf = 0;
let jGrv = 0;
const OD = w.Date.now.bind(w.Date);
w.Date.now = function now() {
  jDate++;
  return OD();
};
try {
  const op = w.performance.now.bind(w.performance);
  w.performance.now = function now() {
    jPerf++;
    return op();
  };
} catch {}
try {
  const og = w.crypto.getRandomValues.bind(w.crypto);
  w.crypto.getRandomValues = function (a) {
    jGrv++;
    return og(a);
  };
} catch {}

w.eval(pack.interpreter);
const bg = w.botguard;
let el = w.document.querySelector("#identifierId");
if (!el) {
  el = w.document.createElement("input");
  el.id = "identifierId";
  el.type = "text";
  w.document.body.appendChild(el);
}
el.value = acc.email;
el.setAttribute("data-initial-value", acc.email);
jDate = 0;
jPerf = 0;
jGrv = 0;
const emptyFns = [() => {}, () => {}, () => {}, () => {}];
const jTok = await new Promise((resolve) => {
  const t = setTimeout(() => resolve(null), 16000);
  let snap = null;
  try {
    bg.a(
      pack.program,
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
  }, 5500);
});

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
  programHead: pack.program.slice(0, 48),
  prefix: pack.program.slice(0, 4),
  programLen: pack.program.length,
  chrome: {
    ...slim(cA),
    mi: cMi,
    dateNow: cOut?.dateNow,
    perfNow: cOut?.perfNow,
    grv: cOut?.grv,
    outer: cOut?.outer,
    screen: cOut?.screen,
    keys: cOut?.keys,
    bang: !!cOut?.tok?.startsWith("!"),
  },
  jsdom: {
    ...slim(jA),
    mi: jMi,
    dateNow: jDate,
    perfNow: jPerf,
    grv: jGrv,
    outer: [w.outerWidth, w.outerHeight, w.innerWidth, w.innerHeight],
    keys: bg ? Object.keys(bg) : null,
    bang: !!jTok?.startsWith("!"),
  },
  sharedMid: cA.midHex && jA.midHex ? cA.midHex === jA.midHex : null,
  bodyEqual: cA.bodyHex && jA.bodyHex ? cA.bodyHex === jA.bodyHex : null,
  binDiff: binDiff(cA.fullHex, jA.fullHex),
  bodyDiff: binDiff(cA.bodyHex, jA.bodyHex),
  conclusion:
    cMi?.TL && !jMi?.TL
      ? "path_c host residual: chrome TL jsdom uicd"
      : cMi?.TL && jMi?.TL
        ? "both TL"
        : "mixed",
};

// write full hex separately (large)
writeFileSync(
  S + "/path_c_token_bin_full.json",
  JSON.stringify(
    {
      chromeFull: cA.fullHex,
      jsdomFull: jA.fullHex,
      chromeTok: cOut?.tok,
      jsdomTok: jTok,
    },
    null,
    2
  )
);
writeFileSync(S + "/path_c_token_bin.json", JSON.stringify(out, null, 2));

if (jMi?.TL) {
  writeFileSync(
    S + "/mint-accept.json",
    JSON.stringify(
      {
        engine: "jsdom",
        bang: true,
        ...jMi,
        r52: jA.r52,
        via: "path_c_token_bin",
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
      chromeTL: cMi?.TL,
      jsdomTL: jMi?.TL,
      sharedMid: out.sharedMid,
      bodyEqual: out.bodyEqual,
      cNext: cA.r52?.next,
      jNext: jA.r52?.next,
      cDate: cOut?.dateNow,
      jDate,
      cGrv: cOut?.grv,
      jGrv,
      binFirst: out.binDiff?.first,
      bodyFirst: out.bodyDiff?.first,
      bodyDiffs: out.bodyDiff?.diffs?.slice(0, 15),
    },
    null,
    2
  )
);
process.exit(jMi?.TL ? 0 : 3);
