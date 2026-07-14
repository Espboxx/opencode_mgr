/**
 * Decode where BG F()/I() delay argument x comes from (setTimeout(W,x)).
 * Chrome TL path never hits setTimeout(0) from interpreter; jsdom does.
 */
import { writeFileSync } from "node:fs";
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
import { readFileSync } from "node:fs";

const S =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-449fced5b757/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());

const jar = new CookieJar();
const authUrl =
  OPENAUTH.authorizeBase + "dx" + Math.random().toString(36).slice(2);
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
const i = pack.interpreter;

const fAt = i.indexOf(
  "F=function(K,E,h,X,Z,G,x,N,C,p,g,q,n,m,A,O,c,u,l,Y,R,M)"
);
const iAt = i.indexOf("I=function(K,E,h,X,Z,G,x,N,C,p)");
const fEnd = i.indexOf("D=this||self", fAt);
const fBody = i.slice(fAt, fEnd > 0 ? fEnd : fAt + 5000);
writeFileSync(S + "/bg_F_function.txt", fBody);

// Live hook: intercept bg.a and wrap to log args, especially delay-related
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
const hostNow = Date.now.bind(Date);
const t0 = hostNow();
const push = (k, v) => {
  if (log.length < 200) log.push({ t: hostNow() - t0, k, v });
};

// Hook setTimeout to capture x and stack when 0/30000
const oST = w.setTimeout.bind(w);
w.setTimeout = function (cb, ms, ...rest) {
  const m = Number(ms);
  if (m === 0 || m === 30000 || m === 10000) {
    let stack = "";
    try {
      stack = new Error("st").stack || "";
    } catch {
      /* ignore */
    }
    let cbSrc = "";
    try {
      cbSrc = Function.prototype.toString.call(cb).slice(0, 120);
    } catch {
      /* ignore */
    }
    push("setTimeout", {
      ms: m,
      cbSrc,
      lines: String(stack)
        .split("\n")
        .slice(1, 6)
        .map((s) => s.trim().slice(0, 100)),
    });
  }
  return oST(cb, ms, ...rest);
};

// Hook requestIdleCallback
if (typeof w.requestIdleCallback === "function") {
  const oRIC = w.requestIdleCallback.bind(w);
  w.requestIdleCallback = function (cb, opts) {
    push("requestIdleCallback", {
      timeout: opts?.timeout,
      cbSrc: (() => {
        try {
          return Function.prototype.toString.call(cb).slice(0, 80);
        } catch {
          return "";
        }
      })(),
    });
    return oRIC(cb, opts);
  };
}

w.eval(pack.interpreter);
const bg = w.botguard || w[pack.globalName];

// Wrap bg.a to log all args types/lengths
const origA = bg.a.bind(bg);
bg.a = function (...args) {
  push("bg.a", {
    n: args.length,
    types: args.map((a) =>
      a == null
        ? String(a)
        : typeof a === "function"
          ? "fn:" + (a.name || "anon")
          : typeof a === "string"
            ? "str:" + a.length + ":" + a.slice(0, 20)
            : typeof a === "boolean"
              ? "bool:" + a
              : Array.isArray(a)
                ? "arr:" + a.length
                : typeof a
    ),
    // arg index 5 often delay-ish in F(G,K,5,E,X,Z,h,x,...) via I
    a5: args[5],
    a2: args[2],
    a3: typeof args[3],
  });
  return origA(...args);
};

// Also wrap pOa_ if present
for (const name of Object.keys(bg)) {
  if (typeof bg[name] === "function" && /_/.test(name)) {
    const orig = bg[name].bind(bg);
    bg[name] = function (...args) {
      push("bg." + name, {
        n: args.length,
        types: args.map((a) =>
          a == null
            ? String(a)
            : typeof a === "function"
              ? "fn"
              : typeof a === "string"
                ? "str:" + a.length
                : typeof a === "number"
                  ? "num:" + a
                  : Array.isArray(a)
                    ? "arr:" + JSON.stringify(a).slice(0, 40)
                    : typeof a
        ),
      });
      return orig(...args);
    };
  }
}

const idEl = w.document.querySelector("#identifierId");
if (idEl) {
  idEl.value = acc.email;
  idEl.setAttribute("data-initial-value", acc.email);
}
log.length = 0;

const emptyFns = [() => {}, () => {}, () => {}, () => {}];
const tok = await new Promise((resolve) => {
  const t = setTimeout(() => resolve(null), 14000);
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

// Parse I() call path: I(K,E,h,X,Z,G,x,...) where x is delay
// From source: I=function(K,E,h,X,Z,G,x,N,C,p){ return F.call(this,G,K,5,E,X,Z,h,x,N,C,p); }
// So F gets x as 8th param (0-based index 7 in F's params after this: K=G, E=K, h=5, X=E, Z=X, G=Z, x=h, N=x ...)
// Wait: F.call(this, G, K, 5, E, X, Z, h, x, N, C, p)
// F params: K,E,h,X,Z,G,x,N,C,p,...
// So F.K=G, F.E=K, F.h=5, F.X=E, F.Z=X, F.G=Z, F.x=h, F.N=x, ...
// Delay x in F is the 7th formal = argument `h` from I = 3rd arg to I/bg.a!
// bg.a(program, cb, true, undefined, ...) → I(K=program, E=cb, h=true, ...)
// Then F.x = h = true (boolean)!
// Boolean true as delay? setTimeout(fn, true) → setTimeout(fn, 1) in JS!
// But we see setTimeout(0)... so x is something else.
//
// Re-read: F.call(this, G, K, 5, E, X, Z, h, x, N, C, p)
// I(K,E,h,X,Z,G,x,N,C,p)
// F.K = G (I's 6th)
// F.E = K (I's 1st = program)
// F.h = 5 (literal)
// F.X = E (cb)
// F.Z = X
// F.G = Z
// F.x = h (I's 3rd = true from a(prog,cb,true,...))
// F.N = x (I's 7th)
//
// setTimeout(..., x) uses F.x which is I's h = true → coerced to 1, not 0!
// But we observed ms:0. So either:
// 1) different code path
// 2) x is reassigned inside F
// 3) the setTimeout(0) is from the idle fallback d=function(K){setTimeout(K,0)} not from (y(),setTimeout)(...,x)

const out = {
  bang: tok?.startsWith("!"),
  len: tok?.length,
  AAAA: tok?.includes("AAAA"),
  log,
  timeouts: log.filter((e) => e.k === "setTimeout"),
  ric: log.filter((e) => e.k === "requestIdleCallback"),
  bga: log.filter((e) => e.k === "bg.a" || String(e.k).startsWith("bg.")),
  fAt,
  iAt,
  fBodyHead: fBody.slice(0, 800),
  // note on delay mapping
  note:
    "I→F maps F.x = I.h = a() arg2 (true). setTimeout(fn,true)→1ms. Observed 0 is likely idle-fallback d=setTimeout(K,0) not F.x path.",
};
writeFileSync(S + "/decode_bg_delay_x.json", JSON.stringify(out, null, 2));
console.log(
  JSON.stringify(
    {
      bang: out.bang,
      len: out.len,
      AAAA: out.AAAA,
      timeouts: out.timeouts,
      ric: out.ric,
      bga: out.bga.slice(0, 10),
      note: out.note,
    },
    null,
    2
  )
);
