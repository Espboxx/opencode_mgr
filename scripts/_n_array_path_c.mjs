/**
 * Capture BG F() n[] event arrays at W(q,n) / G.f delivery — chrome vs jsdom.
 * r52 next≈36 (chrome) vs ≈400+ (jsdom) likely serializes n[] / host blob size.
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
function r52(tok) {
  const buf = decBang(tok);
  if (!buf) return null;
  for (let i = 85; i < 130 && i < buf.length - 8; i++) {
    if (buf[i] === 0x52) {
      const next = buf.readUInt32BE(i + 1);
      return {
        at: i,
        prev: buf.readUInt32BE(i - 4),
        next,
        hasAAAA: tok.includes("AAAA"),
        len: tok.length,
        payloadLen: next,
        bodyHex: buf
          .subarray(i + 5, Math.min(i + 5 + Math.min(next, 48), buf.length))
          .toString("hex"),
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

// Instrument: hook Array push for n codes + wrap bg.f when it appears
const instrumentSrc = `
async function mintN(interp, program, email) {
  const nLog = [];
  const fLog = [];
  const hostNow = Date.now.bind(Date);
  const t0 = hostNow();
  const codes = new Set([15, 29, 60, 64, 66, 35, 82]);

  // Snapshot arrays that look like n (mixed number codes + timestamps)
  const snapArr = (arr, via) => {
    try {
      if (!Array.isArray(arr) || arr.length < 2) return;
      const nums = arr.filter((x) => typeof x === 'number');
      if (nums.length < 2) return;
      const hasCode = arr.some((x) => codes.has(x));
      if (!hasCode && arr.length < 4) return;
      if (nLog.length < 20) {
        nLog.push({
          t: hostNow() - t0,
          via,
          len: arr.length,
          sample: arr.slice(0, 40).map((x) =>
            typeof x === 'number'
              ? Math.round(x * 1000) / 1000
              : x === false
                ? false
                : x === null
                  ? null
                  : typeof x === 'object'
                    ? 'obj'
                    : typeof x
          ),
        });
      }
    } catch {}
  };

  const ap = Array.prototype.push;
  Array.prototype.push = function (...args) {
    try {
      if (args.length >= 1 && typeof args[0] === 'number' && codes.has(args[0])) {
        // after push, snapshot this
        const r = ap.apply(this, args);
        snapArr(this, 'push.' + args[0]);
        return r;
      }
    } catch {}
    return ap.apply(this, args);
  };

  eval(interp);
  const bg = window.botguard;
  if (!bg?.a) return { err: 'no a', nLog };

  // Wrap f if present / when assigned
  const hookF = () => {
    try {
      if (typeof bg.f === 'function' && !bg.f.__nHook) {
        const of = bg.f.bind(bg);
        bg.f = function (...args) {
          fLog.push({
            t: hostNow() - t0,
            n: args.length,
            types: args.map((a) => typeof a),
          });
          // if first arg is function, wrap it to see W(q,n)
          if (typeof args[0] === 'function') {
            const W = args[0];
            args[0] = function (q, n, ...rest) {
              snapArr(n, 'f.W');
              fLog.push({
                t: hostNow() - t0,
                via: 'W',
                nLen: Array.isArray(n) ? n.length : -1,
                qType: q ? typeof q : 'null',
              });
              return W(q, n, ...rest);
            };
          }
          return of(...args);
        };
        bg.f.__nHook = true;
      }
    } catch {}
  };
  hookF();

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
        hookF();
      },
      true,
      undefined,
      () => {},
      [[], []],
      '',
      false,
      emptyFns
    );
    hookF();
    // poll f
    const piv = setInterval(hookF, 50);
    setTimeout(() => {
      clearInterval(piv);
      if (typeof snap === 'function') {
        // wrap snap to see token production
        const os = snap;
        try {
          os(
            (t2) => {
              clearTimeout(t);
              resolve(String(t2));
            },
            [null, null, null, null]
          );
        } catch (e) {
          clearTimeout(t);
          resolve('ERR:' + e.message);
        }
      } else {
        clearTimeout(t);
        resolve(null);
      }
    }, 5500);
  });

  // final: any bg keys
  return {
    tok,
    nLog,
    fLog,
    keys: Object.keys(bg || {}),
    tags: {},
  };
}
`;

const jar = new CookieJar();
const authUrl =
  OPENAUTH.authorizeBase + "nar" + Math.random().toString(36).slice(2);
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
    OPENAUTH.authorizeBase + "narc" + Math.random().toString(36).slice(2);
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
  instrumentSrc + "\nreturn mintN(interp, program, email);"
);
const jOut = await mintFn(pack.interpreter, pack.program, acc.email);

const cR = r52(cOut?.tok);
const jR = r52(jOut?.tok);
const cMi = await mi(jar, cOut?.tok, wiz, pageUrl);
const jMi = await mi(jar, jOut?.tok, wiz, pageUrl);

const out = {
  programHead: pack.program.slice(0, 40),
  chrome: {
    mi: cMi,
    r52: cR,
    nLog: cOut?.nLog,
    fLog: cOut?.fLog,
    keys: cOut?.keys,
  },
  jsdom: {
    mi: jMi,
    r52: jR,
    nLog: jOut?.nLog,
    fLog: jOut?.fLog,
    keys: jOut?.keys,
  },
};
writeFileSync(S + "/n_array_path_c.json", JSON.stringify(out, null, 2));
console.log(
  JSON.stringify(
    {
      chrome: {
        TL: cMi.TL,
        r52: cR,
        nLog: cOut?.nLog,
        fLog: cOut?.fLog,
      },
      jsdom: {
        TL: jMi.TL,
        r52: jR,
        nLog: jOut?.nLog,
        fLog: jOut?.fLog,
      },
    },
    null,
    2
  )
);
