/**
 * Find what thrash-reads performance on jsdom mint (r52_body_writers: ×695 vs chrome ×2).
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
import {
  createFingerprintEnv,
  CHROME_UA,
  OPENAUTH,
  WINDOW_METRICS,
  SCREEN_PROPS,
} from "../src/env.js";
import { parseAccounts } from "../src/accountParser.js";

const S =
  process.env.OPENCODE_SCRATCH ||
  "C:/Users/93715/AppData/Local/Temp/grok-goal-449fced5b757/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());
process.env.OPENCODE_BSC_LOAD_MS = "140";
process.env.OPENCODE_BLOCK_MID_IFRAME = "1";
process.env.OPENCODE_MINT_LAYOUT_EMIT = "0";

const jar = new CookieJar();
const auth =
  OPENAUTH.authorizeBase + "pt" + Math.random().toString(36).slice(2);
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

let htmlOpt = html.replace(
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

const { window } = await createFingerprintEnv({
  url: pageUrl,
  userAgent: CHROME_UA,
  html: htmlOpt,
});
for (const part of (jar.header(pageUrl) || "").split(";")) {
  const t = part.trim();
  if (t)
    try {
      window.document.cookie = t + "; path=/";
    } catch {
      /* ignore */
    }
}

const hostNow = Date.now.bind(Date);
const t0 = hostNow();
const hits = [];
const byKey = {};
const stacks = {};

function bump(k, stack) {
  byKey[k] = (byKey[k] || 0) + 1;
  if (hits.length < 80) {
    hits.push({
      t: hostNow() - t0,
      k,
      stack: (stack || "")
        .split("\n")
        .slice(2, 8)
        .map((l) => l.trim()),
    });
  }
  if (!stacks[k] && stack) {
    stacks[k] = stack
      .split("\n")
      .slice(2, 12)
      .map((l) => l.trim());
  }
}

// instrument performance object access
try {
  const perf = window.performance;
  const wrap = (name, fn) => {
    if (typeof fn !== "function") return fn;
    return function (...a) {
      let st = "";
      try {
        throw new Error("p");
      } catch (e) {
        st = String(e.stack || "");
      }
      bump("perf." + name, st);
      return fn.apply(this, a);
    };
  };
  // wrap methods
  for (const name of [
    "now",
    "getEntries",
    "getEntriesByType",
    "getEntriesByName",
    "mark",
    "measure",
    "clearMarks",
    "clearMeasures",
  ]) {
    if (typeof perf[name] === "function") {
      const orig = perf[name].bind(perf);
      perf[name] = wrap(name, orig);
    }
  }
  // wrap property gets via Proxy if possible
  try {
    const handler = {
      get(target, prop, recv) {
        if (typeof prop === "string") {
          let st = "";
          try {
            throw new Error("p");
          } catch (e) {
            st = String(e.stack || "");
          }
          bump("perf.get." + prop, st);
        }
        const v = Reflect.get(target, prop, recv);
        if (typeof v === "function") return v.bind(target);
        return v;
      },
    };
    window.performance = new Proxy(perf, handler);
  } catch {
    /* ignore */
  }
} catch (e) {
  console.log("perf hook fail", e.message);
}

// mid block lite
let iframeN = 0;
let bscSeen = false;
const oce = window.document.createElement.bind(window.document);
window.document.createElement = function (tag, ...rest) {
  const el = oce(tag, ...rest);
  if (String(tag).toLowerCase() === "iframe") {
    iframeN++;
    if (bscSeen && iframeN >= 2 && hostNow() - t0 < 800 && iframeN < 3) {
      el.__fpMidBlocked = true;
      try {
        Object.defineProperty(el, "src", {
          configurable: true,
          set() {},
          get() {
            return "";
          },
        });
      } catch {
        /* ignore */
      }
      setTimeout(() => {
        try {
          if (el.parentNode) el.parentNode.removeChild(el);
        } catch {
          /* ignore */
        }
      }, 0);
    }
  }
  return el;
};
try {
  const proto = window.HTMLIFrameElement?.prototype;
  const desc = proto && Object.getOwnPropertyDescriptor(proto, "src");
  if (desc?.set) {
    const os = desc.set;
    Object.defineProperty(proto, "src", {
      configurable: true,
      enumerable: true,
      get: desc.get,
      set(v) {
        if (/bscframe/i.test(String(v ?? ""))) bscSeen = true;
        if (this.__fpMidBlocked) return;
        return os.call(this, v);
      },
    });
  }
} catch {
  /* ignore */
}

try {
  window.setTimeout(() => {}, 16000);
  window.setTimeout(() => {}, 3000);
  window.setTimeout(() => {}, 5500);
  window.setTimeout(() => {}, 30000);
} catch {
  /* ignore */
}

window.eval(pack.interpreter);
const bg = window.botguard;
let id = window.document.querySelector("#identifierId");
if (!id) {
  id = window.document.createElement("input");
  id.id = "identifierId";
  id.type = "text";
  window.document.body.appendChild(id);
}
id.value = acc.email;
id.setAttribute("data-initial-value", acc.email);

let fCalls = 0;
let saw15 = false;
const nLog = [];
const ap = window.Array.prototype.push;
window.Array.prototype.push = function (...args) {
  const r = ap.apply(this, args);
  try {
    if (!saw15 && args[0] === 15 && typeof bg.f === "function") {
      saw15 = true;
      Promise.resolve().then(() => {
        const callF = () => {
          if (fCalls >= 2) return;
          try {
            const of = bg.f.bind(bg);
            bg.f = function (...a) {
              if (typeof a[0] === "function") {
                const W = a[0];
                a[0] = function (q, n, ...rest) {
                  nLog.push(
                    Array.isArray(n)
                      ? n
                          .slice(0, 8)
                          .map((x) =>
                            typeof x === "number" ? Math.round(x) : typeof x
                          )
                      : null
                  );
                  return W(q, n, ...rest);
                };
              }
              return of(...a);
            };
            bg.f(() => {});
            fCalls++;
          } catch {
            /* ignore */
          }
        };
        callF();
        setTimeout(callF, 1);
      });
    }
  } catch {
    /* ignore */
  }
  return r;
};

let asyncSnap = null;
const empty = [() => {}, () => {}, () => {}, () => {}];
const ret = bg.a(
  pack.program,
  (s) => {
    if (typeof s === "function") asyncSnap = s;
  },
  true,
  undefined,
  () => {},
  [[], []],
  "",
  false,
  empty
);

await new Promise((r) => setTimeout(r, 3200));
let tok = null;
if (typeof asyncSnap === "function") {
  await new Promise((resolve) => {
    const to = setTimeout(resolve, 1000);
    try {
      asyncSnap((s) => {
        if (typeof s === "string" && s.startsWith("!")) tok = s;
        clearTimeout(to);
        resolve();
      }, [null, null, null, null]);
    } catch {
      clearTimeout(to);
      resolve();
    }
  });
}

function r52(t) {
  if (!t?.startsWith("!")) return null;
  let b = t.slice(1).replace(/-/g, "+").replace(/_/g, "/");
  while (b.length % 4) b += "=";
  const buf = Buffer.from(b, "base64");
  for (let i = 85; i < 140 && i < buf.length - 8; i++) {
    if (buf[i] !== 0x52) continue;
    const next = buf.readUInt32BE(i + 1);
    if (next <= 0 || next > 4000) continue;
    return {
      prev: buf.readUInt32BE(i - 4),
      next,
      bodyLen: Math.max(0, next - 6),
      AAAA: t.includes("AAAA"),
      len: t.length,
    };
  }
  return null;
}

const out = {
  byKey,
  total: Object.values(byKey).reduce((a, b) => a + b, 0),
  stacks,
  hitsSample: hits.slice(0, 30),
  nLog,
  fCalls,
  saw15,
  r52: r52(tok),
  bang: !!tok?.startsWith("!"),
};
writeFileSync(S + "/perf_thrash.json", JSON.stringify(out, null, 2));
console.log(
  JSON.stringify(
    {
      total: out.total,
      byKey,
      topStacks: Object.fromEntries(
        Object.entries(stacks).map(([k, v]) => [k, v.slice(0, 6)])
      ),
      r52: out.r52,
      fCalls,
      nLog,
    },
    null,
    2
  )
);
