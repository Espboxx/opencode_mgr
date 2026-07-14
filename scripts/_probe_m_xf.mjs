/**
 * Probe: who calls bg.f / G.f before bsc load? Does that set M→setTimeout(x)?
 * Extra early iframe is created after setTimeout(0) from M on success path.
 * Chrome path_c: no setTimeout(0). jsdom: setTimeout(0) → W(q,n) → extra iframe.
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
  OPENAUTH.authorizeBase + "mxf" + Math.random().toString(36).slice(2);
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
      .slice(1, 8);
  }
};
const mark = (k, v) => log.push({ t: Date.now() - t0, k, v });

// Hook setTimeout for 0 and all
const oST = w.setTimeout.bind(w);
w.setTimeout = function (cb, ms, ...rest) {
  if (ms === 0 || ms === undefined) {
    mark("setTimeout0", {
      ms,
      src: String(cb).slice(0, 60),
      stack: stack(),
    });
  } else if (log.filter((e) => e.k === "setTimeout").length < 10) {
    mark("setTimeout", { ms });
  }
  return oST(cb, ms, ...rest);
};

const oce = w.document.createElement.bind(w.document);
let iframeN = 0;
w.document.createElement = function (tag, ...rest) {
  const el = oce(tag, ...rest);
  if (String(tag).toLowerCase() === "iframe") {
    const id = iframeN++;
    mark("iframe.create", { id, stack: stack().slice(0, 6) });
  }
  return el;
};

w.eval(pack.interpreter);
const bg = w.botguard;
if (!bg?.a) {
  writeFileSync(S + "/probe_m_xf.json", JSON.stringify({ err: "no a" }));
  process.exit(1);
}

// Hook bg.f and any *Oa_ after a is installed
const hookF = (obj, name) => {
  try {
    const o = obj[name];
    if (typeof o !== "function" || o.__fpHooked) return;
    const wrapped = function (...args) {
      mark("call." + name, {
        n: args.length,
        types: args.map((a) =>
          a === null
            ? "null"
            : a === undefined
              ? "undefined"
              : typeof a === "function"
                ? "fn:" + (a.name || "anon")
                : typeof a === "string"
                  ? "str:" + a.length
                  : typeof a === "number"
                    ? "num:" + a
                    : typeof a === "boolean"
                      ? "bool:" + a
                      : Array.isArray(a)
                        ? "arr:" + a.length
                        : typeof a
        ),
        stack: stack().slice(0, 6),
      });
      return o.apply(this, args);
    };
    wrapped.__fpHooked = true;
    obj[name] = wrapped;
  } catch {
    /* ignore */
  }
};

// Poll for f / keys after a starts
const el = w.document.querySelector("#identifierId");
if (el) {
  el.value = acc.email;
  el.setAttribute("data-initial-value", acc.email);
}

const emptyFns = [() => {}, () => {}, () => {}, () => {}];
const CALL_F = process.env.OPENCODE_MINT_CALL_F !== "0";

const tok = await new Promise((resolve) => {
  const t = setTimeout(() => resolve(null), 16000);
  let snap = null;
  // hook keys present before a
  mark("pre.a.keys", Object.keys(bg));
  for (const k of Object.keys(bg)) hookF(bg, k);

  const ret = bg.a(
    pack.program,
    function (asyncSnap) {
      mark("asyncSnap.reg", { type: typeof asyncSnap });
      if (typeof asyncSnap === "function") snap = asyncSnap;
    },
    true,
    undefined,
    () => {},
    [[], []],
    "",
    false,
    emptyFns
  );
  mark("post.a.keys", Object.keys(bg));
  mark("post.a.ret", {
    isArr: Array.isArray(ret),
    len: Array.isArray(ret) ? ret.length : null,
    t0: typeof ret?.[0],
  });
  for (const k of Object.keys(bg)) hookF(bg, k);

  if (CALL_F && typeof bg.f === "function") {
    mark("explicit.bg.f", {});
    try {
      bg.f(() => {});
    } catch (e) {
      mark("bg.f.err", e.message);
    }
  }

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
  callF: CALL_F,
  bang: !!tok?.startsWith("!"),
  AAAA: !!tok?.includes("AAAA"),
  len: tok?.length,
  iframeN,
  setTimeout0N: log.filter((e) => e.k === "setTimeout0").length,
  fCalls: log.filter((e) => String(e.k).startsWith("call.")),
  timeline: log,
};
writeFileSync(S + "/probe_m_xf.json", JSON.stringify(out, null, 2));
console.log(
  JSON.stringify(
    {
      callF: CALL_F,
      bang: out.bang,
      AAAA: out.AAAA,
      len: out.len,
      iframeN,
      setTimeout0N: out.setTimeout0N,
      fCalls: out.fCalls.map((e) => ({
        t: e.t,
        k: e.k,
        types: e.v?.types,
        stack0: e.v?.stack?.[0],
      })),
      st0: log
        .filter((e) => e.k === "setTimeout0")
        .map((e) => ({ t: e.t, src: e.v?.src, stack: e.v?.stack?.slice(0, 4) })),
      iframes: log
        .filter((e) => e.k === "iframe.create")
        .map((e) => ({ t: e.t, id: e.v?.id, stack: e.v?.stack?.slice(0, 4) })),
    },
    null,
    2
  )
);
