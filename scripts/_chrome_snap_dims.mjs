/**
 * Chrome cold mint: log createElement tag + gBCR/offset + text during snap.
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
    };
  }
  return null;
}

const jar = new CookieJar();
const auth =
  OPENAUTH.authorizeBase + "cd" + Math.random().toString(36).slice(2);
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
    OPENAUTH.authorizeBase + "cdc" + Math.random().toString(36).slice(2);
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
      let inSnap = false;
      const dims = [];
      const gBCR = [];
      const logDim = (tag, el) => {
        try {
          const r = el.getBoundingClientRect();
          const cs = getComputedStyle(el);
          dims.push({
            t: hostNow() - t0,
            inSnap,
            tag,
            text: String(el.textContent || "").slice(0, 40),
            textLen: (el.textContent || "").length,
            wAttr: el.width,
            hAttr: el.height,
            ow: el.offsetWidth,
            oh: el.offsetHeight,
            cw: el.clientWidth,
            ch: el.clientHeight,
            gbcr: [r.width, r.height],
            font: cs.font?.slice?.(0, 50) || cs.fontSize + " " + cs.fontFamily,
            display: cs.display,
            visibility: cs.visibility,
            pos: cs.position,
            videoW: el.videoWidth,
            videoH: el.videoHeight,
          });
        } catch (e) {
          dims.push({ t: hostNow() - t0, tag, err: String(e.message) });
        }
      };

      const oce = document.createElement.bind(document);
      document.createElement = function (tag, ...a) {
        const el = oce(tag, ...a);
        const tn = String(tag).toLowerCase();
        if (["canvas", "span", "a", "audio", "video", "iframe"].includes(tn)) {
          // poll after BG mutates
          const tick = () => logDim(tn, el);
          queueMicrotask(tick);
          setTimeout(tick, 0);
          setTimeout(tick, 5);
        }
        return el;
      };

      // hook gBCR on Element
      const og = Element.prototype.getBoundingClientRect;
      Element.prototype.getBoundingClientRect = function () {
        const r = og.call(this);
        if (inSnap && gBCR.length < 40) {
          try {
            gBCR.push({
              t: hostNow() - t0,
              tag: this.tagName,
              text: String(this.textContent || "").slice(0, 40),
              w: r.width,
              h: r.height,
              font: this.style?.font || this.style?.fontSize,
              fontFamily: this.style?.fontFamily,
            });
          } catch {}
        }
        return r;
      };

      if (!window.botguard?.a) eval(interp);
      const bg = window.botguard;
      try {
        if (typeof bg.f === "function") bg.f(() => {});
      } catch {}
      const el = document.querySelector("#identifierId");
      if (el) {
        el.value = email;
        el.setAttribute("data-initial-value", email);
      }
      const empty = [() => {}, () => {}, () => {}, () => {}];
      // empty element defaults before mint
      const defaults = {};
      for (const tag of ["a", "span", "canvas", "audio", "video", "iframe"]) {
        const e = oce(tag);
        document.body.appendChild(e);
        const r = e.getBoundingClientRect();
        defaults[tag] = {
          ow: e.offsetWidth,
          oh: e.offsetHeight,
          gbcr: [r.width, r.height],
          w: e.width,
          h: e.height,
          videoW: e.videoWidth,
          videoH: e.videoHeight,
        };
        e.remove();
      }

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
            inSnap = true;
            snap(
              (t2) => {
                inSnap = false;
                clearTimeout(t);
                resolve(String(t2));
              },
              [null, null, null, null]
            );
          } else {
            clearTimeout(t);
            resolve(null);
          }
        }, 3200);
      });

      return {
        tok,
        defaults,
        dims: dims.filter((d) => d.inSnap || d.t > 3000).slice(0, 60),
        gBCR: gBCR.slice(0, 40),
        allDimsN: dims.length,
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

writeFileSync(S + "/chrome_snap_dims.json", JSON.stringify(out, null, 2));
console.log(
  JSON.stringify(
    {
      TL: out?.mi?.TL,
      r52: out?.r52,
      defaults: out?.defaults,
      snapDims: out?.dims,
      gBCR: out?.gBCR,
    },
    null,
    2
  )
);
