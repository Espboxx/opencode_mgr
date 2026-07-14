/**
 * Count canvas2d / audio ops during jsdom mint (blank OFF).
 */
import { readFileSync, writeFileSync } from "node:fs";
import {
  CookieJar,
  resolveProxy,
  installProxy,
  jarFetch,
  absUrl,
} from "../src/httpJar.js";
import { extractBotguardPack } from "../src/botguardMint.js";
import { createFingerprintEnv, CHROME_UA, OPENAUTH } from "../src/env.js";
import { parseAccounts } from "../src/accountParser.js";

const S =
  process.env.OPENCODE_SCRATCH ||
  "C:/Users/93715/AppData/Local/Temp/grok-goal-449fced5b757/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
process.env.OPENCODE_BSC_BLANK_FAIL = "0";
installProxy(resolveProxy());

const jar = new CookieJar();
const auth =
  OPENAUTH.authorizeBase + "cv" + Math.random().toString(36).slice(2);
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
const shell = html.replace(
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
    } catch {
      /* ignore */
    }
}

const hits = {
  getImageData: 0,
  toDataURL: 0,
  fillText: 0,
  measureText: 0,
  getContext: [],
  canvasSize: [],
  audio: 0,
  audioStart: 0,
};

const og = w.HTMLCanvasElement.prototype.getContext;
w.HTMLCanvasElement.prototype.getContext = function (type, ...a) {
  hits.getContext.push({ t: String(type), w: this.width, h: this.height });
  const ctx = og.call(this, type, ...a);
  if (ctx && !ctx.__h) {
    ctx.__h = true;
    if (ctx.getImageData) {
      const o = ctx.getImageData.bind(ctx);
      ctx.getImageData = function (...x) {
        hits.getImageData++;
        return o(...x);
      };
    }
    if (ctx.fillText) {
      const o = ctx.fillText.bind(ctx);
      ctx.fillText = function (...x) {
        hits.fillText++;
        return o(...x);
      };
    }
    if (ctx.measureText) {
      const o = ctx.measureText.bind(ctx);
      ctx.measureText = function (...x) {
        hits.measureText++;
        return o(...x);
      };
    }
  }
  return ctx;
};
const ot = w.HTMLCanvasElement.prototype.toDataURL;
w.HTMLCanvasElement.prototype.toDataURL = function (...a) {
  hits.toDataURL++;
  hits.canvasSize.push([this.width, this.height]);
  return ot.apply(this, a);
};
if (w.OfflineAudioContext) {
  const Real = w.OfflineAudioContext;
  function Wrap(...args) {
    hits.audio++;
    const inst = new Real(...args);
    if (inst.startRendering) {
      const os = inst.startRendering.bind(inst);
      inst.startRendering = function (...x) {
        hits.audioStart++;
        return os(...x);
      };
    }
    return inst;
  }
  Wrap.prototype = Real.prototype;
  w.OfflineAudioContext = Wrap;
}

w.eval(pack.interpreter);
const bg = w.botguard;
const el = w.document.querySelector("#identifierId");
if (el) {
  el.value = acc.email;
  el.setAttribute("data-initial-value", acc.email);
}
const empty = [() => {}, () => {}, () => {}, () => {}];
const tok = await new Promise((resolve) => {
  const t = setTimeout(() => resolve(null), 16000);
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
    empty
  );
  setTimeout(() => {
    if (typeof snap === "function") {
      snap(
        (t2) => {
          clearTimeout(t);
          resolve(String(t2));
        },
        [null, null, null, null]
      );
    } else {
      clearTimeout(t);
      resolve(null);
    }
  }, 5500);
});

const out = {
  hits,
  bang: !!tok?.startsWith("!"),
  AAAA: !!tok?.includes("AAAA"),
  len: tok?.length,
};
writeFileSync(S + "/canvas_mint_hits.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
