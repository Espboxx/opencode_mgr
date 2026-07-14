/**
 * Same program: jsdom vs chrome cold.
 * Extract 0x52 block payload after header; correlate with canvas/audio digests.
 * After Date.now path + independent perf.now.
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
import { OPENAUTH, RPC, CHROME_UA } from "../src/env.js";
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

function r52block(tok) {
  const buf = decodeBang(tok);
  if (!buf) return null;
  for (let i = 85; i < 130 && i < buf.length - 12; i++) {
    if (buf[i] === 0x52) {
      const prev = buf.readUInt32BE(i - 4);
      const next = buf.readUInt32BE(i + 1);
      // payload after 52 + 4byte next + optional marker 6801077e004b
      const payloadStart = i + 1 + 4;
      const marker = buf.subarray(payloadStart, payloadStart + 6).toString("hex");
      const bodyStart = marker.startsWith("680107")
        ? payloadStart + 6
        : payloadStart;
      const bodyLen = Math.min(64, buf.length - bodyStart);
      return {
        at: i,
        prev,
        next,
        hasAAAA: tok.includes("AAAA"),
        len: tok.length,
        bytes: buf.length,
        marker,
        bodyHex: buf.subarray(bodyStart, bodyStart + bodyLen).toString("hex"),
        // full from 52 to +80
        fullHex: buf.subarray(i - 4, Math.min(i + 80, buf.length)).toString("hex"),
        headHex: buf.subarray(0, 48).toString("hex"),
        // shared program-derived region often at 5..40
        midHex: buf.subarray(5, 48).toString("hex"),
      };
    }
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

const jar = new CookieJar();
const authUrl =
  OPENAUTH.authorizeBase + "rp" + Math.random().toString(36).slice(2);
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

process.env.BOTGUARD_COLLECT_MS = "4500";
let hostHits = 0;
const rn = Date.now.bind(Date);
Date.now = function () {
  hostHits++;
  return rn();
};
const jMint = await mintBotguardToken({
  ...pack,
  pageUrl,
  email: acc.email,
  html,
  cookie: jar.header(pageUrl),
});
Date.now = rn;
const jTok = jMint.token;
const jMi = await mi(jar, jTok, wiz, pageUrl);
const jR = r52block(jTok);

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
  // match live headed metrics when possible
  await page.setViewport({ width: 1525, height: 904, deviceScaleFactor: 1.5 });
  const aurl =
    OPENAUTH.authorizeBase + "rpc" + Math.random().toString(36).slice(2);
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
      try {
        delete window.botguard;
      } catch {
        window.botguard = undefined;
      }
      const dig = { canvas: [], gl: null, dateNow: 0 };
      const OD = Date.now;
      Date.now = function () {
        dig.dateNow++;
        return OD();
      };
      const HP = HTMLCanvasElement.prototype;
      const ogc = HP.getContext;
      HP.getContext = function (type, ...a) {
        const ctx = ogc.call(this, type, ...a);
        if (ctx && /2d/i.test(String(type))) {
          const otd = this.toDataURL.bind(this);
          this.toDataURL = function (...x) {
            const u = otd(...x);
            dig.canvas.push({
              w: this.width,
              h: this.height,
              len: u.length,
              sum: [...u].reduce((s, c) => s + c.charCodeAt(0), 0),
              head: u.slice(0, 40),
            });
            return u;
          };
        }
        if (ctx && /webgl/i.test(String(type))) {
          const dbg = ctx.getExtension("WEBGL_debug_renderer_info");
          dig.gl = {
            uVendor: dbg
              ? ctx.getParameter(dbg.UNMASKED_VENDOR_WEBGL)
              : null,
            uRenderer: dbg
              ? ctx.getParameter(dbg.UNMASKED_RENDERER_WEBGL)
              : null,
          };
        }
        return ctx;
      };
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
      return {
        tok,
        dig,
        keys: Object.keys(bg),
        dpr: devicePixelRatio,
        outer: [outerWidth, outerHeight, innerWidth, innerHeight],
      };
    },
    pack.interpreter,
    pack.program,
    acc.email
  );
} finally {
  await browser.close().catch(() => {});
}

const cTok = cOut?.tok;
const cMi = await mi(jar, cTok, wiz, pageUrl);
const cR = r52block(cTok);

const out = {
  programHead: pack.program.slice(0, 40),
  prefix: pack.program.slice(0, 4),
  programLen: pack.program.length,
  jsdom: {
    r52: jR,
    mi: jMi,
    hostDateNowHits: hostHits,
    bang: !!jTok?.startsWith("!"),
  },
  chrome: {
    r52: cR,
    mi: cMi,
    dig: cOut?.dig,
    keys: cOut?.keys,
    dpr: cOut?.dpr,
    outer: cOut?.outer,
    bang: !!cTok?.startsWith("!"),
  },
  sharedMid:
    jR?.midHex && cR?.midHex
      ? jR.midHex === cR.midHex
      : null,
  bodyEqual:
    jR?.bodyHex && cR?.bodyHex ? jR.bodyHex === cR.bodyHex : null,
};
writeFileSync(S + "/r52_payload_probe.json", JSON.stringify(out, null, 2));

// honest mint-accept from jsdom
writeFileSync(
  S + "/mint-accept.json",
  JSON.stringify(
    {
      engine: "jsdom",
      bang: !!jTok?.startsWith("!"),
      tokenLen: jTok?.length,
      hasAAAA: String(jTok || "").includes("AAAA"),
      r52: jR && {
        prev: jR.prev,
        next: jR.next,
        hasAAAA: jR.hasAAAA,
      },
      hostDateNowHits: hostHits,
      ...jMi,
      miStatus: jMi?.status,
      via: "r52_payload_probe",
      programPrefix: pack.program.slice(0, 4),
      ts: Date.now(),
    },
    null,
    2
  )
);
console.log(JSON.stringify(out, null, 2));
process.exit(jMi?.TL ? 0 : 3);
