/**
 * Chrome cold mint: log host ops in the window BEFORE f.W delivers n,
 * and ops until async snap. Identify body-digest inputs.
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
import { CHROME_UA, OPENAUTH, RPC } from "../src/env.js";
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

function r52(tok) {
  if (!tok?.startsWith("!")) return null;
  let b = tok.slice(1).replace(/-/g, "+").replace(/_/g, "/");
  while (b.length % 4) b += "=";
  const buf = Buffer.from(b, "base64");
  for (let i = 85; i < 140 && i < buf.length - 8; i++) {
    if (buf[i] !== 0x52) continue;
    const next = buf.readUInt32BE(i + 1);
    if (next <= 0 || next > 4000) continue;
    const p = buf.subarray(i + 5, Math.min(i + 5 + next, buf.length));
    return {
      prev: buf.readUInt32BE(i - 4),
      next,
      bodyLen: Math.max(0, p.length - 6),
      body: p.subarray(6).toString("hex"),
      marker: p.subarray(0, 6).toString("hex"),
      AAAA: tok.includes("AAAA"),
      beforeR: buf.subarray(i - 16, i).toString("hex"),
    };
  }
  return null;
}

const jar = new CookieJar();
const auth =
  OPENAUTH.authorizeBase + "bo" + Math.random().toString(36).slice(2);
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

const browser = await puppeteer.launch({
  headless: "new",
  args: [
    "--disable-blink-features=AutomationControlled",
    "--proxy-server=http://127.0.0.1:7897",
  ],
});
let out = null;
try {
  const page = await browser.newPage();
  await page.setUserAgent(CHROME_UA);
  await page.setViewport({ width: 1525, height: 904, deviceScaleFactor: 1.5 });
  const aurl =
    OPENAUTH.authorizeBase + "boc" + Math.random().toString(36).slice(2);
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

  out = await page.evaluate(
    async (interp, program, email) => {
      const hostNow = Date.now.bind(Date);
      const t0 = hostNow();
      const counts = {};
      const timeline = [];
      const bump = (k, extra) => {
        counts[k] = (counts[k] || 0) + 1;
        if (timeline.length < 200)
          timeline.push({ t: hostNow() - t0, k, ...(extra || {}) });
      };

      const wrapGet = (obj, key, label) => {
        try {
          let proto = obj;
          let d = Object.getOwnPropertyDescriptor(proto, key);
          while (!d && proto) {
            proto = Object.getPrototypeOf(proto);
            d = proto && Object.getOwnPropertyDescriptor(proto, key);
          }
          if (!d?.get) return;
          const g = d.get;
          Object.defineProperty(obj, key, {
            configurable: true,
            enumerable: true,
            get() {
              bump(label);
              return g.call(this);
            },
          });
        } catch {}
      };

      for (const k of [
        "devicePixelRatio",
        "innerWidth",
        "innerHeight",
        "outerWidth",
        "outerHeight",
        "screenX",
        "screenY",
        "screenLeft",
        "screenTop",
        "isSecureContext",
      ])
        wrapGet(window, k, "win." + k);
      for (const k of [
        "width",
        "height",
        "availWidth",
        "availHeight",
        "availLeft",
        "availTop",
        "colorDepth",
        "pixelDepth",
      ])
        wrapGet(screen, k, "screen." + k);
      for (const k of [
        "userAgent",
        "webdriver",
        "plugins",
        "languages",
        "hardwareConcurrency",
        "deviceMemory",
        "maxTouchPoints",
        "mimeTypes",
        "platform",
        "vendor",
      ])
        wrapGet(navigator, k, "nav." + k);

      try {
        const od = Date.now.bind(Date);
        Date.now = function () {
          bump("Date.now");
          return od();
        };
      } catch {}
      try {
        const om = Math.random.bind(Math);
        Math.random = function () {
          bump("Math.random");
          return om();
        };
      } catch {}
      try {
        const oce = document.createElement.bind(document);
        document.createElement = function (tag, ...a) {
          bump("create." + String(tag).toLowerCase());
          return oce(tag, ...a);
        };
      } catch {}
      try {
        const ost = setTimeout;
        window.setTimeout = function (fn, ms, ...a) {
          bump("st." + String(ms));
          return ost(fn, ms, ...a);
        };
      } catch {}
      try {
        const ojs = JSON.stringify.bind(JSON);
        JSON.stringify = function (v, ...a) {
          const s = ojs(v, ...a);
          if (s.startsWith("[9,") || s.includes("browserinfo") || s.includes("f.mt"))
            bump("json." + s.slice(0, 40));
          return s;
        };
      } catch {}

      // canvas/webgl
      try {
        const oget = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function (type, ...a) {
          bump("getContext." + type);
          return oget.call(this, type, ...a);
        };
      } catch {}

      if (!window.botguard?.a) eval(interp);
      const bg = window.botguard;
      const nLog = [];
      if (typeof bg.f === "function") {
        const of = bg.f.bind(bg);
        bg.f = function (...a) {
          bump("bg.f");
          if (typeof a[0] === "function") {
            const W = a[0];
            a[0] = function (q, n, ...rest) {
              nLog.push({
                t: hostNow() - t0,
                sample: Array.isArray(n)
                  ? n.slice(0, 8).map((x) =>
                      typeof x === "number" ? Math.round(x) : typeof x
                    )
                  : null,
              });
              bump("f.W", { nLen: Array.isArray(n) ? n.length : -1 });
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
      // call f early like chrome path may
      try {
        if (typeof bg.f === "function") bg.f(() => {});
      } catch {}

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
        }, 3000);
      });

      return {
        tok,
        counts,
        timeline: timeline.slice(0, 120),
        nLog,
        iframe: document.querySelectorAll("iframe").length,
        keys: Object.keys(bg || {}),
      };
    },
    pack.interpreter,
    pack.program,
    acc.email
  );

  let mi = null;
  if (out?.tok?.startsWith("!")) {
    const p = buildMi613eParams({
      email: acc.email,
      bgToken: out.tok,
      wiz,
    });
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
    mi = { status: res.status, ...assertMiAcceptsToken(await res.text()) };
  }
  out.r52 = r52(out.tok);
  out.mi = mi;
} finally {
  await browser.close();
}

writeFileSync(S + "/chrome_body_ops.json", JSON.stringify(out, null, 2));
console.log(
  JSON.stringify(
    {
      TL: out?.mi?.TL,
      r52: out?.r52,
      counts: out?.counts,
      nLog: out?.nLog,
      iframe: out?.iframe,
      timelineHead: out?.timeline?.slice(0, 40),
    },
    null,
    2
  )
);
