/**
 * Stack-trace document.getElementsByTagName + iframe.contentWindow during jsdom mint.
 * body_host_reads: chrome tagName×0 / cw×3; jsdom tagName×6 / cw×7.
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
  OPENAUTH.authorizeBase + "tcs" + Math.random().toString(36).slice(2);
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
const stack = () => {
  try {
    throw new Error("s");
  } catch (e) {
    return String(e.stack)
      .split("\n")
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(1, 10);
  }
};
const mark = (k, v) => {
  if (log.length < 100) log.push({ t: Date.now() - t0, k, v, stack: stack() });
};

const oget = w.document.getElementsByTagName.bind(w.document);
w.document.getElementsByTagName = function (name, ...rest) {
  const r = oget(name, ...rest);
  mark("getElementsByTagName", {
    name: String(name),
    len: r?.length,
  });
  return r;
};

try {
  const d = Object.getOwnPropertyDescriptor(
    w.HTMLIFrameElement.prototype,
    "contentWindow"
  );
  if (d?.get) {
    const g = d.get;
    Object.defineProperty(w.HTMLIFrameElement.prototype, "contentWindow", {
      configurable: true,
      enumerable: true,
      get: function () {
        let href = null;
        let src = null;
        try {
          src = String(this.src || this.getAttribute("src") || "").slice(0, 60);
        } catch {
          /* ignore */
        }
        const cw = g.call(this);
        try {
          href = cw?.location?.href;
        } catch (e) {
          href = "err:" + e.message;
        }
        mark("contentWindow", {
          src,
          href: String(href || "").slice(0, 80),
          sealed: !!cw?.__fpIframeSealed,
        });
        return cw;
      },
    });
  }
} catch {
  /* ignore */
}

// also location.href reads on child
const ap = w.Array.prototype.push;
w.Array.prototype.push = function (...args) {
  try {
    if (
      args.length >= 1 &&
      typeof args[0] === "number" &&
      [15, 29, 60, 64, 66, 35, 82].includes(args[0])
    ) {
      mark("n.push", { code: args[0], rest: args.slice(1, 3) });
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

const out = {
  bang: !!tok?.startsWith("!"),
  AAAA: !!tok?.includes("AAAA"),
  len: tok?.length,
  tagN: log.filter((e) => e.k === "getElementsByTagName").length,
  cwN: log.filter((e) => e.k === "contentWindow").length,
  nPushes: log.filter((e) => e.k === "n.push").map((e) => e.v),
  tags: log
    .filter((e) => e.k === "getElementsByTagName")
    .map((e) => ({ t: e.t, ...e.v, stack: e.stack?.slice(0, 5) })),
  cws: log
    .filter((e) => e.k === "contentWindow")
    .map((e) => ({ t: e.t, ...e.v, stack: e.stack?.slice(0, 5) })),
};
writeFileSync(S + "/tagname_cw_stack.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
