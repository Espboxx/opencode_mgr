/**
 * Stack-trace the EXTRA early iframe create (id=1 at ~t40 after bsc success).
 * chrome create sequence: iframe → canvas… (1 early)
 * jsdom: iframe → iframe → canvas… (2 early)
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
  OPENAUTH.authorizeBase + "eis" + Math.random().toString(36).slice(2);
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
let n = 0;
const oce = w.document.createElement.bind(w.document);
w.document.createElement = function (tag, ...rest) {
  const el = oce(tag, ...rest);
  if (String(tag).toLowerCase() === "iframe") {
    let stack = [];
    try {
      throw new Error("iframe");
    } catch (e) {
      stack = String(e.stack)
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 18);
    }
    const id = n++;
    log.push({
      t: Date.now() - t0,
      id,
      stack,
      existing: [...w.document.querySelectorAll("iframe")].map((f) =>
        String(f.src || f.getAttribute("src") || "").slice(0, 60)
      ),
    });
    // watch src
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
            log.push({
              t: Date.now() - t0,
              k: "src",
              id,
              v: String(v).slice(0, 80),
            });
            return desc.set.call(this, v);
          },
        });
      }
    } catch {
      /* ignore */
    }
  }
  return el;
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
  iframeN: n,
  creates: log,
};
writeFileSync(S + "/extra_iframe_stack.json", JSON.stringify(out, null, 2));
console.log(
  JSON.stringify(
    {
      bang: out.bang,
      AAAA: out.AAAA,
      len: out.len,
      iframeN: n,
      creates: log.map((c) => ({
        t: c.t,
        id: c.id,
        k: c.k,
        v: c.v,
        stackHead: c.stack?.slice(0, 8),
        existing: c.existing,
      })),
    },
    null,
    2
  )
);
