/**
 * Mint after Date.now path + independent perf.now.
 * Capture: host Date.now hits, perf.now hits, JSON.stringify layout vectors,
 * r52, MI. Prefer AOa/EOa program via extractBotguardPack.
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
  WINDOW_METRICS,
  SCREEN_PROPS,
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

function r52(tok) {
  if (!tok?.startsWith("!")) return null;
  let b = tok.slice(1).replace(/-/g, "+").replace(/_/g, "/");
  while (b.length % 4) b += "=";
  const buf = Buffer.from(b, "base64");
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
  return { hasAAAA: tok?.includes("AAAA"), len: tok?.length };
}

const jar = new CookieJar();
const authUrl =
  OPENAUTH.authorizeBase + "lj" + Math.random().toString(36).slice(2);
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
  perfNow: 0,
  json: [],
  img: [],
  surface: {
    dpr: w.devicePixelRatio,
    outer: [w.outerWidth, w.outerHeight, w.innerWidth, w.innerHeight],
    screen: [w.screen?.width, w.screen?.height],
    metrics: WINDOW_METRICS,
    screenProps: {
      w: SCREEN_PROPS.width,
      h: SCREEN_PROPS.height,
    },
  },
};

// Count Date.now via host (installChromeDateNowPath uses host Date.now)
const realNow = Date.now.bind(Date);
Date.now = function now() {
  log.dateNow++;
  return realNow();
};

// Count perf.now
try {
  const op = w.performance.now.bind(w.performance);
  w.performance.now = function now() {
    log.perfNow++;
    return op();
  };
} catch {}

try {
  const ojs = w.JSON.stringify.bind(w.JSON);
  w.JSON.stringify = function (v, ...a) {
    const s = ojs(v, ...a);
    if (s.length > 30 && log.json.length < 25)
      log.json.push({
        len: s.length,
        head: s.slice(0, 160),
        layout: /1\.0|dpr|1440|2560|1525|904|screen/i.test(s) || s[0] === "[",
      });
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
        log.img.push(String(v).slice(0, 120));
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
const beforeDate = log.dateNow;
const beforePerf = log.perfNow;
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
const dateDuring = log.dateNow - beforeDate;
const perfDuring = log.perfNow - beforePerf;
Date.now = realNow;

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

// also shipped mintBotguardToken for comparison
process.env.BOTGUARD_COLLECT_MS = "4500";
let hostHits = 0;
const rn = Date.now.bind(Date);
Date.now = function () {
  hostHits++;
  return rn();
};
const shipped = await mintBotguardToken({
  ...pack,
  pageUrl,
  email: acc.email,
  html,
  cookie: jar.header(pageUrl),
});
Date.now = rn;
let shippedMi = null;
if (shipped.token?.startsWith("!")) {
  const p = buildMi613eParams({
    email: acc.email,
    bgToken: shipped.token,
    wiz,
  });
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
  shippedMi = {
    status: res.status,
    ...assertMiAcceptsToken(await res.text()),
  };
}

const out = {
  programPrefix: pack.program.slice(0, 4),
  programLen: pack.program.length,
  manual: {
    dateDuring,
    perfDuring,
    r52: r52(tok),
    mi,
    keys: bg ? Object.keys(bg) : null,
    json: log.json,
    img: log.img,
    surface: log.surface,
    head: tok?.slice?.(0, 48),
  },
  shipped: {
    hostDateNowHits: hostHits,
    r52: r52(shipped.token),
    mi: shippedMi,
    bang: shipped.bang,
    len: shipped.token?.length,
    head: shipped.token?.slice?.(0, 48),
  },
};
writeFileSync(S + "/mint_layout_json.json", JSON.stringify(out, null, 2));

const win =
  (mi?.TL && { via: "manual", mi, r52: r52(tok), tok }) ||
  (shippedMi?.TL && {
    via: "shipped",
    mi: shippedMi,
    r52: r52(shipped.token),
    tok: shipped.token,
  });
if (win) {
  writeFileSync(
    S + "/mint-accept.json",
    JSON.stringify(
      {
        engine: "jsdom",
        bang: true,
        tokenLen: win.tok.length,
        hasAAAA: win.tok.includes("AAAA"),
        ...win.mi,
        r52: win.r52,
        via: "mint_layout_json:" + win.via,
        ts: Date.now(),
      },
      null,
      2
    )
  );
} else {
  // still refresh mint-accept honestly
  writeFileSync(
    S + "/mint-accept.json",
    JSON.stringify(
      {
        engine: "jsdom",
        bang: !!shipped.bang,
        tokenLen: shipped.token?.length,
        hasAAAA: String(shipped.token || "").includes("AAAA"),
        r52: r52(shipped.token),
        hostDateNowHits: hostHits,
        ...shippedMi,
        miStatus: shippedMi?.status,
        via: "mint_layout_json:shipped_uicd",
        programPrefix: pack.program.slice(0, 4),
        ts: Date.now(),
      },
      null,
      2
    )
  );
}
console.log(JSON.stringify(out, null, 2));
process.exit(win ? 0 : 3);
