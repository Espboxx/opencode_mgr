/**
 * Stack-trace setTimeout(ms=0) and createElement(iframe) during jsdom mint.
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
  "C:/Users/93715/AppData/Local/Temp/grok-goal-449fced5b757/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());

const jar = new CookieJar();
const authUrl =
  OPENAUTH.authorizeBase + "ti" + Math.random().toString(36).slice(2);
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

const events = [];
const hostNow = Date.now.bind(Date);
const t0 = hostNow();
const push = (k, v) => {
  if (events.length < 80)
    events.push({ t: hostNow() - t0, k, v });
};
const stack = () => {
  try {
    return (new Error("x")).stack
      .split("\n")
      .slice(2, 10)
      .map((s) => s.trim().slice(0, 140));
  } catch {
    return [];
  }
};

const oST = w.setTimeout.bind(w);
w.setTimeout = function (cb, ms, ...rest) {
  const m = Number(ms) || 0;
  if (m === 0 || m <= 1) {
    push("setTimeout0", { ms: m, stack: stack() });
  } else {
    push("setTimeout", { ms: m });
  }
  return oST(cb, ms, ...rest);
};

const oce = w.document.createElement.bind(w.document);
w.document.createElement = function (tag, ...rest) {
  const t = String(tag).toLowerCase();
  if (t === "iframe") {
    push("iframe", { stack: stack() });
  } else {
    push("createElement", t);
  }
  return oce(tag, ...rest);
};

// also src sets on iframe
try {
  const proto = w.HTMLIFrameElement?.prototype;
  const d = Object.getOwnPropertyDescriptor(proto, "src");
  if (d?.set) {
    const os = d.set;
    Object.defineProperty(proto, "src", {
      configurable: true,
      enumerable: true,
      get: d.get,
      set: function (v) {
        push("iframe.src", { v: String(v).slice(0, 80), stack: stack().slice(0, 5) });
        return os.call(this, v);
      },
    });
  }
} catch {
  /* ignore */
}

w.eval(pack.interpreter);
const bg = w.botguard;
const el = w.document.querySelector("#identifierId");
if (el) {
  el.value = acc.email;
  el.setAttribute("data-initial-value", acc.email);
}
events.length = 0;

const emptyFns = [() => {}, () => {}, () => {}, () => {}];
const tok = await new Promise((resolve) => {
  const t = setTimeout(() => resolve(null), 12000);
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

const out = {
  bang: tok?.startsWith("!"),
  len: tok?.length,
  events,
  timeout0: events.filter((e) => e.k === "setTimeout0"),
  iframes: events.filter((e) => e.k === "iframe" || e.k === "iframe.src"),
};
writeFileSync(S + "/timeout0_iframe_stack.json", JSON.stringify(out, null, 2));
console.log(
  JSON.stringify(
    {
      bang: out.bang,
      timeout0N: out.timeout0.length,
      timeout0: out.timeout0,
      iframes: out.iframes,
    },
    null,
    2
  )
);
