/**
 * Same undici program: passive canvas/GL/audio inventory after mint.
 * No createElement/Date wraps. chrome cold TL vs jsdom uicd body residual.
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
  "C:/Users/93715/AppData/Local/Temp/grok-goal-01f64fa3363a/implementer";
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
        at: i,
        prev: buf.readUInt32BE(i - 4),
        next: buf.readUInt32BE(i + 1),
        hasAAAA: tok.includes("AAAA"),
        len: tok.length,
        bodyHex: buf
          .subarray(i + 5, Math.min(i + 53, buf.length))
          .toString("hex"),
        midHex: buf.subarray(5, 48).toString("hex"),
        headHex: buf.subarray(0, 16).toString("hex"),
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

function inventory(win) {
  const doc = win.document;
  const canvases = [...doc.querySelectorAll("canvas")].map((c) => {
    const row = { w: c.width, h: c.height };
    try {
      const x = c.getContext("2d");
      if (x) {
        const img = x.getImageData(0, 0, Math.min(c.width, 64), Math.min(c.height, 32));
        let sum = 0;
        for (let i = 0; i < img.data.length; i++) sum = (sum + img.data[i]) >>> 0;
        row.imgSum = sum;
        row.imgLen = img.data.length;
        try {
          row.dataUrlLen = c.toDataURL().length;
        } catch (e) {
          row.dataUrlErr = e.message;
        }
      }
    } catch (e) {
      row.ctx2dErr = e.message;
    }
    try {
      const gl = c.getContext("webgl") || c.getContext("experimental-webgl");
      if (gl) {
        const ext = gl.getExtension("WEBGL_debug_renderer_info");
        row.gl = {
          vendor: gl.getParameter(0x1f00),
          renderer: gl.getParameter(0x1f01),
          unmasked: ext
            ? {
                v: gl.getParameter(0x9245),
                r: String(gl.getParameter(0x9246)).slice(0, 100),
              }
            : null,
        };
      }
    } catch (e) {
      row.glErr = e.message;
    }
    return row;
  });
  let audioProbe = null;
  try {
    if (win.OfflineAudioContext) {
      const ctx = new win.OfflineAudioContext(1, 44100, 44100);
      // don't render full - just ctor ok
      audioProbe = { ctor: true, sampleRate: ctx.sampleRate, length: ctx.length };
    }
  } catch (e) {
    audioProbe = { err: e.message };
  }
  return {
    canvasN: canvases.length,
    canvases,
    iframeN: doc.querySelectorAll("iframe").length,
    audioN: doc.querySelectorAll("audio").length,
    videoN: doc.querySelectorAll("video").length,
    spanN: doc.querySelectorAll("span").length,
    outer: [win.outerWidth, win.outerHeight, win.innerWidth, win.innerHeight],
    dpr: win.devicePixelRatio,
    screen: [
      win.screen?.width,
      win.screen?.height,
      win.screen?.availWidth,
      win.screen?.availHeight,
    ],
    audioProbe,
    hasFocus: (() => {
      try {
        return win.document.hasFocus();
      } catch {
        return null;
      }
    })(),
  };
}

const jar = new CookieJar();
const authUrl =
  OPENAUTH.authorizeBase + "cm" + Math.random().toString(36).slice(2);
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

// ---- jsdom ----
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
// match chrome cold outer
Object.defineProperty(w, "outerHeight", {
  configurable: true,
  get: () => 2058,
});
Object.defineProperty(w, "outerWidth", {
  configurable: true,
  get: () => 1898,
});
try {
  Object.defineProperty(w.screen, "availHeight", {
    configurable: true,
    get: () => 1440,
  });
} catch {}

const jMut = { counts: {} };
try {
  const mo = new w.MutationObserver((muts) => {
    for (const m of muts) {
      for (const n of m.addedNodes || []) {
        const tag = n.tagName?.toLowerCase?.();
        if (tag) jMut.counts[tag] = (jMut.counts[tag] || 0) + 1;
      }
    }
  });
  mo.observe(w.document.documentElement, { childList: true, subtree: true });
} catch (e) {
  jMut.err = e.message;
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
const jInv = inventory(w);
const jR = r52(jTok);
const jMi = await mi(jar, jTok, wiz, pageUrl);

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
    OPENAUTH.authorizeBase + "cmc" + Math.random().toString(36).slice(2);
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
      const mut = { counts: {} };
      try {
        const mo = new MutationObserver((muts) => {
          for (const m of muts) {
            for (const n of m.addedNodes || []) {
              const tag = n.tagName?.toLowerCase?.();
              if (tag) mut.counts[tag] = (mut.counts[tag] || 0) + 1;
            }
          }
        });
        mo.observe(document.documentElement, {
          childList: true,
          subtree: true,
        });
      } catch (e) {
        mut.err = e.message;
      }
      try {
        delete window.botguard;
      } catch {
        window.botguard = undefined;
      }
      eval(interp);
      const bg = window.botguard;
      if (!bg?.a) return { err: "no a", mut };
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
      // inventory
      const canvases = [...document.querySelectorAll("canvas")].map((c) => {
        const row = { w: c.width, h: c.height };
        try {
          const x = c.getContext("2d");
          if (x) {
            const img = x.getImageData(
              0,
              0,
              Math.min(c.width, 64),
              Math.min(c.height, 32)
            );
            let sum = 0;
            for (let i = 0; i < img.data.length; i++)
              sum = (sum + img.data[i]) >>> 0;
            row.imgSum = sum;
            row.imgLen = img.data.length;
            row.dataUrlLen = c.toDataURL().length;
          }
        } catch (e) {
          row.ctx2dErr = e.message;
        }
        try {
          const gl =
            c.getContext("webgl") || c.getContext("experimental-webgl");
          if (gl) {
            const ext = gl.getExtension("WEBGL_debug_renderer_info");
            row.gl = {
              vendor: gl.getParameter(0x1f00),
              renderer: gl.getParameter(0x1f01),
              unmasked: ext
                ? {
                    v: gl.getParameter(0x9245),
                    r: String(gl.getParameter(0x9246)).slice(0, 100),
                  }
                : null,
            };
          }
        } catch (e) {
          row.glErr = e.message;
        }
        return row;
      });
      return {
        tok,
        keys: Object.keys(bg),
        mut,
        inv: {
          canvasN: canvases.length,
          canvases,
          iframeN: document.querySelectorAll("iframe").length,
          audioN: document.querySelectorAll("audio").length,
          videoN: document.querySelectorAll("video").length,
          spanN: document.querySelectorAll("span").length,
          outer: [outerWidth, outerHeight, innerWidth, innerHeight],
          dpr: devicePixelRatio,
          screen: [
            screen.width,
            screen.height,
            screen.availWidth,
            screen.availHeight,
          ],
          hasFocus: document.hasFocus(),
        },
      };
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
    mut: jMut,
    inv: jInv,
    keys: bg ? Object.keys(bg) : null,
  },
  chrome: {
    bang: !!cOut?.tok?.startsWith("!"),
    r52: cR,
    mi: cMi,
    mut: cOut?.mut,
    inv: cOut?.inv,
    keys: cOut?.keys,
    err: cOut?.err,
  },
  sharedMid: jR?.midHex && cR?.midHex ? jR.midHex === cR.midHex : null,
  bodyEqual: jR?.bodyHex && cR?.bodyHex ? jR.bodyHex === cR.bodyHex : null,
  layoutJsonCausal: "not_causal_streamz_only (rewrite_mi)",
  conclusion:
    cMi?.TL && !jMi?.TL
      ? "host residual: mid shared body diverge; compare inv canvas"
      : "mixed",
};
writeFileSync(S + "/same_prog_canvas_mint.json", JSON.stringify(out, null, 2));
console.log(
  JSON.stringify(
    {
      sharedMid: out.sharedMid,
      bodyEqual: out.bodyEqual,
      jTL: jMi?.TL,
      cTL: cMi?.TL,
      jCanvas: jInv.canvases,
      cCanvas: cOut?.inv?.canvases,
      jMut: jMut.counts,
      cMut: cOut?.mut?.counts,
      jR52: jR,
      cR52: cR,
    },
    null,
    2
  )
);
process.exit(jMi?.TL ? 0 : 3);
