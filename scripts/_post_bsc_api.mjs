/**
 * Log host API hits in the first 100ms after bscframe load (window for mid iframe).
 * Find what triggers PO iframe create on jsdom but not chrome.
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
process.env.OPENCODE_MINT_CALL_F = "0";
installProxy(resolveProxy());

const jar = new CookieJar();
const auth =
  OPENAUTH.authorizeBase + "pba" + Math.random().toString(36).slice(2);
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

const log = [];
const t0 = Date.now();
let bscLoadedAt = null;
const mark = (k, v) => {
  const t = Date.now() - t0;
  // only keep post-bsc window + creates always
  if (
    bscLoadedAt == null ||
    t - bscLoadedAt < 150 ||
    k === "iframe" ||
    k === "bsc.load" ||
    k === "n"
  ) {
    if (log.length < 200) log.push({ t, k, v });
  }
};

// wrap many APIs
const wrapGet = (obj, key, label) => {
  try {
    const d = Object.getOwnPropertyDescriptor(obj, key);
    if (!d?.get) return;
    const g = d.get;
    Object.defineProperty(obj, key, {
      configurable: true,
      enumerable: d.enumerable,
      get: function () {
        const v = g.call(this);
        mark(label || key, typeof v === "number" ? v : String(v).slice(0, 40));
        return v;
      },
    });
  } catch {
    /* ignore */
  }
};
const wrapFn = (obj, key, label) => {
  try {
    const o = obj[key];
    if (typeof o !== "function" || o.__h) return;
    const wfn = function (...a) {
      mark(label || key, a[0] != null ? String(a[0]).slice(0, 40) : "");
      return o.apply(this, a);
    };
    wfn.__h = true;
    obj[key] = wfn;
  } catch {
    /* ignore */
  }
};

for (const k of [
  "devicePixelRatio",
  "innerWidth",
  "innerHeight",
  "outerWidth",
  "outerHeight",
]) {
  wrapGet(w, k, "win." + k);
}
if (w.Screen?.prototype) {
  for (const k of [
    "width",
    "height",
    "availWidth",
    "availHeight",
    "colorDepth",
    "pixelDepth",
  ]) {
    wrapGet(w.Screen.prototype, k, "screen." + k);
  }
}
wrapFn(w.document, "createElement", "createElement");
wrapFn(w.document, "getElementsByTagName", "getElementsByTagName");
wrapFn(w.document, "querySelector", "querySelector");
wrapFn(w.document, "querySelectorAll", "querySelectorAll");
try {
  const OF = w.Function.prototype.toString;
  w.Function.prototype.toString = function () {
    mark("Function.toString", this.name || "anon");
    return OF.call(this);
  };
} catch {
  /* ignore */
}
try {
  const OD = w.Date.now.bind(w.Date);
  w.Date.now = function now() {
    mark("Date.now", 1);
    return OD();
  };
} catch {
  /* ignore */
}
try {
  const MR = w.Math.random.bind(w.Math);
  w.Math.random = function random() {
    mark("Math.random", 1);
    return MR();
  };
} catch {
  /* ignore */
}
try {
  if (w.Worker) {
    const OW = w.Worker;
    w.Worker = function (...a) {
      mark("Worker", String(a[0]).slice(0, 40));
      return new OW(...a);
    };
  }
} catch {
  /* ignore */
}
try {
  if (w.Blob) {
    const OB = w.Blob;
    w.Blob = function (...a) {
      mark("Blob", a[0]?.length || 0);
      return new OB(...a);
    };
  }
} catch {
  /* ignore */
}
try {
  if (w.URL?.createObjectURL) {
    const o = w.URL.createObjectURL.bind(w.URL);
    w.URL.createObjectURL = function (...a) {
      mark("createObjectURL", 1);
      return o(...a);
    };
  }
} catch {
  /* ignore */
}

let iframeN = 0;
const oce = w.document.createElement.bind(w.document);
w.document.createElement = function (tag, ...rest) {
  const el = oce(tag, ...rest);
  if (String(tag).toLowerCase() === "iframe") {
    const id = iframeN++;
    mark("iframe", { id });
    el.addEventListener(
      "load",
      () => {
        if (id === 0) {
          bscLoadedAt = Date.now() - t0;
          mark("bsc.load", {
            dpr: el.contentWindow?.devicePixelRatio,
            sealed: !!el.contentWindow?.__fpIframeSealed,
          });
        }
      },
      true
    );
  } else {
    mark("createElement", String(tag).toLowerCase());
  }
  return el;
};

const codes = new Set([15, 29, 82, 60, 64, 66, 35]);
const ap = w.Array.prototype.push;
w.Array.prototype.push = function (...args) {
  try {
    if (typeof args[0] === "number" && codes.has(args[0])) {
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
  }, 2000); // shorter — we care early window
});

const out = {
  bang: !!tok?.startsWith("!"),
  AAAA: !!tok?.includes("AAAA"),
  len: tok?.length,
  iframeN,
  bscLoadedAt,
  // events from bsc load -20 to +120
  window: log.filter(
    (e) =>
      bscLoadedAt == null ||
      (e.t >= bscLoadedAt - 5 && e.t <= bscLoadedAt + 120) ||
      e.k === "iframe" ||
      e.k === "n" ||
      e.k === "bsc.load"
  ),
};
writeFileSync(S + "/post_bsc_api.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
