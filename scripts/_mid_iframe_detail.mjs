/**
 * Detail every iframe create: src, contentWindow, parent, purpose timing.
 * Compare why jsdom has mid iframe chrome lacks.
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
  OPENAUTH.authorizeBase + "mid" + Math.random().toString(36).slice(2);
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
Object.defineProperty(w, "outerWidth", {
  configurable: true,
  get: () => 1898,
});
Object.defineProperty(w, "outerHeight", {
  configurable: true,
  get: () => 2058,
});

const log = [];
const t0 = Date.now();
const mark = (k, v) => log.push({ t: Date.now() - t0, k, v });
let n = 0;

const oce = w.document.createElement.bind(w.document);
w.document.createElement = function (tag, ...rest) {
  const el = oce(tag, ...rest);
  if (String(tag).toLowerCase() === "iframe") {
    const id = n++;
    let stack = [];
    try {
      throw new Error("i");
    } catch (e) {
      stack = String(e.stack)
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(1, 8);
    }
    mark("create", { id, stack });
    // watch attribute mutations
    const obs = new w.MutationObserver((muts) => {
      for (const m of muts) {
        if (m.type === "attributes") {
          mark("attr", {
            id,
            name: m.attributeName,
            val: String(el.getAttribute(m.attributeName) || "").slice(0, 80),
          });
        }
      }
    });
    try {
      obs.observe(el, { attributes: true });
    } catch {
      /* ignore */
    }
    try {
      const desc = Object.getOwnPropertyDescriptor(
        w.HTMLIFrameElement.prototype,
        "src"
      );
      if (desc?.set) {
        Object.defineProperty(el, "src", {
          configurable: true,
          enumerable: true,
          get() {
            try {
              return desc.get.call(this);
            } catch {
              return "";
            }
          },
          set(v) {
            mark("src", { id, v: String(v).slice(0, 100) });
            return desc.set.call(this, v);
          },
        });
      }
    } catch {
      /* ignore */
    }
    el.addEventListener(
      "load",
      () => {
        let href = null;
        let dpr = null;
        let sealed = null;
        try {
          href = el.contentWindow?.location?.href;
          dpr = el.contentWindow?.devicePixelRatio;
          sealed = !!el.contentWindow?.__fpIframeSealed;
        } catch (e) {
          href = "err:" + e.message;
        }
        mark("load", {
          id,
          href: String(href || "").slice(0, 80),
          dpr,
          sealed,
          style: String(el.getAttribute("style") || "").slice(0, 60),
          name: el.name || null,
          idAttr: el.id || null,
        });
      },
      true
    );
  }
  return el;
};

// n events
const codes = new Set([15, 29, 60, 64, 66, 35, 82]);
const ap = w.Array.prototype.push;
w.Array.prototype.push = function (...args) {
  try {
    if (args.length >= 1 && typeof args[0] === "number" && codes.has(args[0])) {
      mark("n", { code: args[0], rest: args.slice(1, 3) });
    }
  } catch {
    /* ignore */
  }
  return ap.apply(this, args);
};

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

// final iframe inventory
const finals = [...w.document.querySelectorAll("iframe")].map((f, i) => ({
  i,
  src: String(f.src || "").slice(0, 80),
  attr: String(f.getAttribute("src") || "").slice(0, 80),
  style: String(f.getAttribute("style") || "").slice(0, 80),
  display: f.style?.display,
  w: f.offsetWidth,
  h: f.offsetHeight,
}));

const out = {
  bang: !!tok?.startsWith("!"),
  AAAA: !!tok?.includes("AAAA"),
  len: tok?.length,
  iframeN: n,
  finals,
  log,
};
writeFileSync(S + "/mid_iframe_detail.json", JSON.stringify(out, null, 2));
console.log(
  JSON.stringify(
    {
      bang: out.bang,
      AAAA: out.AAAA,
      len: out.len,
      iframeN: n,
      finals,
      timeline: log.map((e) => ({
        t: e.t,
        k: e.k,
        v:
          e.k === "create"
            ? { id: e.v.id, stack0: e.v.stack?.[2] }
            : e.v,
      })),
    },
    null,
    2
  )
);
