/**
 * Side-by-side: Chrome vs jsdom BotGuard mint probe log + MI accept.
 * Focus on residual host signals after Function seal + GL wrap.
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
  assertMiAcceptsToken,
  buildMi613eParams,
} from "../src/protocolLoginZero.js";
import {
  createFingerprintEnv,
  OPENAUTH,
  RPC,
  CHROME_UA,
} from "../src/env.js";
import { parseAccounts } from "../src/accountParser.js";

const SCRATCH =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());

const HOOK = `
(() => {
  const log = [];
  const push = (k, v) => {
    try {
      let s = v;
      if (typeof v === "function") {
        try { s = "fn:" + Function.prototype.toString.call(v).slice(0, 60); }
        catch { s = "fn"; }
      } else if (v && typeof v === "object") {
        if (ArrayBuffer.isView(v)) s = "ta:" + v.constructor.name + ":" + v.length;
        else if (Array.isArray(v)) s = "arr:" + v.length;
        else {
          try { s = "tag:" + Object.prototype.toString.call(v); }
          catch { s = "obj"; }
        }
      }
      if (log.length < 400) log.push({ k, v: String(s).slice(0, 140) });
    } catch { log.push({ k, v: "err" }); }
  };
  const wrapGet = (obj, prop, label) => {
    try {
      const d = Object.getOwnPropertyDescriptor(obj, prop) ||
        Object.getOwnPropertyDescriptor(Object.getPrototypeOf(obj), prop);
      if (!d || !d.get) return;
      Object.defineProperty(obj, prop, {
        configurable: true, enumerable: d.enumerable,
        get() { const v = d.get.call(this); push(label || prop, v); return v; },
      });
    } catch {}
  };
  wrapGet(navigator, "webdriver", "nav.webdriver");
  wrapGet(navigator, "hardwareConcurrency", "nav.hw");
  wrapGet(navigator, "deviceMemory", "nav.dm");
  wrapGet(navigator, "languages", "nav.langs");
  wrapGet(navigator, "userAgent", "nav.ua");
  wrapGet(navigator, "platform", "nav.plat");
  wrapGet(navigator, "maxTouchPoints", "nav.mtp");
  wrapGet(navigator, "plugins", "nav.plugins");
  wrapGet(navigator, "mimeTypes", "nav.mimes");
  wrapGet(navigator, "connection", "nav.conn");
  wrapGet(screen, "width", "scr.w");
  wrapGet(screen, "height", "scr.h");
  wrapGet(screen, "colorDepth", "scr.cd");
  wrapGet(window, "devicePixelRatio", "win.dpr");
  wrapGet(window, "innerWidth", "win.iw");
  wrapGet(window, "outerWidth", "win.ow");
  wrapGet(window, "outerHeight", "win.oh");
  wrapGet(window, "innerHeight", "win.ih");
  // Function.toString non-native
  let ftsN = 0, ftsBad = 0;
  const oft = Function.prototype.toString;
  Function.prototype.toString = function () {
    ftsN++;
    const s = oft.call(this);
    if (!s.includes("[native code]")) {
      ftsBad++;
      if (ftsBad <= 8) push("fts.nonNative", s.slice(0, 90));
    }
    return s;
  };
  // getContext
  const og = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (t, ...r) {
    push("getContext", t);
    const ctx = og.call(this, t, ...r);
    if (ctx) push("ctx.tag", Object.prototype.toString.call(ctx));
    if (ctx && String(t).includes("webgl")) {
      const gp = ctx.getParameter.bind(ctx);
      ctx.getParameter = function (p) {
        const v = gp(p);
        if (p === 0x9246 || p === 0x9245 || p === 0x1f00 || p === 0x1f01 || p === 0x1f02)
          push("gl.param." + p, v);
        return v;
      };
      const ge = ctx.getExtension.bind(ctx);
      ctx.getExtension = function (n) {
        const v = ge(n);
        push("gl.ext." + n, !!v);
        return v;
      };
    }
    if (ctx && t === "2d") {
      const gi = ctx.getImageData && ctx.getImageData.bind(ctx);
      if (gi) {
        ctx.getImageData = function (...a) {
          const img = gi(...a);
          let sum = 0;
          for (let i = 0; i < Math.min(img.data.length, 5000); i++) sum += img.data[i];
          push("getImageData.sum5k", sum);
          return img;
        };
      }
      const td = this.toDataURL.bind(this);
      this.toDataURL = function (...a) {
        const s = td(...a);
        push("toDataURL.len", s.length);
        return s;
      };
    }
    return ctx;
  };
  // process / Buffer / require probes
  try {
    push("typeof.process", typeof process);
    push("typeof.Buffer", typeof Buffer);
    push("typeof.require", typeof require);
  } catch (e) { push("typeof.err", e.message); }
  try {
    push("fn.process", Function("return typeof process")());
  } catch (e) { push("fn.process.err", e.message); }
  try {
    push("ctor.process", (function(){}).constructor("return typeof process")());
  } catch (e) { push("ctor.process.err", e.message); }
  try {
    push("win.ctor.process", window.constructor.constructor("return typeof process")());
  } catch (e) { push("win.ctor.err", e.message); }
  try {
    push("doc.symbols", Object.getOwnPropertySymbols(document).map(String).join(","));
  } catch (e) {}
  try {
    push("err.stack0", String(new Error("x").stack).split("\\n")[1] || "");
  } catch (e) {}
  window.__fpLog = log;
  window.__fpFts = () => ({ ftsN, ftsBad });
  return true;
})()
`;

async function miWith(jar, wiz, email, token) {
  const miParams = buildMi613eParams({ email, bgToken: token, wiz });
  const miUrl = batchUrl({
    rpcids: RPC.email,
    sourcePath: RPC.sourceIdentifier,
    fSid: wiz.fSid,
    bl: wiz.bl,
    dsh: wiz.dsh,
    hl: "zh-CN",
  });
  const miBody = batchBody(RPC.email, miParams, wiz.at);
  const miRes = await googleBatch(jar, {
    url: miUrl,
    dsh: wiz.dsh,
    body: miBody,
    referer: wiz.pageUrl,
  });
  const text = await miRes.text();
  return { ...assertMiAcceptsToken(text), status: miRes.status, head: text.slice(0, 120) };
}

// --- openauth session via undici ---
const jar = new CookieJar();
const authUrl = OPENAUTH.authorizeBase + "pd" + Math.random().toString(36).slice(2);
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

// --- jsdom mint with hooks ---
const htmlOpt = html.replace(
  /<script\b([^>]*)\bsrc\s*=\s*(["'])[^"']*\2([^>]*)>\s*<\/script>/gi,
  ""
);
const { window: w } = await createFingerprintEnv({ url: pageUrl, html: htmlOpt });
// inject cookie
for (const part of (jar.header(pageUrl) || "").split(";")) {
  const t = part.trim();
  if (t) try { w.document.cookie = t + "; path=/"; } catch {}
}
// install hooks BEFORE interpreter
w.eval(HOOK);
// type email
let id = w.document.querySelector("#identifierId");
if (!id) {
  id = w.document.createElement("input");
  id.id = "identifierId";
  id.type = "text";
  w.document.body.appendChild(id);
}
id.focus?.();
for (let i = 0; i < acc.email.length; i++) {
  const partial = acc.email.slice(0, i + 1);
  id.value = partial;
  id.setAttribute("data-initial-value", partial);
  try {
    id.dispatchEvent(new w.KeyboardEvent("keydown", { key: acc.email[i], bubbles: true }));
    id.dispatchEvent(new w.Event("input", { bubbles: true }));
    id.dispatchEvent(new w.KeyboardEvent("keyup", { key: acc.email[i], bubbles: true }));
  } catch {}
  await new Promise((r) => setTimeout(r, 8));
}
id.value = acc.email;
id.setAttribute("data-initial-value", acc.email);

w.eval(pack.interpreter);
const bg = w.botguard;
const emptyFns = [() => {}, () => {}, () => {}, () => {}];
const jsTok = await new Promise((resolve) => {
  const t = setTimeout(() => resolve(null), 18000);
  let snap = null;
  bg.a(
    pack.program,
    (s) => { snap = s; },
    true, undefined, () => {}, [[], []], "", false, emptyFns
  );
  setTimeout(() => {
    if (typeof snap === "function") {
      snap((tok) => { clearTimeout(t); resolve(String(tok)); }, [null, null, null, null]);
    } else { clearTimeout(t); resolve(null); }
  }, 4000);
});
const jsLog = w.__fpLog || [];
const jsFts = typeof w.__fpFts === "function" ? w.__fpFts() : {};
const jsMi = jsTok?.startsWith("!")
  ? await miWith(jar, wiz, acc.email, jsTok)
  : { TL: false, err: "no token" };

// --- chrome mint with same hooks (fresh session) ---
const browser = await puppeteer.launch({
  headless: "new",
  args: ["--disable-blink-features=AutomationControlled", "--proxy-server=http://127.0.0.1:7897"],
});
const page = await browser.newPage();
await page.setUserAgent(CHROME_UA);
const cAuth = OPENAUTH.authorizeBase + "pc" + Math.random().toString(36).slice(2);
await page.goto(cAuth, { waitUntil: "networkidle2", timeout: 60000 });
const gl = await page.waitForSelector('a[href*="/google/authorize"]', { timeout: 10000 });
await Promise.all([
  page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 60000 }).catch(() => {}),
  gl.click(),
]);
await page.waitForSelector("#identifierId", { timeout: 30000 });
await page.waitForFunction(() => window.botguard?.a, { timeout: 30000 });
await page.evaluate(HOOK);
await page.click("#identifierId", { clickCount: 3 });
await page.keyboard.press("Backspace");
await page.type("#identifierId", acc.email, { delay: 12 });
await new Promise((r) => setTimeout(r, 800));
const chromeMint = await page.evaluate(async () => {
  const html = document.documentElement.innerHTML;
  const start = html.indexOf("key: 'ds:4'");
  const chunk = html.slice(start, start + 250000);
  const dataPart = chunk.slice(chunk.indexOf("data:") + 5);
  const data = new Function(
    "return (" + dataPart.slice(0, dataPart.indexOf(", sideChannel")) + ")"
  )();
  const program = data[4][4];
  const emptyFns = [() => {}, () => {}, () => {}, () => {}];
  const token = await new Promise((resolve) => {
    const t = setTimeout(() => resolve(null), 15000);
    let snap = null;
    window.botguard.a(
      program, (s) => { snap = s; },
      true, undefined, () => {}, [[], []], "", false, emptyFns
    );
    setTimeout(() => {
      if (typeof snap === "function") {
        snap((tok) => { clearTimeout(t); resolve(String(tok)); }, [null, null, null, null]);
      } else { clearTimeout(t); resolve(null); }
    }, 4000);
  });
  return {
    token,
    log: window.__fpLog || [],
    fts: typeof window.__fpFts === "function" ? window.__fpFts() : {},
  };
});
await browser.close();

// chrome token → undici MI with jsdom session? use chrome cookies hard — instead use own jar from chrome is hard.
// Re-use undici jar + chrome token is path_c control.
const chromeMi = chromeMint.token?.startsWith("!")
  ? await miWith(jar, wiz, acc.email, chromeMint.token)
  : { TL: false, err: "no chrome token" };

const jsKeys = new Set(jsLog.map((x) => x.k));
const chKeys = new Set(chromeMint.log.map((x) => x.k));
const onlyJs = [...jsKeys].filter((k) => !chKeys.has(k));
const onlyCh = [...chKeys].filter((k) => !jsKeys.has(k));

const out = {
  jsdom: {
    bang: !!jsTok?.startsWith("!"),
    len: jsTok?.length,
    head: jsTok?.slice(0, 40),
    fts: jsFts,
    logN: jsLog.length,
    mi: jsMi,
    sample: jsLog.slice(0, 40),
  },
  chrome: {
    bang: !!chromeMint.token?.startsWith("!"),
    len: chromeMint.token?.length,
    head: chromeMint.token?.slice(0, 40),
    fts: chromeMint.fts,
    logN: chromeMint.log.length,
    mi: chromeMi,
    sample: chromeMint.log.slice(0, 40),
  },
  onlyJsdom: onlyJs,
  onlyChrome: onlyCh,
  jsFtsBad: jsLog.filter((x) => x.k === "fts.nonNative").map((x) => x.v),
  chFtsBad: chromeMint.log.filter((x) => x.k === "fts.nonNative").map((x) => x.v),
  ts: Date.now(),
};
writeFileSync(SCRATCH + "/mint_probe_diff_live.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify({
  js: { bang: out.jsdom.bang, len: out.jsdom.len, mi: out.jsdom.mi },
  ch: { bang: out.chrome.bang, len: out.chrome.len, mi: out.chrome.mi },
  onlyJs: onlyJs,
  onlyCh: onlyCh,
  jsFts: jsFts,
  chFts: chromeMint.fts,
}, null, 2));
