/**
 * Same probe count instrumentation on jsdom mint — compare to chrome_probe_counts.
 */
import { readFileSync, writeFileSync } from "node:fs";
import {
  CookieJar, resolveProxy, installProxy, jarFetch, absUrl, batchUrl, batchBody, googleBatch,
} from "../src/httpJar.js";
import { extractBotguardPack, extractWizContext } from "../src/botguardMint.js";
import { createFingerprintEnv, OPENAUTH, RPC } from "../src/env.js";
import { assertMiAcceptsToken, buildMi613eParams } from "../src/protocolLoginZero.js";
import { parseAccounts } from "../src/accountParser.js";

const SCRATCH =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());

const jar = new CookieJar();
const authUrl = OPENAUTH.authorizeBase + "jp" + Math.random().toString(36).slice(2);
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
const wiz = extractWizContext(html, pageUrl);
const pack = extractBotguardPack(html);
const cookie = jar.header(pageUrl);

const { window: w } = await createFingerprintEnv({ url: pageUrl });
for (const part of (cookie || "").split(";")) {
  const t = part.trim();
  if (t) try { w.document.cookie = t + "; path=/"; } catch {}
}

const counts = Object.create(null);
const samples = Object.create(null);
const bump = (k, v) => {
  counts[k] = (counts[k] || 0) + 1;
  if (samples[k] === undefined) {
    try {
      samples[k] =
        v === null || v === undefined
          ? String(v)
          : typeof v === "function"
            ? "fn:" + (v.name || "")
            : typeof v === "object"
              ? "obj"
              : String(v).slice(0, 100);
    } catch {
      samples[k] = "?";
    }
  }
};

// Instrument own descriptors on navigator (jsdom has many on instance)
const nav = w.navigator;
for (const key of Object.getOwnPropertyNames(nav)) {
  try {
    const d = Object.getOwnPropertyDescriptor(nav, key);
    if (!d) continue;
    if (d.get) {
      Object.defineProperty(nav, key, {
        configurable: true,
        enumerable: true,
        get() {
          const v = d.get.call(this);
          bump("nav." + key, v);
          return v;
        },
      });
    }
  } catch {}
}
// also prototype
const navProto = Object.getPrototypeOf(nav);
if (navProto) {
  for (const key of Object.getOwnPropertyNames(navProto)) {
    try {
      const d = Object.getOwnPropertyDescriptor(navProto, key);
      if (!d?.get) continue;
      Object.defineProperty(navProto, key, {
        configurable: true,
        enumerable: d.enumerable,
        get() {
          const v = d.get.call(this);
          bump("nav." + key, v);
          return v;
        },
      });
    } catch {}
  }
}
const scr = w.screen;
for (const key of Object.getOwnPropertyNames(scr)) {
  try {
    const d = Object.getOwnPropertyDescriptor(scr, key);
    if (d?.get) {
      Object.defineProperty(scr, key, {
        configurable: true,
        enumerable: true,
        get() {
          const v = d.get.call(this);
          bump("scr." + key, v);
          return v;
        },
      });
    }
  } catch {}
}
try {
  const pn = w.performance.now.bind(w.performance);
  w.performance.now = function () {
    bump("perf.now", 1);
    return pn();
  };
} catch {}
const og = w.HTMLCanvasElement.prototype.getContext;
w.HTMLCanvasElement.prototype.getContext = function (t, ...r) {
  bump("canvas.getContext", t);
  return og.call(this, t, ...r);
};
const OD = w.Date.now;
w.Date.now = function () {
  bump("Date.now", 1);
  return OD();
};

w.eval(pack.interpreter);
const el = w.document.createElement("input");
el.id = "identifierId";
el.type = "text";
w.document.body.appendChild(el);
el.value = acc.email;
el.setAttribute("data-initial-value", acc.email);

const token = await new Promise((resolve) => {
  const t = setTimeout(() => resolve(null), 18000);
  let snap = null;
  w.botguard.a(
    pack.program,
    (s) => {
      if (typeof s === "function") snap = s;
    },
    true,
    undefined,
    () => {},
    [[], []],
    "",
    false,
    [() => {}, () => {}, () => {}, () => {}]
  );
  setTimeout(() => {
    if (typeof snap === "function") {
      snap((tok) => {
        clearTimeout(t);
        resolve(tok);
      }, [null, null, null, null]);
    } else {
      clearTimeout(t);
      resolve(null);
    }
  }, 4000);
});

let accept = null;
if (token && String(token).startsWith("!") && token.length > 800) {
  const miParams = buildMi613eParams({ email: acc.email, bgToken: token, wiz });
  const miUrl = batchUrl({
    rpcids: RPC.email,
    sourcePath: RPC.sourceIdentifier,
    fSid: wiz.fSid,
    bl: wiz.bl,
    dsh: wiz.dsh,
    hl: "zh-CN",
  });
  const miBody = batchBody(RPC.email, miParams, wiz.at);
  const miRes = await googleBatch(jar, {
    url: miUrl,
    dsh: wiz.dsh,
    body: miBody,
    referer: pageUrl,
  });
  accept = assertMiAcceptsToken(await miRes.text());
}

const sorted = Object.entries(counts).sort((a, b) => b[1] - a[1]);
const chrome = JSON.parse(readFileSync(SCRATCH + "/chrome_probe_counts.json", "utf8"));
const chromeKeys = new Set(Object.keys(chrome.counts || {}));
const jsdomKeys = new Set(Object.keys(counts));
const onlyChrome = [...chromeKeys].filter((k) => !jsdomKeys.has(k));
const onlyJsdom = [...jsdomKeys].filter((k) => !chromeKeys.has(k));
const both = [...chromeKeys].filter((k) => jsdomKeys.has(k));

const out = {
  bang: !!(token && String(token).startsWith("!")),
  tokenLen: token?.length,
  accept,
  top: sorted.slice(0, 40),
  onlyChrome,
  onlyJsdom,
  both,
  samples,
};
writeFileSync(SCRATCH + "/jsdom_probe_counts.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
