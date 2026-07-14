/**
 * Capture chrome cold mint TL token full r52 body + host counts.
 * Goal: target bodyLen/structure for jsdom parity (not synthetic inject).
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

function r52full(tok) {
  if (!tok?.startsWith("!")) return null;
  let b = tok.slice(1).replace(/-/g, "+").replace(/_/g, "/");
  while (b.length % 4) b += "=";
  const buf = Buffer.from(b, "base64");
  for (let i = 85; i < 140 && i < buf.length - 8; i++) {
    if (buf[i] !== 0x52) continue;
    const next = buf.readUInt32BE(i + 1);
    if (next <= 0 || next > 4000) continue;
    const payload = buf.subarray(i + 5, Math.min(i + 5 + next, buf.length));
    return {
      at: i,
      prev: buf.readUInt32BE(i - 4),
      next,
      hasAAAA: tok.includes("AAAA"),
      len: tok.length,
      bytes: buf.length,
      marker: payload.subarray(0, 6).toString("hex"),
      body: payload.subarray(6).toString("hex"),
      bodyLen: Math.max(0, payload.length - 6),
      midHex: buf.subarray(5, 48).toString("hex"),
      preRHex: buf.subarray(48, i).toString("hex"),
      headHex: buf.subarray(0, 48).toString("hex"),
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
  OPENAUTH.authorizeBase + "ct" + Math.random().toString(36).slice(2);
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

const attempts = [];
try {
  for (let attempt = 0; attempt < 4; attempt++) {
    const page = await browser.newPage();
    await page.setUserAgent(CHROME_UA);
    await page.setViewport({
      width: 1525,
      height: 904,
      deviceScaleFactor: 1.5,
    });
    const aurl =
      OPENAUTH.authorizeBase + "ct" + attempt + Math.random().toString(36).slice(2);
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
      await new Promise((r) => setTimeout(r, 300));
    }

    const out = await page.evaluate(
      async (interp, program, email) => {
        const log = {
          dateNow: 0,
          dpr: 0,
          plugins: 0,
          ua: 0,
          json: [],
          st: [],
          nLog: [],
        };
        const hostNow = Date.now.bind(Date);
        const t0 = hostNow();
        const oNow = Date.now.bind(Date);
        Date.now = function () {
          log.dateNow++;
          return oNow();
        };
        const ojs = JSON.stringify.bind(JSON);
        JSON.stringify = function (v, ...a) {
          const s = ojs(v, ...a);
          if (s.length > 40 && log.json.length < 12)
            log.json.push({
              len: s.length,
              head: s.slice(0, 100),
              layout: s.startsWith("[9,"),
            });
          return s;
        };
        const ost = setTimeout;
        // don't wrap setTimeout deeply - just note
        try {
          const dd = Object.getOwnPropertyDescriptor(window, "devicePixelRatio");
          if (dd?.get) {
            Object.defineProperty(window, "devicePixelRatio", {
              configurable: true,
              get() {
                log.dpr++;
                return dd.get.call(this);
              },
            });
          }
        } catch {}
        try {
          const nav = navigator;
          const proto = Object.getPrototypeOf(nav);
          for (const k of ["plugins", "userAgent"]) {
            const d =
              Object.getOwnPropertyDescriptor(proto, k) ||
              Object.getOwnPropertyDescriptor(nav, k);
            if (d?.get) {
              Object.defineProperty(proto, k, {
                configurable: true,
                enumerable: true,
                get() {
                  if (k === "plugins") log.plugins++;
                  else log.ua++;
                  return d.get.call(this);
                },
              });
            }
          }
        } catch {}

        // use page botguard if ready; re-eval program always for same pack
        if (!window.botguard?.a) eval(interp);
        const bg = window.botguard;
        if (typeof bg.f === "function") {
          const of = bg.f.bind(bg);
          bg.f = function (...a) {
            if (typeof a[0] === "function") {
              const W = a[0];
              a[0] = function (q, n, ...rest) {
                if (Array.isArray(n) && log.nLog.length < 10)
                  log.nLog.push({
                    t: hostNow() - t0,
                    sample: n.slice(0, 12).map((x) =>
                      typeof x === "number"
                        ? Math.round(x * 1000) / 1000
                        : typeof x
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
          try {
            if (typeof bg.f === "function") bg.f(() => {});
          } catch {}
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
          }, 5500);
        });
        return {
          tok,
          log,
          outer: [outerWidth, outerHeight, innerWidth, innerHeight],
          dpr: devicePixelRatio,
          screen: [
            screen.width,
            screen.height,
            screen.availWidth,
            screen.availHeight,
          ],
          keys: Object.keys(bg || {}),
        };
      },
      pack.interpreter,
      pack.program,
      acc.email
    );

    const accept = await mi(jar, out.tok, wiz, pageUrl);
    const r52 = r52full(out.tok);
    const row = {
      attempt,
      mi: accept,
      r52,
      log: out.log,
      outer: out.outer,
      dpr: out.dpr,
      screen: out.screen,
      keys: out.keys,
      tokenHead: out.tok?.slice?.(0, 40),
    };
    attempts.push(row);
    console.log(
      JSON.stringify({
        attempt,
        TL: accept.TL,
        uicd: accept.uicd,
        prev: r52?.prev,
        next: r52?.next,
        bodyLen: r52?.bodyLen,
        AAAA: r52?.hasAAAA,
        dateNow: out.log?.dateNow,
        dprN: out.log?.dpr,
        plugins: out.log?.plugins,
        ua: out.log?.ua,
        jsonN: out.log?.json?.length,
        layouts: out.log?.json?.filter((j) => j.layout)?.length,
        nLog: out.log?.nLog,
      })
    );
    if (accept.TL && r52) {
      writeFileSync(S + "/chrome_tl_token.txt", out.tok);
      writeFileSync(S + "/chrome_tl_body.hex", r52.body);
      writeFileSync(S + "/chrome_tl_payload.hex", r52.marker + r52.body);
      break;
    }
    await page.close().catch(() => {});
  }
} finally {
  await browser.close().catch(() => {});
}

const out = {
  prefix: pack.program.slice(0, 4),
  programLen: pack.program.length,
  attempts,
  tlN: attempts.filter((a) => a.mi?.TL).length,
};
writeFileSync(S + "/chrome_tl_body_capture.json", JSON.stringify(out, null, 2));
console.log(
  JSON.stringify(
    {
      tlN: out.tlN,
      best: attempts
        .filter((a) => a.r52)
        .map((a) => ({
          TL: a.mi?.TL,
          prev: a.r52.prev,
          next: a.r52.next,
          bodyLen: a.r52.bodyLen,
          body: a.r52.body,
          dateNow: a.log?.dateNow,
          json: a.log?.json,
          nLog: a.log?.nLog,
        })),
    },
    null,
    2
  )
);
process.exit(out.tlN > 0 ? 0 : 3);
