/**
 * Light A/B: createElement tags + JSON only (no crypto/Date wrap).
 * Must keep bang tokens on both hosts.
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
  SCREEN_PROPS,
  WINDOW_METRICS,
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
  for (let i = 85; i < 130 && i < buf.length - 8; i++) {
    if (buf[i] === 0x52)
      return {
        at: i,
        prev: buf.readUInt32BE(i - 4),
        next: buf.readUInt32BE(i + 1),
        hasAAAA: tok.includes("AAAA"),
        len: tok.length,
        midHex: buf.subarray(5, 48).toString("hex"),
        bodyHex: buf.subarray(i + 5, i + 5 + 40).toString("hex"),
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

const jar = new CookieJar();
const authUrl =
  OPENAUTH.authorizeBase + "la" + Math.random().toString(36).slice(2);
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

// ---- jsdom light ----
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
  tags: [],
  counts: {},
  json: [],
  gl: [],
  surface: {
    dpr: w.devicePixelRatio,
    outer: [w.outerWidth, w.outerHeight, w.innerWidth, w.innerHeight],
    screen: [w.screen?.width, w.screen?.height],
  },
};
const oc = w.document.createElement.bind(w.document);
w.document.createElement = function (tag, ...rest) {
  const t = String(tag).toLowerCase();
  jLog.counts[t] = (jLog.counts[t] || 0) + 1;
  if (jLog.tags.length < 40) jLog.tags.push(t);
  const el = oc(tag, ...rest);
  if (t === "canvas") {
    const ogc = el.getContext?.bind(el);
    if (ogc) {
      el.getContext = function (type, ...a) {
        const ctx = ogc(type, ...a);
        if (ctx && /webgl/i.test(String(type))) {
          try {
            const dbg = ctx.getExtension("WEBGL_debug_renderer_info");
            const p = dbg
              ? ctx.getParameter(dbg.UNMASKED_RENDERER_WEBGL)
              : null;
            jLog.gl.push(String(p || "").slice(0, 90));
          } catch {}
        }
        return ctx;
      };
    }
  }
  return el;
};
const ojs = w.JSON.stringify.bind(w.JSON);
w.JSON.stringify = function (v, ...a) {
  const s = ojs(v, ...a);
  if (s.length > 40 && jLog.json.length < 15)
    jLog.json.push({
      len: s.length,
      streamz: /streamz|\/bg\//i.test(s),
      layout: /^\s*\[9,/.test(s),
      head: s.slice(0, 120),
    });
  return s;
};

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
if (typeof bg?.f === "function") {
  try {
    bg.f(() => {});
  } catch {}
}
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
  try {
    if (typeof bg.f === "function") bg.f(() => {});
  } catch {}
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

// ---- chrome cold light ----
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
    OPENAUTH.authorizeBase + "lac" + Math.random().toString(36).slice(2);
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
      const log = {
        tags: [],
        counts: {},
        json: [],
        gl: [],
        surface: {
          dpr: devicePixelRatio,
          outer: [outerWidth, outerHeight, innerWidth, innerHeight],
          screen: [screen.width, screen.height],
        },
      };
      const oc = document.createElement.bind(document);
      document.createElement = function (tag, ...rest) {
        const t = String(tag).toLowerCase();
        log.counts[t] = (log.counts[t] || 0) + 1;
        if (log.tags.length < 40) log.tags.push(t);
        const el = oc(tag, ...rest);
        if (t === "canvas") {
          const ogc = el.getContext.bind(el);
          el.getContext = function (type, ...a) {
            const ctx = ogc(type, ...a);
            if (ctx && /webgl/i.test(String(type))) {
              try {
                const dbg = ctx.getExtension("WEBGL_debug_renderer_info");
                const p = dbg
                  ? ctx.getParameter(dbg.UNMASKED_RENDERER_WEBGL)
                  : null;
                log.gl.push(String(p || "").slice(0, 90));
              } catch {}
            }
            return ctx;
          };
        }
        return el;
      };
      const ojs = JSON.stringify;
      JSON.stringify = function (v, ...a) {
        const s = ojs(v, ...a);
        if (s.length > 40 && log.json.length < 15)
          log.json.push({
            len: s.length,
            streamz: /streamz|\/bg\//i.test(s),
            layout: /^\s*\[9,/.test(s),
            head: s.slice(0, 120),
          });
        return s;
      };
      eval(interp);
      const bg = window.botguard;
      if (!bg?.a) return { err: "no a", keys: bg && Object.keys(bg), log };
      const el = document.querySelector("#identifierId");
      if (el) {
        el.value = email;
        el.setAttribute("data-initial-value", email);
      }
      if (typeof bg.f === "function") {
        try {
          bg.f(() => {});
        } catch {}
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
        try {
          if (typeof bg.f === "function") bg.f(() => {});
        } catch {}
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
} finally {
  await browser.close().catch(() => {});
}

const cTok = cOut?.tok;
const cMi = await mi(jar, cTok, wiz, pageUrl);

// shipped mint (no hooks) for clean r52
process.env.BOTGUARD_COLLECT_MS = "4500";
const shipped = await mintBotguardToken({
  ...pack,
  pageUrl,
  email: acc.email,
  html,
  cookie: jar.header(pageUrl),
});
const sMi = await mi(jar, shipped.token, wiz, pageUrl);

const out = {
  programPrefix: pack.program.slice(0, 4),
  programLen: pack.program.length,
  envScreen: SCREEN_PROPS,
  envWin: WINDOW_METRICS,
  jsdom: {
    bang: !!jTok?.startsWith("!"),
    r52: r52(jTok),
    mi: jMi,
    log: jLog,
    keys: bg ? Object.keys(bg) : null,
  },
  chrome: {
    bang: !!cTok?.startsWith("!"),
    r52: r52(cTok),
    mi: cMi,
    log: cOut?.log,
    keys: cOut?.keys,
  },
  shipped: {
    bang: shipped.bang,
    r52: r52(shipped.token),
    mi: sMi,
    len: shipped.token?.length,
  },
  sharedMid:
    jTok && cTok && r52(jTok)?.midHex && r52(cTok)?.midHex
      ? r52(jTok).midHex === r52(cTok).midHex
      : null,
};
writeFileSync(S + "/r52_light_ab.json", JSON.stringify(out, null, 2));
writeFileSync(
  S + "/mint-accept.json",
  JSON.stringify(
    {
      engine: "jsdom",
      bang: !!shipped.bang,
      tokenLen: shipped.token?.length,
      hasAAAA: String(shipped.token || "").includes("AAAA"),
      r52: r52(shipped.token),
      ...sMi,
      miStatus: sMi?.status,
      via: "r52_light_ab_shipped",
      programPrefix: pack.program.slice(0, 4),
      ts: Date.now(),
    },
    null,
    2
  )
);
console.log(JSON.stringify(out, null, 2));
process.exit(sMi?.TL || jMi?.TL ? 0 : 3);
