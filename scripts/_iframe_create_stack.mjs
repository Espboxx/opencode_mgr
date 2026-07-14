/**
 * Capture stack for each createElement('iframe') during mint.
 * chrome-devtools: iframe×2 (early bsc + late phase). jsdom: ×3 (extra mid).
 */
import { readFileSync, writeFileSync } from "node:fs";
import {
  CookieJar,
  resolveProxy,
  installProxy,
  jarFetch,
  absUrl,
  batchUrl,
  batchBody,
  googleBatch,
} from "../src/httpJar.js";
import { extractBotguardPack, extractWizContext } from "../src/botguardMint.js";
import {
  createFingerprintEnv,
  CHROME_UA,
  OPENAUTH,
  RPC,
} from "../src/env.js";
import {
  assertMiAcceptsToken,
  buildMi613eParams,
} from "../src/protocolLoginZero.js";
import { parseAccounts } from "../src/accountParser.js";

const S =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-9fa9d0f211cd/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());

const jar = new CookieJar();
const authUrl =
  OPENAUTH.authorizeBase + "tics" + Math.random().toString(36).slice(2);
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
const wiz = extractWizContext(html, pageUrl);
const shell = html.replace(
  /<script\b([^>]*)\bsrc\s*=\s*(["'])([^"']*)\2([^>]*)>\s*<\/script>/gi,
  (full, pre, q, src, post) => {
    const attrs = String(pre) + String(post);
    if (/\bid\s*=\s*["']base-js["']/i.test(attrs)) return full;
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
    } catch {}
}
Object.defineProperty(w, "outerWidth", { configurable: true, get: () => 1540 });
Object.defineProperty(w, "outerHeight", { configurable: true, get: () => 1054 });
Object.defineProperty(w, "innerWidth", { configurable: true, get: () => 1525 });
Object.defineProperty(w, "innerHeight", { configurable: true, get: () => 904 });

const creates = [];
const t0 = Date.now();
const origCE = w.document.createElement.bind(w.document);
w.document.createElement = function (tag, ...rest) {
  const el = origCE(tag, ...rest);
  if (String(tag).toLowerCase() === "iframe") {
    let stack = null;
    try {
      throw new Error("iframe-create");
    } catch (e) {
      stack = String(e.stack)
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 15);
    }
    // snapshot existing iframes at create time
    const existing = [...w.document.querySelectorAll("iframe")].map((f) => {
      let cw = null;
      try {
        cw = {
          href: String(f.contentWindow?.location?.href || "").slice(0, 80),
          rs: f.contentDocument?.readyState,
          sameDate: f.contentWindow?.Date === w.Date,
          sameFn: f.contentWindow?.Function === w.Function,
          hasCw: !!f.contentWindow,
        };
      } catch (e) {
        cw = { err: String(e).slice(0, 40) };
      }
      return { src: String(f.src || "").slice(0, 80), cw };
    });
    creates.push({
      n: creates.length,
      t: Date.now() - t0,
      stack,
      existingIframes: existing,
      existingN: existing.length,
    });
    // observe src later
    try {
      const d = Object.getOwnPropertyDescriptor(
        w.HTMLIFrameElement.prototype,
        "src"
      );
      if (d?.set) {
        Object.defineProperty(el, "src", {
          configurable: true,
          set(v) {
            creates[creates.length - 1].src = String(v).slice(0, 100);
            return d.set.call(this, v);
          },
          get() {
            return d.get.call(this);
          },
        });
      }
    } catch {}
  }
  return el;
};

// also track bscframe load count from BG's perspective
let loadHits = 0;
try {
  const proto = w.HTMLIFrameElement.prototype;
  const desc = Object.getOwnPropertyDescriptor(proto, "src");
  // after env hooks, listen on document for load capture
  w.document.addEventListener(
    "load",
    (ev) => {
      try {
        if (String(ev.target?.tagName || "").toLowerCase() === "iframe") {
          loadHits++;
        }
      } catch {}
    },
    true
  );
} catch {}

w.eval(pack.interpreter);
const bg = w.botguard;
let el = w.document.querySelector("#identifierId");
if (!el) {
  el = origCE("input");
  el.id = "identifierId";
  w.document.body.appendChild(el);
}
el.value = acc.email;
el.setAttribute("data-initial-value", acc.email);
creates.length = 0;
loadHits = 0;

const emptyFns = [() => {}, () => {}, () => {}, () => {}];
const jTok = await new Promise((resolve) => {
  const t = setTimeout(() => resolve(null), 16000);
  let snap = null;
  try {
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
  } catch (e) {
    clearTimeout(t);
    return resolve("ERR:" + e.message);
  }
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

const p = buildMi613eParams({ email: acc.email, bgToken: jTok, wiz });
const url = batchUrl({
  rpcids: RPC.email,
  sourcePath: RPC.sourceIdentifier,
  fSid: wiz.fSid,
  bl: wiz.bl,
  dsh: wiz.dsh,
  hl: "zh-CN",
});
const body = batchBody(RPC.email, p, wiz.at);
const res = await googleBatch(jar, {
  url,
  dsh: wiz.dsh,
  body,
  referer: pageUrl,
});
const mi = { status: res.status, ...assertMiAcceptsToken(await res.text()) };

const out = {
  mi,
  bang: jTok?.startsWith?.("!"),
  loadHits,
  creates: creates.map((c) => ({
    n: c.n,
    t: c.t,
    src: c.src || null,
    existingN: c.existingN,
    existingIframes: c.existingIframes,
    // keep stack frames that look like BG / eval, drop node internals
    stack: (c.stack || []).filter(
      (s) =>
        !s.includes("node_modules") &&
        !s.includes("node:internal") &&
        !s.includes("_iframe_create_stack")
    ),
  })),
};
writeFileSync(S + "/iframe_create_stack.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
