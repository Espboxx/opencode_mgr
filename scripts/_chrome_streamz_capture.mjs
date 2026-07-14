/**
 * Capture how chrome cold mint produces client_streamz JSON (JSON.stringify
 * targets, sendBeacon/fetch/XHR URLs) vs pure jsdom after Date.now path ship.
 * Research only.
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
import {
  extractBotguardPack,
  extractWizContext,
  mintBotguardToken,
} from "../src/botguardMint.js";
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
  for (let i = 80; i < 140 && i < buf.length - 8; i++) {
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

// undici session + pack
const jar = new CookieJar();
const authUrl =
  OPENAUTH.authorizeBase + "sz" + Math.random().toString(36).slice(2);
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

// ---- jsdom shipped mint with streamz hooks ----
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

const jLog = {
  json: [],
  beacon: [],
  fetch: [],
  xhr: [],
  img: [],
  dateNow: 0,
};
try {
  const ojs = w.JSON.stringify.bind(w.JSON);
  w.JSON.stringify = function (v, ...a) {
    const s = ojs(v, ...a);
    if (s.length > 40 && jLog.json.length < 25)
      jLog.json.push({
        len: s.length,
        streamz: /streamz|\/bg\//i.test(s),
        head: s.slice(0, 160),
      });
    return s;
  };
} catch {}
try {
  const OD = w.Date.now.bind(w.Date);
  w.Date.now = function now() {
    jLog.dateNow++;
    return OD();
  };
} catch {}
try {
  const os = w.navigator.sendBeacon?.bind(w.navigator);
  if (os)
    w.navigator.sendBeacon = function (u, d) {
      jLog.beacon.push({
        u: String(u).slice(0, 140),
        dLen: d?.length || d?.byteLength || 0,
        dHead:
          typeof d === "string"
            ? d.slice(0, 80)
            : d
              ? String(d).slice(0, 40)
              : "",
      });
      return os(u, d);
    };
} catch {}
try {
  const of = w.fetch?.bind(w);
  if (of)
    w.fetch = (u, init) => {
      jLog.fetch.push({
        u: String(u).slice(0, 140),
        m: init?.method || "GET",
      });
      return of(u, init);
    };
} catch {}
try {
  const proto = w.HTMLImageElement?.prototype;
  const desc = Object.getOwnPropertyDescriptor(proto, "src");
  if (desc?.set) {
    Object.defineProperty(proto, "src", {
      configurable: true,
      enumerable: true,
      get: desc.get,
      set(v) {
        jLog.img.push(String(v).slice(0, 140));
        return desc.set.call(this, v);
      },
    });
  }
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
      snap((t2) => {
        clearTimeout(t);
        resolve(String(t2));
      }, [null, null, null, null]);
    } else {
      clearTimeout(t);
      resolve(null);
    }
  }, 4500);
});
const jMi = await mi(jar, jTok, wiz, pageUrl);

// ---- chrome cold same program ----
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
  const aurl =
    OPENAUTH.authorizeBase + "szc" + Math.random().toString(36).slice(2);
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

  // network log
  const net = [];
  page.on("request", (req) => {
    const u = req.url();
    if (/streamz|generate_204|botguard|\/bg\/|csi|gen_204/i.test(u))
      net.push({
        t: "req",
        m: req.method(),
        u: u.slice(0, 180),
        post: (req.postData() || "").slice(0, 120),
      });
  });

  cOut = await page.evaluate(
    async (interp, program, email) => {
      try {
        delete window.botguard;
      } catch {
        window.botguard = undefined;
      }
      const log = {
        json: [],
        beacon: [],
        fetch: [],
        img: [],
        dateNow: 0,
      };
      const ojs = JSON.stringify;
      JSON.stringify = function (v, ...a) {
        const s = ojs(v, ...a);
        if (s.length > 40 && log.json.length < 25)
          log.json.push({
            len: s.length,
            streamz: /streamz|\/bg\//i.test(s),
            head: s.slice(0, 160),
          });
        return s;
      };
      const OD = Date.now;
      Date.now = function now() {
        log.dateNow++;
        return OD();
      };
      if (navigator.sendBeacon) {
        const os = navigator.sendBeacon.bind(navigator);
        navigator.sendBeacon = function (u, d) {
          log.beacon.push({
            u: String(u).slice(0, 140),
            dLen: d?.length || d?.byteLength || 0,
            dHead:
              typeof d === "string"
                ? d.slice(0, 100)
                : d
                  ? "[bin]"
                  : "",
          });
          return os(u, d);
        };
      }
      const of = window.fetch?.bind(window);
      if (of)
        window.fetch = (u, init) => {
          log.fetch.push({
            u: String(u).slice(0, 140),
            m: init?.method || "GET",
          });
          return of(u, init);
        };
      const desc = Object.getOwnPropertyDescriptor(
        HTMLImageElement.prototype,
        "src"
      );
      if (desc?.set) {
        Object.defineProperty(HTMLImageElement.prototype, "src", {
          configurable: true,
          enumerable: true,
          get: desc.get,
          set(v) {
            log.img.push(String(v).slice(0, 140));
            return desc.set.call(this, v);
          },
        });
      }
      eval(interp);
      const bg = window.botguard;
      if (!bg?.a) return { err: "no a", keys: bg && Object.keys(bg) };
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
        }, 4500);
      });
      return { tok, log, keys: Object.keys(bg) };
    },
    pack.interpreter,
    pack.program,
    acc.email
  );
  cOut.net = net;
} finally {
  await browser.close().catch(() => {});
}

const cTok = cOut?.tok;
const cMi = await mi(jar, cTok, wiz, pageUrl);

const out = {
  programHead: pack.program.slice(0, 40),
  prefix: pack.program.slice(0, 3),
  jsdom: {
    r52: r52(jTok),
    mi: jMi,
    dateNow: jLog.dateNow,
    json: jLog.json,
    streamzN: jLog.json.filter((j) => j.streamz).length,
    beacon: jLog.beacon,
    fetch: jLog.fetch,
    img: jLog.img,
  },
  chrome: {
    r52: r52(cTok),
    mi: cMi,
    dateNow: cOut?.log?.dateNow,
    json: cOut?.log?.json,
    streamzN: cOut?.log?.json?.filter((j) => j.streamz).length,
    beacon: cOut?.log?.beacon,
    fetch: cOut?.log?.fetch,
    img: cOut?.log?.img,
    net: cOut?.net,
    keys: cOut?.keys,
  },
};
writeFileSync(S + "/chrome_streamz_capture.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
process.exit(jMi?.TL ? 0 : 3);
