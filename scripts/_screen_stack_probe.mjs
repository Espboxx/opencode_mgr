/**
 * Capture call stacks for screen.* / dpr reads during jsdom mint (blank OFF).
 * Goal: why jsdom hits screen.avail* while chrome path prefers dpr×3.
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
const authUrl =
  OPENAUTH.authorizeBase + "ssp" + Math.random().toString(36).slice(2);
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
for (const part of (jar.header(pageUrl) || "").split(";")) {
  const t = part.trim();
  if (t)
    try {
      w.document.cookie = t + "; path=/";
    } catch {
      /* ignore */
    }
}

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
      .slice(1, 12);
  }
};
const mark = (k, v) => {
  if (log.length < 80) log.push({ t: Date.now() - t0, k, v, stack: stack() });
};

const wrapProto = (proto, key, label) => {
  if (!proto) return;
  try {
    const d = Object.getOwnPropertyDescriptor(proto, key);
    if (!d?.get) return;
    const g = d.get;
    Object.defineProperty(proto, key, {
      configurable: true,
      enumerable: d.enumerable,
      get: function () {
        const v = g.call(this);
        mark(label, v);
        return v;
      },
    });
  } catch {
    /* ignore */
  }
};

if (w.Screen?.prototype) {
  for (const k of [
    "width",
    "height",
    "availWidth",
    "availHeight",
    "availLeft",
    "availTop",
    "colorDepth",
    "pixelDepth",
  ]) {
    wrapProto(w.Screen.prototype, k, "screen." + k);
  }
}
wrapProto(w, "devicePixelRatio", "dpr");
try {
  const d = Object.getOwnPropertyDescriptor(w, "devicePixelRatio");
  if (d?.get) {
    const g = d.get.bind(w);
    Object.defineProperty(w, "devicePixelRatio", {
      configurable: true,
      enumerable: true,
      get() {
        const v = g();
        mark("dpr", v);
        return v;
      },
    });
  }
} catch {
  /* ignore */
}

const oce = w.document.createElement.bind(w.document);
w.document.createElement = function (tag, ...rest) {
  const el = oce(tag, ...rest);
  if (log.length < 80)
    log.push({
      t: Date.now() - t0,
      k: "createElement",
      v: String(tag).toLowerCase(),
    });
  return el;
};

w.eval(pack.interpreter);
const bg = w.botguard;
const el = w.document.querySelector("#identifierId");
if (el) {
  el.value = acc.email;
  el.setAttribute("data-initial-value", acc.email);
}
const emptyFns = [() => {}, () => {}, () => {}, () => {}];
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
    emptyFns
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
  screenHits: log.filter((e) => String(e.k).startsWith("screen.")),
  dprHits: log.filter((e) => e.k === "dpr"),
  creates: log.filter((e) => e.k === "createElement").map((e) => e.v),
  log: log.slice(0, 60),
};
writeFileSync(S + "/screen_stack_probe.json", JSON.stringify(out, null, 2));
console.log(
  JSON.stringify(
    {
      bang: out.bang,
      AAAA: out.AAAA,
      len: out.len,
      creates: out.creates,
      screenN: out.screenHits.length,
      dprN: out.dprHits.length,
      firstScreen: out.screenHits[0]
        ? {
            k: out.screenHits[0].k,
            t: out.screenHits[0].t,
            stack: out.screenHits[0].stack,
          }
        : null,
      firstDpr: out.dprHits[0]
        ? { t: out.dprHits[0].t, stack: out.dprHits[0].stack }
        : null,
    },
    null,
    2
  )
);
