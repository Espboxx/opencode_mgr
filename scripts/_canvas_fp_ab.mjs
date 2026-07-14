/**
 * Same program, first asyncSnap: chrome vs jsdom canvas fingerprint values
 * (toDataURL head, readPixels sample, span text, gl params) + r52 body.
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
} from "../src/botguardMint.js";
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
  process.env.OPENCODE_SCRATCH ||
  "C:/Users/93715/AppData/Local/Temp/grok-goal-449fced5b757/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());
process.env.OPENCODE_BSC_LOAD_MS = "140";
process.env.OPENCODE_BLOCK_MID_IFRAME = "1";
process.env.OPENCODE_MINT_LAYOUT_EMIT = "0";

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
      beforeR: buf.subarray(i - 16, i).toString("hex"),
      len: tok.length,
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
  OPENAUTH.authorizeBase + "cf" + Math.random().toString(36).slice(2);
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
let chromeOut = null;
try {
  const page = await browser.newPage();
  await page.setUserAgent(CHROME_UA);
  await page.setViewport({ width: 1525, height: 904, deviceScaleFactor: 1.5 });
  const aurl =
    OPENAUTH.authorizeBase + "cfc" + Math.random().toString(36).slice(2);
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
    await new Promise((res) => setTimeout(res, 300));
  }

  chromeOut = await page.evaluate(
    async (interp, program, email) => {
      const t0 = Date.now();
      const fp = [];
      const push = (k, e) => {
        if (fp.length < 80) fp.push({ t: Date.now() - t0, k, ...(e || {}) });
      };

      const og = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, ...a) {
        const ctx = og.call(this, type, ...a);
        push("getContext." + type, { w: this.width, h: this.height });
        if (ctx && String(type).includes("webgl") && !ctx.__fp) {
          ctx.__fp = true;
          const oe = ctx.getExtension?.bind(ctx);
          if (oe) {
            ctx.getExtension = function (n) {
              push("gl.ext", { n: String(n) });
              return oe(n);
            };
          }
          const op = ctx.getParameter?.bind(ctx);
          if (op) {
            ctx.getParameter = function (p) {
              const v = op(p);
              push("gl.param", {
                p,
                v:
                  v == null
                    ? null
                    : typeof v === "string"
                      ? v.slice(0, 80)
                      : typeof v === "number"
                        ? v
                        : Array.isArray(v) || ArrayBuffer.isView(v)
                          ? [...v].slice(0, 8)
                          : typeof v,
              });
              return v;
            };
          }
          const orp = ctx.readPixels?.bind(ctx);
          if (orp) {
            ctx.readPixels = function (...args) {
              const r = orp(...args);
              try {
                const px = args[6];
                if (px && px.length) {
                  push("readPixels", {
                    n: px.length,
                    head: [...px].slice(0, 16),
                  });
                }
              } catch {
                /* ignore */
              }
              return r;
            };
          }
        }
        if (ctx && type === "2d" && !ctx.__fp2) {
          ctx.__fp2 = true;
          const otd = this.toDataURL?.bind(this);
          if (otd) {
            // wrap instance after use via prototype
          }
        }
        return ctx;
      };

      const otd = HTMLCanvasElement.prototype.toDataURL;
      HTMLCanvasElement.prototype.toDataURL = function (...a) {
        const s = otd.apply(this, a);
        push("toDataURL", {
          len: s?.length || 0,
          head: (s || "").slice(0, 60),
          w: this.width,
          h: this.height,
        });
        return s;
      };

      const oce = document.createElement.bind(document);
      document.createElement = function (tag, ...a) {
        const el = oce(tag, ...a);
        const tn = String(tag).toLowerCase();
        if (["span", "a"].includes(tn)) {
          queueMicrotask(() => {
            try {
              push("el." + tn, {
                text: String(el.textContent || "").slice(0, 40),
                ow: el.offsetWidth,
                oh: el.offsetHeight,
              });
            } catch {
              /* ignore */
            }
          });
        }
        return el;
      };

      if (!window.botguard?.a) eval(interp);
      const bg = window.botguard;
      const el = document.querySelector("#identifierId");
      if (el) {
        el.value = email;
        el.setAttribute("data-initial-value", email);
      }
      try {
        bg.f(() => {});
        bg.f(() => {});
      } catch {
        /* ignore */
      }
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
        [() => {}, () => {}, () => {}, () => {}]
      );
      await new Promise((res) => setTimeout(res, 140));
      let tok = null;
      if (typeof asyncSnap === "function") {
        await new Promise((resolve) => {
          const to = setTimeout(resolve, 400);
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
      return { tok, fp, t: Date.now() - t0 };
    },
    pack.interpreter,
    pack.program,
    acc.email
  );
} finally {
  await browser.close().catch(() => {});
}

// ---- jsdom ----
let htmlOpt = html.replace(
  /<script\b([^>]*)\bsrc\s*=\s*(["'])([^"']*)\2([^>]*)>\s*<\/script>/gi,
  (full, pre, q, src, post) => {
    const attrs = String(pre) + String(post);
    if (/\bid\s*=\s*["']base-js["']/i.test(attrs)) {
      return (
        "<script" +
        pre +
        ' id="base-js" data-src=' +
        q +
        src +
        q +
        post +
        "></script>"
      );
    }
    return "";
  }
);
const { window } = await createFingerprintEnv({
  url: pageUrl,
  userAgent: CHROME_UA,
  html: htmlOpt,
});
for (const part of (jar.header(pageUrl) || "").split(";")) {
  const t = part.trim();
  if (t)
    try {
      window.document.cookie = t + "; path=/";
    } catch {
      /* ignore */
    }
}

const t0 = Date.now();
const fp = [];
const push = (k, e) => {
  if (fp.length < 80) fp.push({ t: Date.now() - t0, k, ...(e || {}) });
};

try {
  const og = window.HTMLCanvasElement.prototype.getContext;
  window.HTMLCanvasElement.prototype.getContext = function (type, ...a) {
    const ctx = og.call(this, type, ...a);
    push("getContext." + type, { w: this.width, h: this.height });
    if (ctx && String(type).includes("webgl") && !ctx.__fp) {
      ctx.__fp = true;
      const oe = ctx.getExtension?.bind(ctx);
      if (oe) {
        ctx.getExtension = function (n) {
          push("gl.ext", { n: String(n) });
          return oe(n);
        };
      }
      const op = ctx.getParameter?.bind(ctx);
      if (op) {
        ctx.getParameter = function (p) {
          const v = op(p);
          push("gl.param", {
            p,
            v:
              v == null
                ? null
                : typeof v === "string"
                  ? v.slice(0, 80)
                  : typeof v === "number"
                    ? v
                    : Array.isArray(v) || ArrayBuffer.isView?.(v)
                      ? [...v].slice(0, 8)
                      : typeof v,
          });
          return v;
        };
      }
      const orp = ctx.readPixels?.bind(ctx);
      if (orp) {
        ctx.readPixels = function (...args) {
          const r = orp(...args);
          try {
            const px = args[6];
            if (px && px.length) {
              push("readPixels", {
                n: px.length,
                head: [...px].slice(0, 16),
              });
            }
          } catch {
            /* ignore */
          }
          return r;
        };
      }
    }
    return ctx;
  };
  const otd = window.HTMLCanvasElement.prototype.toDataURL;
  window.HTMLCanvasElement.prototype.toDataURL = function (...a) {
    const s = otd.apply(this, a);
    push("toDataURL", {
      len: s?.length || 0,
      head: (s || "").slice(0, 60),
      w: this.width,
      h: this.height,
    });
    return s;
  };
  const oce = window.document.createElement.bind(window.document);
  window.document.createElement = function (tag, ...a) {
    const el = oce(tag, ...a);
    const tn = String(tag).toLowerCase();
    if (["span", "a"].includes(tn)) {
      queueMicrotask(() => {
        try {
          push("el." + tn, {
            text: String(el.textContent || "").slice(0, 40),
            ow: el.offsetWidth,
            oh: el.offsetHeight,
          });
        } catch {
          /* ignore */
        }
      });
    }
    return el;
  };
} catch {
  /* ignore */
}

window.eval(pack.interpreter);
const bg = window.botguard;
let id = window.document.querySelector("#identifierId");
if (!id) {
  id = window.document.createElement("input");
  id.id = "identifierId";
  id.type = "text";
  window.document.body.appendChild(id);
}
id.value = acc.email;
id.setAttribute("data-initial-value", acc.email);

let fCalls = 0;
const callF = () => {
  if (fCalls >= 2 || typeof bg.f !== "function") return;
  try {
    bg.f(() => {});
    fCalls++;
  } catch {
    /* ignore */
  }
};
let polls = 0;
const pollF = () => {
  polls++;
  if (typeof bg.f === "function") {
    callF();
    setTimeout(callF, 1);
    return;
  }
  if (polls < 50) setTimeout(pollF, 0);
};
Promise.resolve().then(pollF);

let asyncSnap = null;
bg.a(
  pack.program,
  (s) => {
    if (typeof s === "function") asyncSnap = s;
  },
  true,
  undefined,
  () => {},
  [[], []],
  "",
  false,
  [() => {}, () => {}, () => {}, () => {}]
);

await new Promise((res) => setTimeout(res, 200));
let jTok = null;
if (typeof asyncSnap === "function") {
  await new Promise((resolve) => {
    const to = setTimeout(resolve, 800);
    try {
      asyncSnap((s) => {
        if (typeof s === "string" && s.startsWith("!")) jTok = s;
        clearTimeout(to);
        resolve();
      }, [null, null, null, null]);
    } catch {
      clearTimeout(to);
      resolve();
    }
  });
}

const cTok = chromeOut?.tok;
const out = {
  chrome: {
    mi: cTok ? await mi(jar, cTok, wiz, pageUrl) : null,
    r52: r52(cTok),
    fp: chromeOut?.fp,
    t: chromeOut?.t,
  },
  jsdom: {
    mi: jTok ? await mi(jar, jTok, wiz, pageUrl) : null,
    r52: r52(jTok),
    fp,
    t: Date.now() - t0,
    fCalls,
  },
};

// diffs
const cKeys = (chromeOut?.fp || []).map((x) => x.k + ":" + JSON.stringify(x.v ?? x.head ?? x.text ?? x.p ?? ""));
const jKeys = fp.map((x) => x.k + ":" + JSON.stringify(x.v ?? x.head ?? x.text ?? x.p ?? ""));
out.diff = {
  chromeFpN: chromeOut?.fp?.length,
  jsdomFpN: fp.length,
  chromeOnly: (chromeOut?.fp || [])
    .map((x) => x.k)
    .filter((k, i, a) => a.indexOf(k) === i)
    .filter((k) => !fp.some((y) => y.k === k)),
  jsdomOnly: fp
    .map((x) => x.k)
    .filter((k, i, a) => a.indexOf(k) === i)
    .filter((k) => !(chromeOut?.fp || []).some((y) => y.k === k)),
  toDataURL: {
    chrome: (chromeOut?.fp || []).filter((x) => x.k === "toDataURL"),
    jsdom: fp.filter((x) => x.k === "toDataURL"),
  },
  readPixels: {
    chrome: (chromeOut?.fp || []).filter((x) => x.k === "readPixels"),
    jsdom: fp.filter((x) => x.k === "readPixels"),
  },
  el: {
    chrome: (chromeOut?.fp || []).filter((x) => String(x.k).startsWith("el.")),
    jsdom: fp.filter((x) => String(x.k).startsWith("el.")),
  },
};

writeFileSync(S + "/canvas_fp_ab.json", JSON.stringify(out, null, 2));
console.log(
  JSON.stringify(
    {
      chrome: {
        TL: out.chrome.mi?.TL,
        r52: out.chrome.r52 && {
          bodyLen: out.chrome.r52.bodyLen,
          prev: out.chrome.r52.prev,
          AAAA: out.chrome.r52.AAAA,
        },
        toDataURL: out.diff.toDataURL.chrome,
        readPixels: out.diff.readPixels.chrome,
        el: out.diff.el.chrome,
        glN: (chromeOut?.fp || []).filter((x) => x.k === "gl.param").length,
      },
      jsdom: {
        TL: out.jsdom.mi?.TL,
        r52: out.jsdom.r52 && {
          bodyLen: out.jsdom.r52.bodyLen,
          prev: out.jsdom.r52.prev,
          AAAA: out.jsdom.r52.AAAA,
        },
        toDataURL: out.diff.toDataURL.jsdom,
        readPixels: out.diff.readPixels.jsdom,
        el: out.diff.el.jsdom,
        glN: fp.filter((x) => x.k === "gl.param").length,
      },
      only: { chrome: out.diff.chromeOnly, jsdom: out.diff.jsdomOnly },
    },
    null,
    2
  )
);
