/**
 * Capture n[] attestation events (push codes) chrome cold vs jsdom same program.
 * F() builds n with codes 15/29/82/60/64/66/35 + timestamps — feeds body digest.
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
          next: buf.readUInt32BE(i + 1),
          bodyHex: buf.subarray(i + 5, Math.min(i + 48, buf.length)).toString("hex"),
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

const instrumentSrc = `
async function mintN(interp, program, email) {
  const events = [];
  const hostNow = Date.now.bind(Date);
  const t0 = hostNow();
  const codes = new Set([15, 29, 60, 64, 66, 35, 82]);
  const ap = Array.prototype.push;
  Array.prototype.push = function (...args) {
    try {
      if (args.length >= 1 && typeof args[0] === 'number' && codes.has(args[0])) {
        if (events.length < 40) {
          events.push({
            t: hostNow() - t0,
            code: args[0],
            rest: args.slice(1, 4).map((x) =>
              typeof x === 'number' ? Math.round(x) : x === false ? false : x === null ? null : typeof x
            ),
            len: this.length,
          });
        }
      }
    } catch {}
    return ap.apply(this, args);
  };

  const tags = {};
  const oce = document.createElement.bind(document);
  document.createElement = function (tag, ...rest) {
    const t = String(tag).toLowerCase();
    tags[t] = (tags[t] || 0) + 1;
    return oce(tag, ...rest);
  };

  eval(interp);
  const bg = window.botguard;
  if (!bg?.a) return { err: 'no a', events };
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
    events,
    tags,
    keys: Object.keys(bg || {}),
    outer: [outerWidth, outerHeight, innerWidth, innerHeight],
    dpr: devicePixelRatio,
  };
}
`;

const jar = new CookieJar();
const authUrl =
  OPENAUTH.authorizeBase + "nev" + Math.random().toString(36).slice(2);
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
    OPENAUTH.authorizeBase + "nevc" + Math.random().toString(36).slice(2);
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
      instrumentSrc + "\nreturn mintN(interp, program, email);"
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

const mintFn = new w.Function(
  "interp",
  "program",
  "email",
  instrumentSrc + "\nreturn mintN(interp, program, email);"
);
const jOut = await mintFn(pack.interpreter, pack.program, acc.email);

const cA = analyze(cOut?.tok);
const jA = analyze(jOut?.tok);
const cMi = await mi(jar, cOut?.tok, wiz, pageUrl);
const jMi = await mi(jar, jOut?.tok, wiz, pageUrl);

const out = {
  programHead: pack.program.slice(0, 40),
  chrome: {
    mi: cMi,
    tok: cA,
    events: cOut?.events,
    tags: cOut?.tags,
    keys: cOut?.keys,
  },
  jsdom: {
    mi: jMi,
    tok: jA,
    events: jOut?.events,
    tags: jOut?.tags,
    keys: jOut?.keys,
  },
  sharedMid: cA?.r52?.midHex && cA.r52.midHex === jA?.r52?.midHex,
  bodyEqual: cA?.r52?.bodyHex && cA.r52.bodyHex === jA?.r52?.bodyHex,
};
writeFileSync(S + "/n_events_path_c.json", JSON.stringify(out, null, 2));
console.log(
  JSON.stringify(
    {
      chrome: {
        TL: cMi.TL,
        AAAA: cA.hasAAAA,
        prev: cA.r52?.prev,
        events: cOut?.events,
        tags: cOut?.tags,
      },
      jsdom: {
        TL: jMi.TL,
        AAAA: jA.hasAAAA,
        prev: jA.r52?.prev,
        events: jOut?.events,
        tags: jOut?.tags,
      },
      sharedMid: out.sharedMid,
      bodyEqual: out.bodyEqual,
    },
    null,
    2
  )
);
