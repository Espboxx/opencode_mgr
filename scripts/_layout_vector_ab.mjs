/**
 * Minimal JSON.stringify probe: capture BotGuard layout vector
 * [9, dpr, screen, inner, ...] during same-program mint.
 * Chrome cold TL baseline vs jsdom. Only wraps JSON.stringify.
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
  WINDOW_METRICS,
  SCREEN_PROPS,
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
    if (buf[i] === 0x52) {
      return {
        at: i,
        prev: buf.readUInt32BE(i - 4),
        next: buf.readUInt32BE(i + 1),
        hasAAAA: tok.includes("AAAA"),
        len: tok.length,
        bodyHex: buf.subarray(i + 5, Math.min(i + 45, buf.length)).toString("hex"),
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

function installJsonProbe(win) {
  const hits = [];
  const ojs = win.JSON.stringify.bind(win.JSON);
  win.JSON.stringify = function (v, ...a) {
    const s = ojs(v, ...a);
    if (
      hits.length < 30 &&
      (s.includes("2160") ||
        s.includes("3840") ||
        s.includes("2560") ||
        s.includes("1440") ||
        s.includes("1525") ||
        s.includes("1.5") ||
        (s.startsWith("[9,") && s.length < 200))
    ) {
      hits.push(s.slice(0, 180));
    }
    return s;
  };
  return hits;
}

const jar = new CookieJar();
const authUrl =
  OPENAUTH.authorizeBase + "lv" + Math.random().toString(36).slice(2);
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

// --- jsdom with only JSON probe ---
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
const jHits = installJsonProbe(w);
const jSurface = {
  screen: [w.screen?.width, w.screen?.height, w.screen?.availWidth, w.screen?.availHeight],
  outer: [w.outerWidth, w.outerHeight, w.innerWidth, w.innerHeight],
  dpr: w.devicePixelRatio,
  WINDOW_METRICS,
  SCREEN_PROPS: {
    width: SCREEN_PROPS.width,
    height: SCREEN_PROPS.height,
  },
};
// try get webgl unmasked
try {
  const c = w.document.createElement("canvas");
  const gl = c.getContext("webgl");
  const ext = gl?.getExtension?.("WEBGL_debug_renderer_info");
  jSurface.gl = gl
    ? {
        vendor: gl.getParameter(0x1f00),
        renderer: gl.getParameter(0x1f01),
        unmasked: ext
          ? {
              v: gl.getParameter(0x9245),
              r: gl.getParameter(0x9246),
            }
          : null,
      }
    : null;
} catch (e) {
  jSurface.glErr = e.message;
}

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
const emptyFns = [() => {}, () => {}, () => {}, () => {}];
const jTok = await new Promise((resolve) => {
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
  }, 6000);
});
const jR = r52(jTok);
const jMi = await mi(jar, jTok, wiz, pageUrl);

// --- chrome cold same program ---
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
    OPENAUTH.authorizeBase + "lvc" + Math.random().toString(36).slice(2);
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
      const hits = [];
      const ojs = JSON.stringify.bind(JSON);
      JSON.stringify = function (v, ...a) {
        const s = ojs(v, ...a);
        if (
          hits.length < 30 &&
          (s.includes("2160") ||
            s.includes("3840") ||
            s.includes("2560") ||
            s.includes("1440") ||
            s.includes("1525") ||
            s.includes("1.5") ||
            (s.startsWith("[9,") && s.length < 200))
        ) {
          hits.push(s.slice(0, 180));
        }
        return s;
      };
      const surface = {
        screen: [screen.width, screen.height, screen.availWidth, screen.availHeight],
        outer: [outerWidth, outerHeight, innerWidth, innerHeight],
        dpr: devicePixelRatio,
      };
      try {
        const c = document.createElement("canvas");
        const gl = c.getContext("webgl");
        const ext = gl?.getExtension?.("WEBGL_debug_renderer_info");
        surface.gl = gl
          ? {
              vendor: gl.getParameter(0x1f00),
              renderer: gl.getParameter(0x1f01),
              unmasked: ext
                ? {
                    v: gl.getParameter(0x9245),
                    r: gl.getParameter(0x9246),
                  }
                : null,
            }
          : null;
      } catch (e) {
        surface.glErr = e.message;
      }
      try {
        delete window.botguard;
      } catch {
        window.botguard = undefined;
      }
      eval(interp);
      const bg = window.botguard;
      if (!bg?.a) return { err: "no a", keys: bg && Object.keys(bg), hits, surface };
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
        }, 6000);
      });
      return { tok, keys: Object.keys(bg), hits, surface };
    },
    pack.interpreter,
    pack.program,
    acc.email
  );
} finally {
  await browser.close().catch(() => {});
}

const cR = r52(cOut?.tok);
const cMi = await mi(jar, cOut?.tok, wiz, pageUrl);

const out = {
  programHead: pack.program.slice(0, 40),
  prefix: pack.program.slice(0, 4),
  programLen: pack.program.length,
  jsdom: {
    bang: !!jTok?.startsWith("!"),
    r52: jR,
    mi: jMi,
    surface: jSurface,
    jsonHits: jHits,
  },
  chrome: {
    bang: !!cOut?.tok?.startsWith("!"),
    r52: cR,
    mi: cMi,
    surface: cOut?.surface,
    jsonHits: cOut?.hits,
    keys: cOut?.keys,
    err: cOut?.err,
  },
  sharedMid:
    jR?.midHex && cR?.midHex ? jR.midHex === cR.midHex : null,
  bodyEqual:
    jR?.bodyHex && cR?.bodyHex ? jR.bodyHex === cR.bodyHex : null,
  conclusion:
    cMi?.TL && !jMi?.TL
      ? "chrome TL jsdom uicd — compare jsonHits layout vectors"
      : cMi?.TL && jMi?.TL
        ? "both TL"
        : "mixed",
};
writeFileSync(S + "/layout_vector_ab.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
process.exit(jMi?.TL ? 0 : 3);
