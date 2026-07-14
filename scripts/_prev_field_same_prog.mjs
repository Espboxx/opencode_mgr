/**
 * Same-program chrome vs jsdom: dump full field before 0x52 (prev block).
 * Residual: chrome prev~29, jsdom prev~50–57 after gBCR+f.W.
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
process.env.OPENCODE_BSC_BLANK_FAIL = "0";
process.env.BOTGUARD_COLLECT_MS = "6000";

function decode(tok) {
  if (!tok?.startsWith("!")) return null;
  let b = tok.slice(1).replace(/-/g, "+").replace(/_/g, "/");
  while (b.length % 4) b += "=";
  const buf = Buffer.from(b, "base64");
  for (let i = 85; i < 140 && i < buf.length - 8; i++) {
    if (buf[i] !== 0x52) continue;
    const next = buf.readUInt32BE(i + 1);
    if (next <= 0 || next > 4000) continue;
    const prev = buf.readUInt32BE(i - 4);
    if (prev <= 0 || prev > 500) continue;
    const fieldStart = i - 4 - prev;
    const field = buf.subarray(Math.max(0, fieldStart), i - 4);
    const payload = buf.subarray(i + 5, Math.min(i + 5 + next, buf.length));
    return {
      at: i,
      prev,
      next,
      hasAAAA: tok.includes("AAAA"),
      len: tok.length,
      bytes: buf.length,
      pre8: buf.subarray(i - 8, i).toString("hex"),
      fieldHex: field.toString("hex"),
      fieldLen: field.length,
      fieldTail: field[field.length - 1],
      // if ends with 0x02, head may be hash
      fieldHash: field.subarray(0, Math.max(0, field.length - 1)).toString("hex"),
      marker: payload.subarray(0, 6).toString("hex"),
      body: payload.subarray(6).toString("hex"),
      bodyLen: Math.max(0, payload.length - 6),
      midHex: buf.subarray(5, 48).toString("hex"),
      preRHex: buf.subarray(48, i).toString("hex"),
      preRLen: i - 48,
      headHex: buf.subarray(0, 48).toString("hex"),
      fullHex: buf.toString("hex"),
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
  OPENAUTH.authorizeBase + "pf" + Math.random().toString(36).slice(2);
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

// --- chrome cold full page ---
const browser = await puppeteer.launch({
  headless: "new",
  args: [
    "--disable-blink-features=AutomationControlled",
    "--proxy-server=http://127.0.0.1:7897",
  ],
});
let chromeTok = null;
let chromeN = null;
try {
  const page = await browser.newPage();
  await page.setUserAgent(CHROME_UA);
  await page.setViewport({ width: 1525, height: 904, deviceScaleFactor: 1.5 });
  const aurl =
    OPENAUTH.authorizeBase + "pfc" + Math.random().toString(36).slice(2);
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
  const cOut = await page.evaluate(
    async (interp, program, email) => {
      const nLog = [];
      const hostNow = Date.now.bind(Date);
      const t0 = hostNow();
      const codes = new Set([15, 29, 60, 64, 66, 82]);
      const ap = Array.prototype.push;
      Array.prototype.push = function (...args) {
        const r = ap.apply(this, args);
        try {
          if (args.length >= 1 && typeof args[0] === "number" && codes.has(args[0])) {
            if (nLog.length < 15)
              nLog.push({
                t: hostNow() - t0,
                code: args[0],
                sample: this.slice(0, 12).map((x) =>
                  typeof x === "number" ? Math.round(x * 1000) / 1000 : typeof x
                ),
              });
          }
        } catch {}
        return r;
      };
      if (!window.botguard?.a) eval(interp);
      const bg = window.botguard;
      // hook f
      if (typeof bg.f === "function") {
        const of = bg.f.bind(bg);
        bg.f = function (...a) {
          if (typeof a[0] === "function") {
            const W = a[0];
            a[0] = function (q, n, ...rest) {
              if (Array.isArray(n) && nLog.length < 20)
                nLog.push({
                  t: hostNow() - t0,
                  via: "f.W",
                  sample: n.slice(0, 12).map((x) =>
                    typeof x === "number" ? Math.round(x * 1000) / 1000 : typeof x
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
        }, 5500);
      });
      return { tok, nLog };
    },
    pack.interpreter,
    pack.program,
    acc.email
  );
  chromeTok = cOut?.tok;
  chromeN = cOut?.nLog;
} finally {
  await browser.close().catch(() => {});
}

// --- jsdom shipped (interpreter + gstatic A/B) ---
const jsdomRows = [];
for (const g of [false, true]) {
  process.env.OPENCODE_MINT_GSTATIC = g ? "1" : "0";
  const mint = await mintBotguardToken({
    ...pack,
    pageUrl,
    email: acc.email,
    html,
    cookie: jar.header(pageUrl),
  });
  const accept = await mi(jar, mint.token, wiz, pageUrl);
  const d = decode(mint.token);
  jsdomRows.push({
    mode: g ? "gstatic" : "interpreter",
    loadVia: mint.loadVia,
    mi: accept,
    r52: d && {
      prev: d.prev,
      next: d.next,
      hasAAAA: d.hasAAAA,
      len: d.len,
      fieldLen: d.fieldLen,
      fieldHex: d.fieldHex,
      fieldHash: d.fieldHash,
      fieldTail: d.fieldTail,
      marker: d.marker,
      bodyLen: d.bodyLen,
      body: d.body,
      midHex: d.midHex,
      preRHex: d.preRHex,
      preRLen: d.preRLen,
      headHex: d.headHex,
    },
  });
  if (accept.TL) {
    writeFileSync(
      S + "/mint-accept.json",
      JSON.stringify(
        {
          engine: "jsdom",
          TL: true,
          uicd: false,
          via: "prev_field_same_prog:" + (g ? "gstatic" : "interp"),
          r52: d,
          ts: Date.now(),
        },
        null,
        2
      )
    );
  }
}

const cDec = decode(chromeTok);
const cMi = await mi(jar, chromeTok, wiz, pageUrl);
const out = {
  prefix: pack.program.slice(0, 4),
  programLen: pack.program.length,
  chrome: {
    mi: cMi,
    nLog: chromeN,
    r52: cDec && {
      prev: cDec.prev,
      next: cDec.next,
      hasAAAA: cDec.hasAAAA,
      len: cDec.len,
      fieldLen: cDec.fieldLen,
      fieldHex: cDec.fieldHex,
      fieldHash: cDec.fieldHash,
      fieldTail: cDec.fieldTail,
      marker: cDec.marker,
      bodyLen: cDec.bodyLen,
      body: cDec.body,
      midHex: cDec.midHex,
      preRHex: cDec.preRHex,
      preRLen: cDec.preRLen,
      headHex: cDec.headHex,
    },
  },
  jsdom: jsdomRows,
  sharedMid:
    cDec?.midHex &&
    jsdomRows.some((j) => j.r52?.midHex === cDec.midHex),
};
writeFileSync(S + "/prev_field_same_prog.json", JSON.stringify(out, null, 2));
if (cDec) writeFileSync(S + "/chrome_prev_field.hex", cDec.fieldHex);
if (jsdomRows[0]?.r52)
  writeFileSync(S + "/jsdom_prev_field.hex", jsdomRows[0].r52.fieldHex);

console.log(
  JSON.stringify(
    {
      prefix: out.prefix,
      sharedMid: out.sharedMid,
      chrome: {
        TL: cMi?.TL,
        prev: cDec?.prev,
        next: cDec?.next,
        fieldLen: cDec?.fieldLen,
        fieldTail: cDec?.fieldTail,
        fieldHash: cDec?.fieldHash?.slice(0, 40),
        bodyLen: cDec?.bodyLen,
        marker: cDec?.marker,
        nLog: chromeN,
      },
      jsdom: jsdomRows.map((j) => ({
        mode: j.mode,
        TL: j.mi?.TL,
        uicd: j.mi?.uicd,
        prev: j.r52?.prev,
        next: j.r52?.next,
        fieldLen: j.r52?.fieldLen,
        fieldTail: j.r52?.fieldTail,
        fieldHash: j.r52?.fieldHash?.slice(0, 40),
        bodyLen: j.r52?.bodyLen,
        marker: j.r52?.marker,
        midEq: j.r52?.midHex === cDec?.midHex,
      })),
    },
    null,
    2
  )
);
process.exit(jsdomRows.some((j) => j.mi?.TL) ? 0 : 3);
