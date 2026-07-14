/**
 * Count window.performance / performance.now access during first asyncSnap mint.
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
process.env.OPENCODE_MINT_HOST_PAD = "0";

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

let perfGet = 0;
let nowCalls = 0;
const sample = [];

try {
  let p = window;
  let d = Object.getOwnPropertyDescriptor(p, "performance");
  while (!d && p) {
    p = Object.getPrototypeOf(p);
    d = p && Object.getOwnPropertyDescriptor(p, "performance");
  }
  if (d?.get) {
    const g = d.get;
    Object.defineProperty(window, "performance", {
      configurable: true,
      enumerable: true,
      get() {
        perfGet++;
        if (sample.length < 40) {
          try {
            throw new Error("x");
          } catch (e) {
            sample.push({
              t: Date.now(),
              stack: String(e.stack || "")
                .split("\n")
                .slice(1, 5)
                .map((s) => s.trim()),
            });
          }
        }
        return g.call(this);
      },
    });
  }
  const perf = window.performance;
  if (perf?.now) {
    const on = perf.now.bind(perf);
    perf.now = function now() {
      nowCalls++;
      return on();
    };
  }
  const PP = window.Performance?.prototype;
  if (PP?.now) {
    const on = PP.now;
    PP.now = function now() {
      nowCalls++;
      return on.call(this);
    };
  }
} catch (e) {
  console.log("hook err", e.message);
}

// also list performance keys
const perfKeys = Object.getOwnPropertyNames(window.performance || {}).concat(
  Object.getOwnPropertyNames(Object.getPrototypeOf(window.performance || {}))
);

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
const callF = () => {
  if (fCalls >= 2 || typeof bg.f !== "function") return;
  try {
    bg.f(() => {});
    fCalls++;
  } catch {
    /* ignore */
  }
};
let polls = 0;
const pollF = () => {
  polls++;
  if (typeof bg.f === "function") {
    callF();
    setTimeout(callF, 1);
    return;
  }
  if (polls < 50) setTimeout(pollF, 0);
};
Promise.resolve().then(pollF);

let asyncSnap = null;
bg.a(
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
  [() => {}, () => {}, () => {}, () => {}]
);

await new Promise((res) => setTimeout(res, 250));
let tok = null;
if (typeof asyncSnap === "function") {
  await new Promise((resolve) => {
    const to = setTimeout(resolve, 800);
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
    };
  }
  return null;
}

const out = {
  perfGet,
  nowCalls,
  perfKeys: [...new Set(perfKeys)].sort(),
  sample: sample.slice(0, 8),
  r52: r52(tok),
  fCalls,
  hasTiming: !!window.performance?.timing,
  hasNav: !!window.performance?.navigation,
  hasGetEntries: typeof window.performance?.getEntries === "function",
  hasMemory: !!window.performance?.memory,
};

writeFileSync(S + "/perf_thrash_count.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
