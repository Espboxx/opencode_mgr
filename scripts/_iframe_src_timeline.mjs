/**
 * Full iframe src/append/load timeline on jsdom during cold mint.
 * Compare to chrome-devtools reverse (iframe×2 expected).
 */
import { readFileSync, writeFileSync } from "node:fs";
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

const jar = new CookieJar();
const authUrl =
  OPENAUTH.authorizeBase + "tif" + Math.random().toString(36).slice(2);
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
Object.defineProperty(w, "outerWidth", { configurable: true, get: () => 1540 });
Object.defineProperty(w, "outerHeight", { configurable: true, get: () => 1054 });
Object.defineProperty(w, "innerWidth", { configurable: true, get: () => 1525 });
Object.defineProperty(w, "innerHeight", { configurable: true, get: () => 904 });

const timeline = [];
const t0 = Date.now();
const mark = (ev, extra = {}) =>
  timeline.push({ t: Date.now() - t0, ev, ...extra });
const frames = [];

// instrument AFTER fingerprint so we see final createElement chain
const origCE = w.document.createElement.bind(w.document);
w.document.createElement = function createElement(tag, ...rest) {
  const t = String(tag).toLowerCase();
  const el = origCE(tag, ...rest);
  if (t === "iframe") {
    const rec = {
      n: frames.length,
      t: Date.now() - t0,
      srcs: [],
      setAttr: [],
      appended: false,
      loads: 0,
      contentWindowAtCreate: null,
    };
    frames.push(rec);
    mark("createElement.iframe", { n: rec.n });
    try {
      rec.contentWindowAtCreate = !!el.contentWindow;
    } catch {
      rec.contentWindowAtCreate = "err";
    }
    try {
      const d = Object.getOwnPropertyDescriptor(
        w.HTMLIFrameElement.prototype,
        "src"
      );
      if (d?.set) {
        Object.defineProperty(el, "src", {
          configurable: true,
          set(v) {
            rec.srcs.push(String(v).slice(0, 120));
            mark("iframe.src", { n: rec.n, v: String(v).slice(0, 80) });
            return d.set.call(this, v);
          },
          get() {
            return d.get.call(this);
          },
        });
      }
    } catch {}
    try {
      const osa = el.setAttribute.bind(el);
      el.setAttribute = function (name, value) {
        if (String(name).toLowerCase() === "src") {
          rec.setAttr.push(String(value).slice(0, 120));
          mark("iframe.setAttribute.src", {
            n: rec.n,
            v: String(value).slice(0, 80),
          });
        }
        return osa(name, value);
      };
    } catch {}
    try {
      el.addEventListener("load", () => {
        rec.loads++;
        mark("iframe.load", { n: rec.n });
      });
    } catch {}
  } else if (
    t === "canvas" ||
    t === "span" ||
    t === "a" ||
    t === "audio" ||
    t === "video" ||
    t === "img"
  ) {
    mark("createElement." + t, {});
  }
  return el;
};

try {
  const OrigImage = w.Image;
  w.Image = function Image(...a) {
    mark("new Image", {});
    return new OrigImage(...a);
  };
  w.Image.prototype = OrigImage.prototype;
} catch {}

w.eval(pack.interpreter);
const bg = w.botguard;
let el = w.document.querySelector("#identifierId");
if (!el) {
  el = origCE("input");
  el.id = "identifierId";
  w.document.body.appendChild(el);
}
el.value = acc.email;
el.setAttribute("data-initial-value", acc.email);
// reset post-setup
frames.length = 0;
timeline.length = 0;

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
  }, 5500);
});

const allIframes = [...w.document.querySelectorAll("iframe")].map((f, i) => {
  let cw = null;
  try {
    cw = {
      href: String(f.contentWindow?.location?.href || "").slice(0, 100),
      rs: f.contentDocument?.readyState,
      sameDate: f.contentWindow?.Date === w.Date,
      sameFn: f.contentWindow?.Function === w.Function,
    };
  } catch (e) {
    cw = { err: String(e).slice(0, 60) };
  }
  return { i, src: String(f.src || "").slice(0, 100), name: f.name || "", cw };
});

const p = buildMi613eParams({ email: acc.email, bgToken: jTok, wiz });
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
const mi = { status: res.status, ...assertMiAcceptsToken(await res.text()) };

const out = {
  mi,
  bang: jTok?.startsWith?.("!"),
  framesCreated: frames,
  iframeCreateN: frames.length,
  allIframesN: allIframes.length,
  allIframes,
  timeline: timeline.slice(0, 50),
  chromeExpect: {
    iframeCreateN: 2,
    note: "chrome-devtools clean mint createElement iframe×2; late phase also creates 1 with span/a/audio/video",
  },
};
writeFileSync(S + "/iframe_src_timeline.json", JSON.stringify(out, null, 2));
console.log(
  JSON.stringify(
    {
      mi,
      iframeCreateN: frames.length,
      frames,
      allIframesN: allIframes.length,
      allIframes,
      timeline: timeline.filter(
        (e) =>
          e.ev.includes("iframe") ||
          e.ev.includes("Image") ||
          e.ev.startsWith("createElement")
      ),
    },
    null,
    2
  )
);
