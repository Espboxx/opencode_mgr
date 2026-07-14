/**
 * After Date.now path ship: log all XHR/fetch during mint; watch browserinfo.
 * Prefer AOa program. Write mint-accept if TL.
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
  for (let i = 80; i < 140 && i < buf.length - 8; i++) {
    if (buf[i] === 0x52)
      return {
        at: i,
        prev: buf.readUInt32BE(i - 4),
        next: buf.readUInt32BE(i + 1),
        hasAAAA: tok.includes("AAAA"),
        len: tok.length,
      };
  }
  return { hasAAAA: tok?.includes("AAAA"), len: tok?.length };
}

const jar = new CookieJar();
const authUrl =
  OPENAUTH.authorizeBase + "bi" + Math.random().toString(36).slice(2);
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
  xhr: [],
  fetch: [],
  beacon: [],
  img: [],
  json: [],
  dateNow: 0,
  dateBare: 0,
  keys: null,
};

// Count Date via wrap layer (observe bare construct)
try {
  const Orig = w.Date;
  const origNow = Orig.now.bind(Orig);
  function DateObs(...args) {
    if (new.target) {
      if (args.length === 0) {
        log.dateBare++;
        log.dateNow++;
        return Reflect.construct(Orig, [origNow()], new.target);
      }
      return Reflect.construct(Orig, args, new.target);
    }
    log.dateBare++;
    log.dateNow++;
    return Orig();
  }
  DateObs.now = function now() {
    log.dateNow++;
    return origNow();
  };
  DateObs.parse = Orig.parse;
  DateObs.UTC = Orig.UTC;
  DateObs.prototype = Orig.prototype;
  DateObs.__fpDateNowPath = true;
  w.Date = DateObs;
} catch (e) {
  log.dateErr = e.message;
}

try {
  const XO = w.XMLHttpRequest;
  const open = XO.prototype.open;
  const send = XO.prototype.send;
  XO.prototype.open = function (m, u, ...a) {
    this.__m = m;
    this.__u = u;
    return open.call(this, m, u, ...a);
  };
  XO.prototype.send = function (body) {
    log.xhr.push({
      m: this.__m,
      u: String(this.__u || "").slice(0, 200),
      body: body != null ? String(body).slice(0, 160) : "",
    });
    // For browserinfo — return empty 200 if jsdom would fail
    return send.call(this, body);
  };
} catch {}

try {
  const of = w.fetch?.bind(w);
  if (of) {
    w.fetch = async (u, init) => {
      log.fetch.push({
        u: String(u).slice(0, 200),
        m: init?.method || "GET",
        body: init?.body != null ? String(init.body).slice(0, 120) : "",
      });
      return of(u, init);
    };
  }
} catch {}

try {
  const os = w.navigator.sendBeacon?.bind(w.navigator);
  if (os)
    w.navigator.sendBeacon = (u, d) => {
      log.beacon.push({
        u: String(u).slice(0, 200),
        d: d != null ? String(d).slice(0, 120) : "",
      });
      return os(u, d);
    };
} catch {}

try {
  const ojs = w.JSON.stringify.bind(w.JSON);
  w.JSON.stringify = (v, ...a) => {
    const s = ojs(v, ...a);
    if (s.length > 40 && log.json.length < 20)
      log.json.push({ len: s.length, head: s.slice(0, 160) });
    return s;
  };
} catch {}

try {
  const desc = Object.getOwnPropertyDescriptor(
    w.HTMLImageElement.prototype,
    "src"
  );
  if (desc?.set) {
    Object.defineProperty(w.HTMLImageElement.prototype, "src", {
      configurable: true,
      enumerable: true,
      get: desc.get,
      set(v) {
        log.img.push(String(v).slice(0, 160));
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
log.keys = bg ? Object.keys(bg) : null;
const emptyFns = [() => {}, () => {}, () => {}, () => {}];

// Prefer AOa_ method if present (chrome cold uses a after cold AOa_)
const method = typeof bg?.a === "function" ? "a" : null;
const tok = await new Promise((resolve) => {
  const t = setTimeout(() => resolve(null), 18000);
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
  }, 5000);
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
  mi = {
    status: res.status,
    ...assertMiAcceptsToken(await res.text()),
  };
}

const out = {
  programHead: pack.program.slice(0, 40),
  prefix: pack.program.slice(0, 3),
  programLen: pack.program.length,
  method,
  r52: r52(tok),
  mi,
  log: {
    dateNow: log.dateNow,
    dateBare: log.dateBare,
    keys: log.keys,
    xhr: log.xhr,
    fetch: log.fetch,
    beacon: log.beacon,
    img: log.img,
    json: log.json,
  },
};
writeFileSync(S + "/browserinfo_hook.json", JSON.stringify(out, null, 2));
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
        via: "browserinfo_hook",
        ts: Date.now(),
      },
      null,
      2
    )
  );
}
console.log(JSON.stringify(out, null, 2));
process.exit(mi?.TL ? 0 : 3);
