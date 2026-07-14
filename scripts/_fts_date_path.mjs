/**
 * Function.prototype.toString + Date.now path during same-program mint.
 * If jsdom FTS returns non-native bodies, those strings may bloat the 0x52 block.
 */
import { readFileSync, writeFileSync } from "node:fs";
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
import puppeteer from "puppeteer";

const S =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-01f64fa3363a/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());

function decodeBang(tok) {
  if (!tok?.startsWith("!")) return null;
  let b = tok.slice(1).replace(/-/g, "+").replace(/_/g, "/");
  while (b.length % 4) b += "=";
  return Buffer.from(b, "base64");
}
function r52(tok) {
  const buf = decodeBang(tok);
  if (!buf) return null;
  for (let i = 80; i < 130 && i < buf.length - 8; i++) {
    if (buf[i] === 0x52)
      return {
        at: i,
        prev: buf.readUInt32BE(i - 4),
        next: buf.readUInt32BE(i + 1),
        hasAAAA: tok.includes("AAAA"),
        len: tok.length,
      };
  }
  return { hasAAAA: tok?.includes("AAAA"), len: tok?.length };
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
  return assertMiAcceptsToken(await res.text());
}

const jar = new CookieJar();
const authUrl = OPENAUTH.authorizeBase + "fd" + Math.random().toString(36).slice(2);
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
const shell = html.replace(
  /<script\b([^>]*)\bsrc\s*=\s*(["'])[^"']*\2([^>]*)>\s*<\/script>/gi,
  ""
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

const fts = { n: 0, native: 0, nonNative: 0, samples: [], totalChars: 0 };
const dates = { n: 0 };

// Hook FTS on both host and window Function
function hookFts(Fn, label) {
  try {
    const proto = Fn.prototype;
    const orig = proto.toString;
    proto.toString = function toString() {
      const s = orig.call(this);
      fts.n++;
      fts.totalChars += s.length;
      const nat = s.includes("[native code]");
      if (nat) fts.native++;
      else {
        fts.nonNative++;
        if (fts.samples.length < 20)
          fts.samples.push({
            label,
            len: s.length,
            head: s.slice(0, 100),
            name: this?.name,
          });
      }
      return s;
    };
  } catch {}
}
hookFts(Function, "host");
hookFts(w.Function, "win");

try {
  const OD = w.Date.now.bind(w.Date);
  w.Date.now = function now() {
    dates.n++;
    return OD();
  };
  // also host
  const HD = Date.now;
  Date.now = function now() {
    dates.n++;
    return HD();
  };
} catch {}

const el =
  w.document.querySelector("#identifierId") ||
  w.document.createElement("input");
if (!el.id) {
  el.id = "identifierId";
  w.document.body.appendChild(el);
}
el.value = acc.email;
el.setAttribute("data-initial-value", acc.email);
w.eval(pack.interpreter);
const bg = w.botguard;
const emptyFns = [() => {}, () => {}, () => {}, () => {}];
const jTok = await new Promise((resolve) => {
  const t = setTimeout(() => resolve(null), 18000);
  let snap = null;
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
  setTimeout(() => {
    if (typeof snap === "function") {
      snap((tok) => {
        clearTimeout(t);
        resolve(String(tok));
      }, [null, null, null, null]);
    } else {
      clearTimeout(t);
      resolve(null);
    }
  }, 4000);
});
const jMi = jTok?.startsWith("!") ? await mi(jar, jTok, wiz, pageUrl) : null;

// chrome FTS/date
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
  const aurl = OPENAUTH.authorizeBase + "fdc" + Math.random().toString(36).slice(2);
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
    if (await page.evaluate(() => !!(window.botguard && window.botguard.a))) break;
    await new Promise((r) => setTimeout(r, 300));
  }
  cOut = await page.evaluate(
    async (interp, program, email) => {
      try {
        delete window.botguard;
      } catch {
        window.botguard = undefined;
      }
      const fts = { n: 0, native: 0, nonNative: 0, samples: [], totalChars: 0 };
      const dates = { n: 0 };
      const orig = Function.prototype.toString;
      Function.prototype.toString = function toString() {
        const s = orig.call(this);
        fts.n++;
        fts.totalChars += s.length;
        if (s.includes("[native code]")) fts.native++;
        else {
          fts.nonNative++;
          if (fts.samples.length < 20)
            fts.samples.push({
              len: s.length,
              head: s.slice(0, 100),
              name: this?.name,
            });
        }
        return s;
      };
      const OD = Date.now;
      Date.now = function now() {
        dates.n++;
        return OD();
      };
      eval(interp);
      const bg = window.botguard;
      if (!bg?.a) return { err: "no a" };
      const el = document.querySelector("#identifierId");
      if (el) {
        el.value = email;
        el.setAttribute("data-initial-value", email);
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
        }, 4000);
      });
      return { tok, fts, dates };
    },
    pack.interpreter,
    pack.program,
    acc.email
  );
} finally {
  await browser.close().catch(() => {});
}

const cTok = cOut?.tok;
const cMi = cTok?.startsWith("!") ? await mi(jar, cTok, wiz, pageUrl) : null;

const out = {
  programHead: pack.program.slice(0, 40),
  jsdom: {
    r52: r52(jTok),
    mi: jMi,
    dateNow: dates.n,
    fts: {
      n: fts.n,
      native: fts.native,
      nonNative: fts.nonNative,
      totalChars: fts.totalChars,
      samples: fts.samples.slice(0, 12),
    },
  },
  chrome: {
    r52: r52(cTok),
    mi: cMi,
    dateNow: cOut?.dates?.n,
    fts: cOut?.fts,
  },
};
writeFileSync(S + "/fts_date_path.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
process.exit(jMi?.TL ? 0 : 3);
