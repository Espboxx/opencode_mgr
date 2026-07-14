/**
 * During jsdom mint, log Worker/WASM/Audio/stack/CallSite/Error.prepareStackTrace
 * and any exotic host probes BotGuard hits.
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
  assertMiAcceptsToken,
  buildMi613eParams,
} from "../src/protocolLoginZero.js";
import { createFingerprintEnv, OPENAUTH, RPC, CHROME_UA } from "../src/env.js";
import { parseAccounts } from "../src/accountParser.js";

const SCRATCH =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());

const jar = new CookieJar();
const authUrl = OPENAUTH.authorizeBase + "hs" + Math.random().toString(36).slice(2);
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

const htmlOpt = html.replace(
  /<script\b([^>]*)\bsrc\s*=\s*(["'])[^"']*\2([^>]*)>\s*<\/script>/gi,
  ""
);
const { window: w } = await createFingerprintEnv({
  url: pageUrl,
  html: htmlOpt,
  userAgent: CHROME_UA,
});

const log = [];
const push = (k, v) => {
  if (log.length < 300) log.push({ k, v: String(v).slice(0, 160) });
};

// Hook Worker
try {
  const OW = w.Worker;
  w.Worker = function Worker(...args) {
    push("Worker", args[0]);
    try {
      return new OW(...args);
    } catch (e) {
      push("Worker.err", e.message);
      return { postMessage() {}, terminate() {}, addEventListener() {} };
    }
  };
} catch (e) {
  push("Worker.hook.err", e.message);
}

// Hook WebAssembly
try {
  const oInst = w.WebAssembly.instantiate;
  const oInstS = w.WebAssembly.instantiateStreaming;
  const oComp = w.WebAssembly.compile;
  if (oInst) {
    w.WebAssembly.instantiate = function (...a) {
      push("WASM.instantiate", a[0]?.byteLength || typeof a[0]);
      return oInst.apply(this, a);
    };
  }
  if (oComp) {
    w.WebAssembly.compile = function (...a) {
      push("WASM.compile", a[0]?.byteLength || typeof a[0]);
      return oComp.apply(this, a);
    };
  }
  if (oInstS) {
    w.WebAssembly.instantiateStreaming = function (...a) {
      push("WASM.streaming", "yes");
      return oInstS.apply(this, a);
    };
  }
} catch (e) {
  push("WASM.hook.err", e.message);
}

// Error.prepareStackTrace
try {
  const OE = w.Error;
  Object.defineProperty(OE, "prepareStackTrace", {
    configurable: true,
    set(fn) {
      push("Error.prepareStackTrace.set", typeof fn);
      this.__pst = fn;
    },
    get() {
      push("Error.prepareStackTrace.get", typeof this.__pst);
      return this.__pst;
    },
  });
} catch (e) {
  push("pst.err", e.message);
}

// OffscreenCanvas
try {
  const OO = w.OffscreenCanvas;
  if (OO) {
    w.OffscreenCanvas = function (...a) {
      push("OffscreenCanvas", a.join("x"));
      return new OO(...a);
    };
  } else {
    push("OffscreenCanvas", "missing");
  }
} catch {}

// crypto.subtle
try {
  const subtle = w.crypto?.subtle;
  if (subtle) {
    for (const m of ["digest", "encrypt", "sign", "generateKey", "importKey"]) {
      if (typeof subtle[m] === "function") {
        const orig = subtle[m].bind(subtle);
        subtle[m] = function (...a) {
          push("subtle." + m, a[0]?.name || a[0] || "");
          return orig(...a);
        };
      }
    }
  }
} catch {}

// type email
let id = w.document.querySelector("#identifierId");
if (!id) {
  id = w.document.createElement("input");
  id.id = "identifierId";
  w.document.body.appendChild(id);
}
id.value = acc.email;
id.setAttribute("data-initial-value", acc.email);

// cookie
for (const part of (jar.header(pageUrl) || "").split(";")) {
  const t = part.trim();
  if (t) try { w.document.cookie = t + "; path=/"; } catch {}
}

w.eval(pack.interpreter);
const bg = w.botguard;
const emptyFns = [() => {}, () => {}, () => {}, () => {}];
const token = await new Promise((resolve) => {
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
      snap((tok) => {
        clearTimeout(t);
        resolve(String(tok));
      }, [null, null, null, null]);
    } else {
      clearTimeout(t);
      resolve(null);
    }
  }, 4000);
});

const bang = !!(token && token.startsWith("!") && token.length > 800);
let mi = null;
if (bang) {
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
  const text = await miRes.text();
  mi = { ...assertMiAcceptsToken(text), status: miRes.status };
}

const counts = {};
for (const e of log) counts[e.k] = (counts[e.k] || 0) + 1;

const out = {
  bang,
  len: token?.length,
  mi,
  counts,
  log: log.slice(0, 80),
  fonts: typeof w.document.fonts,
  fontsStatus: w.document.fonts?.status,
  worker: typeof w.Worker,
  sab: typeof w.SharedArrayBuffer,
};
writeFileSync(SCRATCH + "/host_signals_mint.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify({ bang, len: token?.length, mi, counts }, null, 2));
