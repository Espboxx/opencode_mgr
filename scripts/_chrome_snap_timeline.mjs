/**
 * Chrome cold: sample asyncSnap every 50ms 100-800ms; log bodyLen + creates.
 * Research only — prove whether chrome has intermediate bodyLen 28-40.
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
      body: p.subarray(6).toString("hex").slice(0, 48),
      marker: p.subarray(0, 6).toString("hex"),
      AAAA: tok.includes("AAAA"),
      len: tok.length,
    };
  }
  return null;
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
let out = null;
try {
  const page = await browser.newPage();
  await page.setUserAgent(CHROME_UA);
  await page.setViewport({ width: 1525, height: 904, deviceScaleFactor: 1.5 });
  const aurl =
    OPENAUTH.authorizeBase + "ctc" + Math.random().toString(36).slice(2);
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
      const creates = [];
      const oce = document.createElement.bind(document);
      document.createElement = function (tag, ...a) {
        const el = oce(tag, ...a);
        creates.push({ t: hostNow() - t0, tag: String(tag).toLowerCase() });
        return el;
      };

      if (!window.botguard?.a) eval(interp);
      const bg = window.botguard;
      const nLog = [];
      if (typeof bg.f === "function") {
        const of = bg.f.bind(bg);
        bg.f = function (...a) {
          if (typeof a[0] === "function") {
            const W = a[0];
            a[0] = function (q, n, ...rest) {
              if (Array.isArray(n))
                nLog.push({
                  t: hostNow() - t0,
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
      try {
        if (typeof bg.f === "function") bg.f(() => {});
      } catch {}

      const empty = [() => {}, () => {}, () => {}, () => {}];
      let asyncSnap = null;
      bg.a(
        program,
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

      const samples = [];
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      await sleep(100);
      for (let ms = 100; ms <= 800; ms += 40) {
        const t = hostNow() - t0;
        const c0 = creates.length;
        let tok = null;
        if (typeof asyncSnap === "function") {
          await new Promise((resolve) => {
            const to = setTimeout(resolve, 50);
            try {
              asyncSnap((s) => {
                if (typeof s === "string" && s.startsWith("!")) tok = s;
                clearTimeout(to);
                resolve();
              }, [null, null, null, null]);
            } catch {
              clearTimeout(to);
              resolve();
            }
          });
        }
        samples.push({
          t,
          tok,
          creates: creates.slice(c0).map((c) => c.tag),
        });
        await sleep(40);
      }
      // also late 3200
      await sleep(3200 - 800);
      {
        const t = hostNow() - t0;
        const c0 = creates.length;
        let tok = null;
        if (typeof asyncSnap === "function") {
          await new Promise((resolve) => {
            const to = setTimeout(resolve, 200);
            try {
              asyncSnap((s) => {
                if (typeof s === "string" && s.startsWith("!")) tok = s;
                clearTimeout(to);
                resolve();
              }, [null, null, null, null]);
            } catch {
              clearTimeout(to);
              resolve();
            }
          });
        }
        samples.push({ t, tok, creates: creates.slice(c0).map((c) => c.tag) });
      }
      return { samples, nLog, createsAll: creates.slice(0, 40) };
    },
    pack.interpreter,
    pack.program,
    acc.email
  );

  // decode r52 outside
  const timeline = (out.samples || []).map((s) => ({
    t: s.t,
    creates: s.creates,
    r52: r52(s.tok),
  }));
  let best = null;
  for (const s of timeline) {
    if (!s.r52) continue;
    const score =
      Math.abs((s.r52.bodyLen || 0) - 32) +
      Math.abs((s.r52.prev || 99) - 30) +
      (s.r52.AAAA ? 0 : 40);
    if (!best || score < best._s) best = { ...s, _s: score };
  }
  let mi = null;
  if (best?.r52 && out.samples) {
    const tok = out.samples.find((x) => x.t === best.t)?.tok;
    if (tok) {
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
      mi = { status: res.status, ...assertMiAcceptsToken(await res.text()) };
    }
  }
  out = {
    timeline: timeline.map((s) => ({
      t: s.t,
      creates: s.creates,
      bodyLen: s.r52?.bodyLen,
      prev: s.r52?.prev,
      next: s.r52?.next,
      AAAA: s.r52?.AAAA,
      marker: s.r52?.marker,
    })),
    nLog: out.nLog,
    createsAll: out.createsAll,
    best: best && {
      t: best.t,
      bodyLen: best.r52?.bodyLen,
      prev: best.r52?.prev,
      next: best.r52?.next,
      AAAA: best.r52?.AAAA,
    },
    mi,
  };
} finally {
  await browser.close();
}

writeFileSync(S + "/chrome_snap_timeline.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
