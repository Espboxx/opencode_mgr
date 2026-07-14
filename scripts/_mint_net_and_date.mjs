/**
 * Count Date.now, fetch/XHR, and r52 shape on pure shipped mint (no puppeteer).
 * Compare to last chrome cold same_prog evidence.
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
import {
  extractBotguardPack,
  extractWizContext,
} from "../src/botguardMint.js";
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
  "C:/Users/93715/AppData/Local/Temp/grok-goal-01f64fa3363a/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());

function decodeBang(tok) {
  if (!tok?.startsWith("!")) return null;
  let b = tok.slice(1).replace(/-/g, "+").replace(/_/g, "/");
  while (b.length % 4) b += "=";
  return Buffer.from(b, "base64");
}
function r52(tok) {
  const buf = decodeBang(tok);
  if (!buf) return null;
  for (let i = 80; i < 130 && i < buf.length - 8; i++) {
    if (buf[i] === 0x52)
      return {
        at: i,
        prev: buf.readUInt32BE(i - 4),
        next: buf.readUInt32BE(i + 1),
        hasAAAA: tok.includes("AAAA"),
        len: tok.length,
        bytes: buf.length,
        head5: buf.subarray(0, 5).toString("hex"),
        shared: buf.subarray(5, 40).toString("hex"),
      };
  }
  return null;
}

const jar = new CookieJar();
const authUrl = OPENAUTH.authorizeBase + "nd" + Math.random().toString(36).slice(2);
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
  /<script\b([^>]*)\bsrc\s*=\s*(["'])[^"']*\2([^>]*)>\s*<\/script>/gi,
  ""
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

const log = {
  dateNow: 0,
  dateCtor: 0,
  perfNow: 0,
  fetch: [],
  xhr: [],
  sendBeacon: [],
  imageSrc: [],
};

// Date hooks on window.Date
try {
  const OD = w.Date;
  const ODnow = OD.now.bind(OD);
  OD.now = function now() {
    log.dateNow++;
    return ODnow();
  };
  w.Date = function Date(...a) {
    log.dateCtor++;
    if (new.target) return Reflect.construct(OD, a, new.target);
    return OD(...a);
  };
  w.Date.now = OD.now;
  w.Date.parse = OD.parse;
  w.Date.UTC = OD.UTC;
  w.Date.prototype = OD.prototype;
} catch (e) {
  log.dateErr = e.message;
}

try {
  const op = w.performance.now.bind(w.performance);
  w.performance.now = function now() {
    log.perfNow++;
    return op();
  };
} catch {}

try {
  const of = w.fetch?.bind(w);
  if (of) {
    w.fetch = function fetch(url, init) {
      log.fetch.push({
        url: String(url).slice(0, 120),
        method: init?.method || "GET",
      });
      return of(url, init).catch((e) => {
        log.fetch.push({ err: e.message, url: String(url).slice(0, 80) });
        throw e;
      });
    };
  }
} catch {}

try {
  const XO = w.XMLHttpRequest;
  if (XO) {
    const open = XO.prototype.open;
    const send = XO.prototype.send;
    XO.prototype.open = function (m, u, ...a) {
      this.__u = u;
      this.__m = m;
      return open.call(this, m, u, ...a);
    };
    XO.prototype.send = function (...a) {
      log.xhr.push({ m: this.__m, u: String(this.__u || "").slice(0, 120) });
      return send.apply(this, a);
    };
  }
} catch {}

try {
  if (w.navigator.sendBeacon) {
    const os = w.navigator.sendBeacon.bind(w.navigator);
    w.navigator.sendBeacon = function (u, d) {
      log.sendBeacon.push({
        u: String(u).slice(0, 120),
        dLen: d?.length || d?.byteLength || 0,
      });
      return os(u, d);
    };
  }
} catch {}

// img src sets (pixel beacons)
try {
  const desc = Object.getOwnPropertyDescriptor(
    w.HTMLImageElement?.prototype || {},
    "src"
  );
  if (desc?.set) {
    Object.defineProperty(w.HTMLImageElement.prototype, "src", {
      configurable: true,
      enumerable: true,
      get: desc.get,
      set(v) {
        log.imageSrc.push(String(v).slice(0, 120));
        return desc.set.call(this, v);
      },
    });
  }
} catch {}

const el =
  w.document.querySelector("#identifierId") ||
  w.document.createElement("input");
if (!el.id) {
  el.id = "identifierId";
  w.document.body.appendChild(el);
}
el.value = acc.email;
el.setAttribute("data-initial-value", acc.email);
w.eval(pack.interpreter);
const bg = w.botguard;
const emptyFns = [() => {}, () => {}, () => {}, () => {}];
const tok = await new Promise((resolve) => {
  const t = setTimeout(() => resolve(null), 18000);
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
  }, 4500);
});

let mi = null;
if (tok?.startsWith("!")) {
  const p = buildMi613eParams({ email: acc.email, bgToken: tok, wiz });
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
  mi = assertMiAcceptsToken(await res.text());
}

// FTS self-check without host pollution: sample key APIs after mint
const ftsCheck = {};
const wFts = w.Function.prototype.toString;
for (const [n, fn] of [
  ["loadTimes", w.chrome?.loadTimes],
  ["csi", w.chrome?.csi],
  ["plugins.item", w.navigator?.plugins?.item],
  ["hasFocus", w.document?.hasFocus],
  ["perf.now", w.performance?.now],
]) {
  try {
    ftsCheck[n] = typeof fn === "function" ? wFts.call(fn).slice(0, 60) : null;
  } catch (e) {
    ftsCheck[n] = "ERR " + e.message;
  }
}

const out = {
  programHead: pack.program.slice(0, 40),
  prefix: pack.program.slice(0, 3),
  r52: r52(tok),
  mi,
  log,
  ftsCheck,
};
writeFileSync(S + "/mint_net_and_date.json", JSON.stringify(out, null, 2));
if (mi?.TL) {
  writeFileSync(
    S + "/mint-accept.json",
    JSON.stringify(
      {
        engine: "jsdom",
        bang: true,
        tokenLen: tok.length,
        hasAAAA: tok.includes("AAAA"),
        ...mi,
        via: "mint_net_and_date",
        ts: Date.now(),
      },
      null,
      2
    )
  );
}
console.log(JSON.stringify(out, null, 2));
process.exit(mi?.TL ? 0 : 3);
