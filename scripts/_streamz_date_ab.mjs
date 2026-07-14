/**
 * Pure jsdom mint: capture Date.now vs Date ctor, JSON.stringify streamz,
 * generate_204, and r52 size. Optionally force more Date.now reads.
 * No puppeteer — research only for residual close.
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
  mintBotguardToken,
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
  "C:/Users/93715/AppData/Local/Temp/grok-goal-449fced5b757/implementer";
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
        bytes: buf.length,
      };
  }
  return {
    hasAAAA: tok?.includes("AAAA"),
    len: tok?.length,
    bytes: buf?.length,
  };
}

async function mi(jar, tok, wiz, pageUrl) {
  if (!tok?.startsWith("!")) return { err: "no bang" };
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
  return { status: res.status, ...assertMiAcceptsToken(await res.text()) };
}

async function session() {
  const jar = new CookieJar();
  const authUrl =
    OPENAUTH.authorizeBase + "sd" + Math.random().toString(36).slice(2);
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
  return {
    jar,
    html,
    pageUrl,
    pack: extractBotguardPack(html),
    wiz: extractWizContext(html, pageUrl),
  };
}

/**
 * Mint inside createFingerprintEnv with deep Date + JSON + Image hooks.
 * mode:
 *  - baseline: observe only
 *  - forceDate: make Date constructor call Date.now (chrome uses now path)
 *  - forceDate+perf: also ensure performance.now -> Date.now
 */
async function mintVariant(mode, sess) {
  const shell = sess.html.replace(
    /<script\b([^>]*)\bsrc\s*=\s*(["'])[^"']*\2([^>]*)>\s*<\/script>/gi,
    ""
  );
  const { window: w } = await createFingerprintEnv({
    url: sess.pageUrl,
    html: shell,
    userAgent: CHROME_UA,
  });
  for (const part of (sess.jar.header(sess.pageUrl) || "").split(";")) {
    const t = part.trim();
    if (t)
      try {
        w.document.cookie = t + "; path=/";
      } catch {}
  }

  const log = {
    mode,
    dateNow: 0,
    dateCtor: 0,
    dateCtorWithArgs: 0,
    perfNow: 0,
    json: [],
    streamz: 0,
    img: [],
    beacon: [],
    fetch: [],
    xhr: [],
  };

  // ---- Date instrumentation / force ----
  try {
    const OD = w.Date;
    const ODnow = OD.now.bind(OD);
    const ODparse = OD.parse?.bind(OD);
    const ODUTC = OD.UTC?.bind(OD);

    if (mode === "forceDate" || mode === "forceDate+perf") {
      // Chrome path: BG prefers Date.now. Make Date() without args also hit now,
      // and Date(ms) still works. Count every now.
      function now() {
        log.dateNow++;
        return ODnow();
      }
      function DateWrapped(...args) {
        if (new.target) {
          log.dateCtor++;
          if (args.length === 0) {
            // bare new Date() — chrome still may call now internally; force count
            log.dateNow++;
            return Reflect.construct(OD, [ODnow()], new.target);
          }
          log.dateCtorWithArgs++;
          return Reflect.construct(OD, args, new.target);
        }
        // Date() as function returns string
        log.dateCtor++;
        log.dateNow++;
        return OD();
      }
      DateWrapped.now = now;
      DateWrapped.parse = ODparse;
      DateWrapped.UTC = ODUTC;
      DateWrapped.prototype = OD.prototype;
      try {
        Object.defineProperty(DateWrapped, "name", { value: "Date" });
      } catch {}
      w.Date = DateWrapped;
    } else {
      // observe only
      const prevNow = OD.now.bind(OD);
      OD.now = function now() {
        log.dateNow++;
        return prevNow();
      };
      const Prev = OD;
      w.Date = function Date(...args) {
        log.dateCtor++;
        if (args.length) log.dateCtorWithArgs++;
        if (new.target) return Reflect.construct(Prev, args, new.target);
        return Prev(...args);
      };
      w.Date.now = OD.now;
      w.Date.parse = ODparse;
      w.Date.UTC = ODUTC;
      w.Date.prototype = Prev.prototype;
    }
  } catch (e) {
    log.dateErr = e.message;
  }

  if (mode === "forceDate+perf") {
    try {
      const t0 = w.Date.now();
      w.performance.now = function now() {
        log.perfNow++;
        return w.Date.now() - t0;
      };
    } catch {}
  } else {
    try {
      const op = w.performance.now.bind(w.performance);
      w.performance.now = function now() {
        log.perfNow++;
        return op();
      };
    } catch {}
  }

  // JSON — catch streamz payloads
  try {
    const ojs = w.JSON.stringify.bind(w.JSON);
    w.JSON.stringify = function stringify(v, ...a) {
      const s = ojs(v, ...a);
      if (s.length > 60 && log.json.length < 20) {
        const isStreamz = /client_streamz|streamz|\/bg\//i.test(s);
        if (isStreamz) log.streamz++;
        log.json.push({
          len: s.length,
          streamz: isStreamz,
          head: s.slice(0, 120),
        });
      }
      return s;
    };
  } catch {}

  // Image src observe
  try {
    const proto = w.HTMLImageElement?.prototype;
    const desc = Object.getOwnPropertyDescriptor(proto, "src");
    if (desc?.set) {
      Object.defineProperty(proto, "src", {
        configurable: true,
        enumerable: true,
        get: desc.get,
        set(v) {
          log.img.push(String(v).slice(0, 140));
          return desc.set.call(this, v);
        },
      });
    }
  } catch {}

  try {
    if (w.navigator?.sendBeacon) {
      const os = w.navigator.sendBeacon.bind(w.navigator);
      w.navigator.sendBeacon = function (u, d) {
        log.beacon.push({
          u: String(u).slice(0, 120),
          dLen: d?.length || d?.byteLength || 0,
        });
        return os(u, d);
      };
    }
  } catch {}

  try {
    if (w.fetch) {
      const of = w.fetch.bind(w);
      w.fetch = function (u, init) {
        log.fetch.push({
          u: String(u).slice(0, 120),
          m: init?.method || "GET",
        });
        return of(u, init);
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

  const el =
    w.document.querySelector("#identifierId") ||
    w.document.createElement("input");
  if (!el.id) {
    el.id = "identifierId";
    w.document.body.appendChild(el);
  }
  el.value = acc.email;
  el.setAttribute("data-initial-value", acc.email);

  w.eval(sess.pack.interpreter);
  const bg = w.botguard;
  if (!bg?.a) return { mode, err: "no bg.a", log };

  const emptyFns = [() => {}, () => {}, () => {}, () => {}];
  const tok = await new Promise((resolve) => {
    const t = setTimeout(() => resolve(null), 18000);
    let snap = null;
    try {
      bg.a(
        sess.pack.program,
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
    }, 4500);
  });

  const accept = await mi(sess.jar, tok, sess.wiz, sess.pageUrl);
  return {
    mode,
    bang: !!tok?.startsWith("!"),
    r52: r52(tok),
    mi: accept,
    log: {
      dateNow: log.dateNow,
      dateCtor: log.dateCtor,
      dateCtorWithArgs: log.dateCtorWithArgs,
      perfNow: log.perfNow,
      streamz: log.streamz,
      jsonN: log.json.length,
      json: log.json.slice(0, 8),
      img: log.img.slice(0, 8),
      beacon: log.beacon.slice(0, 8),
      fetch: log.fetch.slice(0, 8),
      xhr: log.xhr.slice(0, 8),
    },
    tokenHead: tok?.slice?.(0, 48),
  };
}

const sess = await session();
const modes = ["baseline", "forceDate", "forceDate+perf"];
const variants = [];
for (const m of modes) {
  try {
    variants.push(await mintVariant(m, sess));
  } catch (e) {
    variants.push({ mode: m, err: e.message });
  }
}

// also shipped mintAccepted path for comparison
process.env.BOTGUARD_COLLECT_MS = "4500";
const shipped = await mintBotguardToken({
  ...sess.pack,
  pageUrl: sess.pageUrl,
  email: acc.email,
  html: sess.html,
  cookie: sess.jar.header(sess.pageUrl),
});
const shippedMi = await mi(
  sess.jar,
  shipped.token,
  sess.wiz,
  sess.pageUrl
);

const out = {
  programHead: sess.pack.program.slice(0, 40),
  prefix: sess.pack.program.slice(0, 3),
  variants,
  shipped: {
    bang: shipped.bang,
    r52: r52(shipped.token),
    mi: shippedMi,
    len: shipped.token?.length,
  },
};
writeFileSync(S + "/streamz_date_ab.json", JSON.stringify(out, null, 2));

// write mint-accept if any TL
const win = variants.find((v) => v.mi?.TL) || (shippedMi?.TL ? { mode: "shipped", mi: shippedMi, r52: r52(shipped.token) } : null);
if (win) {
  writeFileSync(
    S + "/mint-accept.json",
    JSON.stringify(
      {
        engine: "jsdom",
        bang: true,
        TL: true,
        uicd: false,
        ...win.mi,
        r52: win.r52,
        via: "streamz_date_ab:" + (win.mode || "shipped"),
        ts: Date.now(),
      },
      null,
      2
    )
  );
}
console.log(JSON.stringify(out, null, 2));
process.exit(win ? 0 : 3);
