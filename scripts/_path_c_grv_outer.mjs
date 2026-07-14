/**
 * Path-C: getRandomValues counts + jsdom outer 1898x1058 (size-good) vs chrome cold.
 * Same undici program+jar. Research residual after surface parity.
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
  "C:/Users/93715/AppData/Local/Temp/grok-goal-9fa9d0f211cd/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());

function r52(tok) {
  if (!tok?.startsWith("!")) return null;
  let b = tok.slice(1).replace(/-/g, "+").replace(/_/g, "/");
  while (b.length % 4) b += "=";
  const buf = Buffer.from(b, "base64");
  for (let i = 85; i < 130 && i < buf.length - 8; i++) {
    if (buf[i] === 0x52)
      return {
        next: buf.readUInt32BE(i + 1),
        prev: buf.readUInt32BE(i - 4),
        hasAAAA: tok.includes("AAAA"),
        len: tok.length,
        bodyHex: buf.subarray(i + 5, i + 45).toString("hex"),
        midHex: buf.subarray(5, 48).toString("hex"),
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
const authUrl =
  OPENAUTH.authorizeBase + "go" + Math.random().toString(36).slice(2);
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

// ---- chrome cold ----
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
  await page.setViewport({ width: 1525, height: 904, deviceScaleFactor: 1.5 });
  const aurl =
    OPENAUTH.authorizeBase + "goc" + Math.random().toString(36).slice(2);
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
      let dateNow = 0;
      let perfNow = 0;
      let grv = 0;
      let grvBytes = 0;
      const OD = Date.now.bind(Date);
      Date.now = function now() {
        dateNow++;
        return OD();
      };
      try {
        const op = performance.now.bind(performance);
        performance.now = function now() {
          perfNow++;
          return op();
        };
      } catch {}
      try {
        const og = crypto.getRandomValues.bind(crypto);
        crypto.getRandomValues = function (a) {
          grv++;
          grvBytes += a?.byteLength || a?.length || 0;
          return og(a);
        };
      } catch {}
      try {
        delete window.botguard;
      } catch {
        window.botguard = undefined;
      }
      eval(interp);
      const bg = window.botguard;
      if (!bg?.a) return { err: "no a" };
      const el = document.querySelector("#identifierId");
      if (el) {
        el.value = email;
        el.setAttribute("data-initial-value", email);
      }
      dateNow = 0;
      perfNow = 0;
      grv = 0;
      grvBytes = 0;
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
        }, 5500);
      });
      return {
        tok,
        keys: Object.keys(bg),
        dateNow,
        perfNow,
        grv,
        grvBytes,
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

async function mintJsdom(label, outer) {
  const shell = html.replace(
    /<script\b([^>]*)\bsrc\s*=\s*(["'])([^"']*)\2([^>]*)>\s*<\/script>/gi,
    (full, pre, q, src, post) => {
      const attrs = String(pre) + String(post);
      if (/\bid\s*=\s*["']base-js["']/i.test(attrs)) return full;
      return "";
    }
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
  Object.defineProperty(w, "outerWidth", {
    configurable: true,
    get: () => outer[0],
  });
  Object.defineProperty(w, "outerHeight", {
    configurable: true,
    get: () => outer[1],
  });
  Object.defineProperty(w, "innerWidth", {
    configurable: true,
    get: () => outer[2],
  });
  Object.defineProperty(w, "innerHeight", {
    configurable: true,
    get: () => outer[3],
  });
  try {
    Object.defineProperty(w.screen, "availHeight", {
      configurable: true,
      get: () => 1440,
    });
  } catch {}

  let dateNow = 0;
  let perfNow = 0;
  let grv = 0;
  let grvBytes = 0;
  const OD = w.Date.now.bind(w.Date);
  w.Date.now = function now() {
    dateNow++;
    return OD();
  };
  try {
    const op = w.performance.now.bind(w.performance);
    w.performance.now = function now() {
      perfNow++;
      return op();
    };
  } catch {}
  try {
    const og = w.crypto.getRandomValues.bind(w.crypto);
    w.crypto.getRandomValues = function (a) {
      grv++;
      grvBytes += a?.byteLength || a?.length || 0;
      return og(a);
    };
  } catch {}

  w.eval(pack.interpreter);
  const bg = w.botguard;
  let el = w.document.querySelector("#identifierId");
  if (!el) {
    el = w.document.createElement("input");
    el.id = "identifierId";
    el.type = "text";
    w.document.body.appendChild(el);
  }
  el.value = acc.email;
  el.setAttribute("data-initial-value", acc.email);
  dateNow = 0;
  perfNow = 0;
  grv = 0;
  grvBytes = 0;
  const emptyFns = [() => {}, () => {}, () => {}, () => {}];
  const tok = await new Promise((resolve) => {
    const t = setTimeout(() => resolve(null), 16000);
    let snap = null;
    try {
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
    } catch (e) {
      clearTimeout(t);
      return resolve("ERR:" + e.message);
    }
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
    }, 5500);
  });
  const accept = await mi(jar, tok, wiz, pageUrl);
  return {
    label,
    bang: !!tok?.startsWith("!"),
    r52: r52(tok),
    mi: accept,
    dateNow,
    perfNow,
    grv,
    grvBytes,
    outer: [w.outerWidth, w.outerHeight, w.innerWidth, w.innerHeight],
    keys: bg ? Object.keys(bg) : null,
  };
}

const cR = r52(cOut?.tok);
const cMi = await mi(jar, cOut?.tok, wiz, pageUrl);
const j1058 = await mintJsdom("jsdom_1898x1058", [1898, 1058, 1525, 904]);
const j2058 = await mintJsdom(
  "jsdom_chrome_outer",
  cOut?.outer || [1898, 2058, 1525, 904]
);

const out = {
  programHead: pack.program.slice(0, 40),
  prefix: pack.program.slice(0, 4),
  programLen: pack.program.length,
  chrome: {
    bang: !!cOut?.tok?.startsWith("!"),
    r52: cR,
    mi: cMi,
    dateNow: cOut?.dateNow,
    perfNow: cOut?.perfNow,
    grv: cOut?.grv,
    grvBytes: cOut?.grvBytes,
    outer: cOut?.outer,
    keys: cOut?.keys,
  },
  jsdom: [j1058, j2058].map((r) => ({
    label: r.label,
    TL: r.mi?.TL,
    uicd: r.mi?.uicd,
    next: r.r52?.next,
    AAAA: r.r52?.hasAAAA,
    bang: r.bang,
    dateNow: r.dateNow,
    perfNow: r.perfNow,
    grv: r.grv,
    grvBytes: r.grvBytes,
    outer: r.outer,
    bodyHex: r.r52?.bodyHex,
    midHex: r.r52?.midHex,
  })),
  sharedMid1058:
    cR?.midHex && j1058.r52?.midHex ? cR.midHex === j1058.r52.midHex : null,
};
writeFileSync(S + "/path_c_grv_outer.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
const tl = [j1058, j2058].find((r) => r.mi?.TL);
if (tl) {
  writeFileSync(
    S + "/mint-accept.json",
    JSON.stringify(
      {
        engine: "jsdom",
        bang: true,
        ...tl.mi,
        r52: tl.r52,
        via: "path_c_grv_outer:" + tl.label,
        ts: Date.now(),
      },
      null,
      2
    )
  );
}
process.exit(tl ? 0 : 3);
