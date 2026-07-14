/**
 * Reverse _.x.Fe / layout[5][3] flag on live chrome mint path.
 * Instrument host getters around real JSON.stringify of layout [9,...].
 * Research only — chrome allowed for residual isolation.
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
  OPENAUTH.authorizeBase + "fe" + Math.random().toString(36).slice(2);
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
    OPENAUTH.authorizeBase + "fec" + Math.random().toString(36).slice(2);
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
      const layouts = [];
      const reads = [];
      const windowKeys = [
        "outerWidth",
        "outerHeight",
        "innerWidth",
        "innerHeight",
        "devicePixelRatio",
        "screenX",
        "screenY",
        "screenLeft",
        "screenTop",
        "pageXOffset",
        "pageYOffset",
        "scrollX",
        "scrollY",
        "isSecureContext",
        "closed",
        "opener",
        "frameElement",
        "length",
        "name",
        "status",
        "toolbar",
        "menubar",
        "locationbar",
        "personalbar",
        "scrollbars",
        "statusbar",
      ];
      const screenKeys = [
        "width",
        "height",
        "availWidth",
        "availHeight",
        "availLeft",
        "availTop",
        "colorDepth",
        "pixelDepth",
        "orientation",
      ];
      const navKeys = [
        "userAgent",
        "webdriver",
        "plugins",
        "languages",
        "hardwareConcurrency",
        "deviceMemory",
        "maxTouchPoints",
        "cookieEnabled",
        "doNotTrack",
        "onLine",
        "pdfViewerEnabled",
        "vendor",
        "platform",
      ];

      function wrapGet(obj, key, label) {
        try {
          const d = Object.getOwnPropertyDescriptor(obj, key);
          if (!d) {
            // try prototype
            let p = Object.getPrototypeOf(obj);
            while (p && !Object.getOwnPropertyDescriptor(p, key))
              p = Object.getPrototypeOf(p);
            const pd = p && Object.getOwnPropertyDescriptor(p, key);
            if (!pd?.get && !("value" in (pd || {}))) return;
            const baseGet = pd.get
              ? pd.get.bind(obj)
              : () => pd.value;
            Object.defineProperty(obj, key, {
              configurable: true,
              enumerable: true,
              get() {
                const v = baseGet();
                if (reads.length < 400) {
                  reads.push({
                    t: hostNow() - t0,
                    k: label,
                    v:
                      v && typeof v === "object"
                        ? v.visible !== undefined
                          ? { visible: v.visible }
                          : String(v).slice(0, 40)
                        : v,
                  });
                }
                return v;
              },
            });
            return;
          }
          if (d.get) {
            const g = d.get.bind(obj);
            Object.defineProperty(obj, key, {
              configurable: true,
              enumerable: d.enumerable,
              get() {
                const v = g();
                if (reads.length < 400) {
                  reads.push({
                    t: hostNow() - t0,
                    k: label,
                    v:
                      v && typeof v === "object"
                        ? v.visible !== undefined
                          ? { visible: v.visible }
                          : String(v).slice(0, 40)
                        : v,
                  });
                }
                return v;
              },
            });
          }
        } catch {
          /* ignore */
        }
      }

      for (const k of windowKeys) wrapGet(window, k, "win." + k);
      for (const k of screenKeys) wrapGet(screen, k, "screen." + k);
      for (const k of navKeys) wrapGet(navigator, k, "nav." + k);
      try {
        wrapGet(document, "hasFocus", "doc.hasFocus");
        const ohf = document.hasFocus.bind(document);
        document.hasFocus = function () {
          const v = ohf();
          if (reads.length < 400)
            reads.push({ t: hostNow() - t0, k: "doc.hasFocus()", v });
          return v;
        };
      } catch {
        /* ignore */
      }
      // BarProp .visible
      for (const bar of [
        "menubar",
        "toolbar",
        "locationbar",
        "personalbar",
        "scrollbars",
        "statusbar",
      ]) {
        try {
          const b = window[bar];
          if (b) wrapGet(b, "visible", bar + ".visible");
        } catch {
          /* ignore */
        }
      }

      const ojs = JSON.stringify.bind(JSON);
      JSON.stringify = function (v, ...a) {
        const s = ojs(v, ...a);
        if (s.startsWith("[9,") && layouts.length < 8) {
          let stack = "";
          try {
            throw new Error("L");
          } catch (e) {
            stack = String(e.stack || "")
              .split("\n")
              .slice(1, 12)
              .map((x) => x.trim());
          }
          // snapshot host values at emit
          const snap = {
            outer: [window.outerWidth, window.outerHeight],
            inner: [window.innerWidth, window.innerHeight],
            dpr: window.devicePixelRatio,
            screenXY: [window.screenX, window.screenY],
            screenLT: [window.screenLeft, window.screenTop],
            bars: {
              menu: window.menubar?.visible,
              tool: window.toolbar?.visible,
              loc: window.locationbar?.visible,
              per: window.personalbar?.visible,
              scr: window.scrollbars?.visible,
              sta: window.statusbar?.visible,
            },
            hasFocus: document.hasFocus?.(),
            chrome: !!window.chrome,
            webdriver: navigator.webdriver,
            screen: {
              w: screen.width,
              h: screen.height,
              aw: screen.availWidth,
              ah: screen.availHeight,
              al: screen.availLeft,
              at: screen.availTop,
            },
            closed: window.closed,
            opener: !!window.opener,
            frameElement: window.frameElement,
            length: window.length,
          };
          const m = s.match(/\[1,1,null,(\d+)\]/);
          layouts.push({
            t: hostNow() - t0,
            s: s.slice(0, 100),
            flag: m ? Number(m[1]) : null,
            stack,
            snap,
            readsSince: reads.length,
          });
        }
        return s;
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
        const poll = () => {
          try {
            if (typeof snap === "function") {
              const t0 = snap();
              if (typeof t0 === "string" && t0.startsWith("!")) {
                clearTimeout(t);
                resolve(t0);
                return;
              }
            }
            if (typeof bg.bg === "function") {
              /* ignore */
            }
          } catch {}
          setTimeout(poll, 200);
        };
        setTimeout(poll, 800);
      });

      // also try to read Fe source if present
      let feSrc = null;
      try {
        if (typeof _?.x?.Fe === "function") feSrc = String(_.x.Fe).slice(0, 500);
        else if (typeof _?.x?.prototype?.Fe === "function")
          feSrc = String(_.x.prototype.Fe).slice(0, 500);
      } catch {}

      // summarize reads around layout times
      const layoutTs = layouts.map((l) => l.t);
      const nearReads = [];
      for (const L of layouts) {
        const around = reads.filter(
          (r) => r.t >= L.t - 50 && r.t <= L.t + 20
        );
        nearReads.push({ t: L.t, flag: L.flag, around: around.slice(0, 80) });
      }

      // count keys
      const counts = {};
      for (const r of reads) counts[r.k] = (counts[r.k] || 0) + 1;

      return {
        tokLen: tok?.length || 0,
        AAAA: !!(tok && tok.includes("AAAA")),
        bang: !!(tok && tok.startsWith("!")),
        tok: tok || null,
        layouts,
        nearReads,
        counts,
        feSrc,
        readsSample: reads.slice(0, 60),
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

writeFileSync(S + "/fe_flag_reverse.json", JSON.stringify(out, null, 2));
console.log(
  JSON.stringify(
    {
      bang: out?.bang,
      AAAA: out?.AAAA,
      layouts: out?.layouts?.map((l) => ({
        t: l.t,
        flag: l.flag,
        s: l.s,
        snap: l.snap,
      })),
      nearReads: out?.nearReads,
      counts: out?.counts,
      r52: out?.r52,
      mi: out?.mi,
      feSrc: out?.feSrc,
    },
    null,
    2
  )
);
