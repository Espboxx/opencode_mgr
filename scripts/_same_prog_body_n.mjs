/**
 * Same undici program: chrome cold vs jsdom shipped.
 * Dump n[], body after marker, beforeR, host counts. MI both.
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
  process.env.OPENCODE_SCRATCH ||
  "C:/Users/93715/AppData/Local/Temp/grok-goal-449fced5b757/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());
process.env.OPENCODE_BSC_LOAD_MS = "140";
process.env.OPENCODE_BLOCK_MID_IFRAME = "1";
process.env.OPENCODE_MINT_EARLY_F = "1";
process.env.OPENCODE_MINT_EARLY_F_MS = "40";
process.env.OPENCODE_MINT_LAYOUT_EMIT = "late";
process.env.BOTGUARD_COLLECT_MS = "2000";

function decodeBang(tok) {
  if (!tok?.startsWith("!")) return null;
  let b = tok.slice(1).replace(/-/g, "+").replace(/_/g, "/");
  while (b.length % 4) b += "=";
  return Buffer.from(b, "base64");
}

function r52full(tok) {
  const buf = decodeBang(tok);
  if (!buf) return null;
  for (let i = 85; i < 140 && i < buf.length - 8; i++) {
    if (buf[i] !== 0x52) continue;
    const next = buf.readUInt32BE(i + 1);
    if (next <= 0 || next > 4000) continue;
    const prev = buf.readUInt32BE(i - 4);
    const payload = buf.subarray(i + 5, Math.min(i + 5 + next, buf.length));
    return {
      at: i,
      prev,
      next,
      beforeR: buf.subarray(i - 16, i).toString("hex"),
      afterR: buf.subarray(i, Math.min(buf.length, i + 16)).toString("hex"),
      marker: payload.subarray(0, 6).toString("hex"),
      body: payload.subarray(6).toString("hex"),
      bodyLen: Math.max(0, payload.length - 6),
      midHex: buf.subarray(5, 48).toString("hex"),
      AAAA: tok.includes("AAAA"),
      len: tok.length,
      bytes: buf.length,
    };
  }
  return null;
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
const auth =
  OPENAUTH.authorizeBase + "sp" + Math.random().toString(36).slice(2);
let r = await jarFetch(jar, auth);
r = await jarFetch(jar, OPENAUTH.googleAuthorize, { referer: auth });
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

// ---- chrome ----
const browser = await puppeteer.launch({
  headless: "new",
  args: [
    "--disable-blink-features=AutomationControlled",
    "--proxy-server=http://127.0.0.1:7897",
  ],
});
let chromeOut = null;
try {
  const page = await browser.newPage();
  await page.setUserAgent(CHROME_UA);
  await page.setViewport({ width: 1525, height: 904, deviceScaleFactor: 1.5 });
  const aurl =
    OPENAUTH.authorizeBase + "spc" + Math.random().toString(36).slice(2);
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
  chromeOut = await page.evaluate(
    async (interp, program, email) => {
      const nLog = [];
      const fLog = [];
      const hostNow = Date.now.bind(Date);
      const t0 = hostNow();
      const counts = {};
      const bump = (k) => {
        counts[k] = (counts[k] || 0) + 1;
      };
      // light host counters
      for (const [obj, keys, pref] of [
        [window, ["devicePixelRatio", "innerWidth", "innerHeight", "outerWidth", "outerHeight", "screenX", "screenY"], "w."],
        [screen, ["width", "height", "availWidth", "availHeight"], "s."],
        [navigator, ["userAgent", "webdriver", "plugins", "hardwareConcurrency"], "n."],
      ]) {
        for (const k of keys) {
          try {
            const d = Object.getOwnPropertyDescriptor(obj, k) ||
              Object.getOwnPropertyDescriptor(Object.getPrototypeOf(obj), k);
            if (d?.get) {
              Object.defineProperty(obj, k, {
                configurable: true,
                enumerable: true,
                get() {
                  bump(pref + k);
                  return d.get.call(obj);
                },
              });
            }
          } catch {}
        }
      }
      try {
        const od = Date.now.bind(Date);
        Date.now = function () {
          bump("Date.now");
          return od();
        };
      } catch {}

      const ap = Array.prototype.push;
      Array.prototype.push = function (...args) {
        const r = ap.apply(this, args);
        try {
          if (typeof args[0] === "number" && [15, 29, 82, 60, 64, 66].includes(args[0])) {
            if (nLog.length < 20)
              nLog.push({
                t: hostNow() - t0,
                via: "push." + args[0],
                sample: this.slice(0, 8).map((x) =>
                  typeof x === "number" ? Math.round(x) : typeof x
                ),
              });
          }
        } catch {}
        return r;
      };

      if (!window.botguard?.a) eval(interp);
      const bg = window.botguard;
      if (typeof bg.f === "function") {
        const of = bg.f.bind(bg);
        bg.f = function (...a) {
          fLog.push({ t: hostNow() - t0, n: a.length });
          if (typeof a[0] === "function") {
            const W = a[0];
            a[0] = function (q, n, ...rest) {
              if (Array.isArray(n))
                nLog.push({
                  t: hostNow() - t0,
                  via: "f.W",
                  sample: n.slice(0, 8).map((x) =>
                    typeof x === "number" ? Math.round(x) : typeof x
                  ),
                });
              return W(q, n, ...rest);
            };
          }
          return of(...a);
        };
      }
      const el = document.querySelector("#identifierId");
      if (el) {
        el.value = email;
        el.setAttribute("data-initial-value", email);
      }
      const empty = [() => {}, () => {}, () => {}, () => {}];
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
          empty
        );
        setTimeout(() => {
          if (typeof snap === "function") {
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
        }, 3500);
      });
      return {
        tok,
        nLog,
        fLog,
        counts,
        iframe: document.querySelectorAll("iframe").length,
        keys: bg ? Object.keys(bg) : [],
      };
    },
    pack.interpreter,
    pack.program,
    acc.email
  );
} finally {
  await browser.close().catch(() => {});
}

// ---- jsdom via shipped mint ----
const mint = await mintBotguardToken({
  ...pack,
  pageUrl,
  email: acc.email,
  html,
  cookie: jar.header(pageUrl),
});

// ---- jsdom instrumented path for nLog ----
let jsdomN = null;
{
  let htmlOpt = html.replace(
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
  const { window } = await createFingerprintEnv({
    url: pageUrl,
    userAgent: CHROME_UA,
    html: htmlOpt,
  });
  for (const part of (jar.header(pageUrl) || "").split(";")) {
    const t = part.trim();
    if (t)
      try {
        window.document.cookie = t + "; path=/";
      } catch {}
  }
  // mid block
  try {
    const { default: _ } = await import("../src/botguardMint.js");
  } catch {}
  // manual mid block + early f like shipped
  const nLog = [];
  const fLog = [];
  const hostNow = Date.now.bind(Date);
  const t0 = hostNow();
  const ap = window.Array.prototype.push;
  window.Array.prototype.push = function (...args) {
    const r = ap.apply(this, args);
    try {
      if (typeof args[0] === "number" && [15, 29, 82, 60, 64, 66].includes(args[0])) {
        if (nLog.length < 20)
          nLog.push({
            t: hostNow() - t0,
            via: "push." + args[0],
            sample: this.slice(0, 8).map((x) =>
              typeof x === "number" ? Math.round(x) : typeof x
            ),
          });
      }
    } catch {}
    return r;
  };
  window.eval(pack.interpreter);
  const bg = window.botguard;
  let fCalled = false;
  if (typeof bg.f === "function") {
    const of = bg.f.bind(bg);
    bg.f = function (...a) {
      fLog.push({ t: hostNow() - t0, n: a.length });
      if (typeof a[0] === "function") {
        const W = a[0];
        a[0] = function (q, n, ...rest) {
          if (Array.isArray(n))
            nLog.push({
              t: hostNow() - t0,
              via: "f.W",
              sample: n.slice(0, 8).map((x) =>
                typeof x === "number" ? Math.round(x) : typeof x
              ),
            });
          return W(q, n, ...rest);
        };
      }
      return of(...a);
    };
  }
  // early f on push.15
  const ap2 = window.Array.prototype.push;
  window.Array.prototype.push = function (...args) {
    const r = ap2.apply(this, args);
    if (!fCalled && args[0] === 15 && typeof bg.f === "function") {
      fCalled = true;
      setTimeout(() => {
        try {
          bg.f(() => {});
        } catch {}
      }, 40);
    }
    return r;
  };
  let id = window.document.querySelector("#identifierId");
  if (!id) {
    id = window.document.createElement("input");
    id.id = "identifierId";
    id.type = "text";
    window.document.body.appendChild(id);
  }
  id.value = acc.email;
  id.setAttribute("data-initial-value", acc.email);
  const empty = [() => {}, () => {}, () => {}, () => {}];
  let asyncSnap = null;
  const ret = bg.a(
    pack.program,
    (s) => {
      if (typeof s === "function") asyncSnap = s;
    },
    true,
    undefined,
    () => {},
    [[], []],
    "",
    false,
    empty
  );
  // dense snap for best body
  let best = null;
  for (let ms = 0; ms < 4000; ms += 50) {
    await new Promise((r) => setTimeout(r, 50));
    let tok = null;
    try {
      if (Array.isArray(ret) && typeof ret[0] === "function") {
        const s = ret[0](() => {});
        if (typeof s === "string" && s.startsWith("!")) tok = s;
      }
    } catch {}
    if (!tok && typeof asyncSnap === "function") {
      try {
        await new Promise((resolve) => {
          let d = false;
          const to = setTimeout(() => {
            if (!d) {
              d = true;
              resolve();
            }
          }, 20);
          asyncSnap((s) => {
            if (typeof s === "string" && s.startsWith("!")) tok = s;
            if (!d) {
              d = true;
              clearTimeout(to);
              resolve();
            }
          }, [null, null, null, null]);
        });
      } catch {}
    }
    if (tok) {
      const r = r52full(tok);
      if (r) {
        const score =
          Math.abs((r.bodyLen || 0) - 32) +
          Math.abs((r.prev || 0) - 30) * 2 +
          (r.AAAA ? 0 : 40);
        if (!best || score < best._s) best = { tok, r, t: hostNow() - t0, _s: score };
      }
    }
  }
  jsdomN = {
    nLog,
    fLog,
    fCalled,
    best,
    iframe: window.document.querySelectorAll("iframe").length,
  };
}

const cTok = chromeOut?.tok;
const jTok = mint.token || jsdomN?.best?.tok;
const out = {
  programHead: pack.program.slice(0, 40),
  chrome: {
    mi: cTok ? await mi(jar, cTok, wiz, pageUrl) : null,
    r52: r52full(cTok),
    nLog: chromeOut?.nLog,
    fLog: chromeOut?.fLog,
    counts: chromeOut?.counts,
    iframe: chromeOut?.iframe,
  },
  jsdomShipped: {
    mi: mint.token ? await mi(jar, mint.token, wiz, pageUrl) : null,
    r52: r52full(mint.token),
    loadVia: mint.loadVia,
  },
  jsdomDense: {
    mi: jsdomN?.best?.tok
      ? await mi(jar, jsdomN.best.tok, wiz, pageUrl)
      : null,
    r52: jsdomN?.best?.r,
    t: jsdomN?.best?.t,
    nLog: jsdomN?.nLog,
    fLog: jsdomN?.fLog,
    fCalled: jsdomN?.fCalled,
    iframe: jsdomN?.iframe,
  },
};

writeFileSync(S + "/same_prog_body_n.json", JSON.stringify(out, null, 2));
console.log(
  JSON.stringify(
    {
      chrome: {
        TL: out.chrome.mi?.TL,
        prev: out.chrome.r52?.prev,
        next: out.chrome.r52?.next,
        bodyLen: out.chrome.r52?.bodyLen,
        beforeR: out.chrome.r52?.beforeR,
        body: out.chrome.r52?.body?.slice(0, 48),
        nLog: out.chrome.nLog,
      },
      jsdomShipped: {
        TL: out.jsdomShipped.mi?.TL,
        prev: out.jsdomShipped.r52?.prev,
        next: out.jsdomShipped.r52?.next,
        bodyLen: out.jsdomShipped.r52?.bodyLen,
        beforeR: out.jsdomShipped.r52?.beforeR,
        body: out.jsdomShipped.r52?.body?.slice(0, 48),
      },
      jsdomDense: {
        TL: out.jsdomDense.mi?.TL,
        prev: out.jsdomDense.r52?.prev,
        next: out.jsdomDense.r52?.next,
        bodyLen: out.jsdomDense.r52?.bodyLen,
        beforeR: out.jsdomDense.r52?.beforeR,
        body: out.jsdomDense.r52?.body?.slice(0, 48),
        t: out.jsdomDense.t,
        nLog: out.jsdomDense.nLog,
        fCalled: out.jsdomDense.fCalled,
      },
      midEq:
        out.chrome.r52?.midHex &&
        out.chrome.r52.midHex === out.jsdomShipped.r52?.midHex,
    },
    null,
    2
  )
);
