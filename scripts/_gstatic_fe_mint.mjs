/**
 * Load gstatic AccountsSignInUi, invoke _.x.Fe (chrome layout emitter), mint + MI.
 * chrome_layout_stack: layout JSON from _.x.Fe at t≈2282ms.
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
  extractAccountsSignInUiScriptUrl,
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
import { fetch as ufetch, getGlobalDispatcher } from "undici";

const S =
  process.env.OPENCODE_SCRATCH ||
  "C:/Users/93715/AppData/Local/Temp/grok-goal-449fced5b757/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());
process.env.OPENCODE_BSC_BLANK_FAIL = "0";
process.env.OPENCODE_BSC_LOAD_MS = process.env.OPENCODE_BSC_LOAD_MS || "140";
process.env.OPENCODE_MINT_LAYOUT_EMIT = "0";
// allow gstatic scripts in jsdom if createFingerprintEnv checks env
process.env.OPENCODE_JSDOM_ALLOW_GSTATIC = "1";

function r52(tok) {
  if (!tok?.startsWith("!")) return null;
  let b = tok.slice(1).replace(/-/g, "+").replace(/_/g, "/");
  while (b.length % 4) b += "=";
  const buf = Buffer.from(b, "base64");
  for (let i = 85; i < 140 && i < buf.length - 8; i++) {
    if (buf[i] !== 0x52) continue;
    const next = buf.readUInt32BE(i + 1);
    if (next <= 0 || next > 4000) continue;
    const p = buf.subarray(i + 5, Math.min(i + 5 + next, buf.length));
    return {
      prev: buf.readUInt32BE(i - 4),
      next,
      AAAA: tok.includes("AAAA"),
      len: tok.length,
      bodyLen: Math.max(0, p.length - 6),
      body: p.subarray(6).toString("hex"),
      marker: p.subarray(0, 6).toString("hex"),
    };
  }
  return null;
}

const jar = new CookieJar();
const auth =
  OPENAUTH.authorizeBase + "fe" + Math.random().toString(36).slice(2);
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
const wiz = extractWizContext(html, pageUrl);
const gstaticUrl = extractAccountsSignInUiScriptUrl(html);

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
  allowGstaticScripts: true,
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

const layouts = [];
const ojs = w.JSON.stringify.bind(w.JSON);
w.JSON.stringify = function (v, ...a) {
  const s = ojs(v, ...a);
  if (s.startsWith("[9,") && layouts.length < 8)
    layouts.push({ t: Date.now(), s: s.slice(0, 100) });
  return s;
};

// markers
w._F_jsUrl = gstaticUrl;
if (!w._) w._ = {};
if (!w._.ia) w._.ia = {};
w._.ia._F_jsUrl = gstaticUrl;

let gErr = null;
let gLen = 0;
let feInfo = null;
const onU = (reason) => {
  const msg = String(reason?.message || reason || "");
  if (/^(ib|je|gb|hb)/.test(msg)) return;
};
process.on("uncaughtException", onU);
process.on("unhandledRejection", onU);
try {
  const res = await ufetch(gstaticUrl, {
    dispatcher: getGlobalDispatcher(),
    headers: {
      "user-agent": CHROME_UA,
      referer: pageUrl,
      cookie: jar.header(pageUrl) || "",
    },
  });
  const bundle = await res.text();
  gLen = bundle.length;
  w.eval(
    "try{this._F_jsUrl=" +
      JSON.stringify(gstaticUrl) +
      ";if(!this._)this._={};if(!this._.ia)this._.ia={};this._.ia._F_jsUrl=" +
      JSON.stringify(gstaticUrl) +
      ";}catch(e){}\n" +
      bundle
  );
} catch (e) {
  gErr = String(e.message || e).slice(0, 120);
}

// inventory _.x.Fe
try {
  feInfo = {
    hasX: !!w._?.x,
    xKeys: w._?.x ? Object.keys(w._.x).slice(0, 40) : null,
    Fe: typeof w._?.x?.Fe,
  };
  if (typeof w._?.x?.Fe === "function") {
    try {
      const ret = w._.x.Fe();
      feInfo.callOk = true;
      feInfo.retType = typeof ret;
      feInfo.retHead = ret != null ? String(ret).slice(0, 80) : null;
    } catch (e) {
      feInfo.callErr = String(e.message || e).slice(0, 120);
    }
    // call twice like chrome
    try {
      w._.x.Fe();
    } catch {
      /* ignore */
    }
  }
} catch (e) {
  feInfo = { err: String(e.message || e).slice(0, 100) };
}

// settle for gstatic timers (~2s chrome layout path)
await new Promise((r) => setTimeout(r, 500));
// try Fe again after settle
try {
  if (typeof w._?.x?.Fe === "function") {
    w._.x.Fe();
    w._.x.Fe();
    feInfo.afterSettleLayouts = layouts.length;
  }
} catch (e) {
  feInfo.afterSettleErr = String(e.message || e).slice(0, 80);
}

// interpreter + mint
w.eval(pack.interpreter);
const bg = w.botguard;
const el = w.document.querySelector("#identifierId");
if (el) {
  el.value = acc.email;
  el.setAttribute("data-initial-value", acc.email);
}

// early f delayed 40ms after 15
let fCalled = false;
let nSample = null;
const callF = () => {
  if (fCalled || typeof bg.f !== "function") return;
  try {
    if (!bg.f.__h) {
      const of = bg.f.bind(bg);
      bg.f = function (...a) {
        if (typeof a[0] === "function") {
          const W = a[0];
          a[0] = function (q, n, ...rest) {
            if (Array.isArray(n)) nSample = n.slice(0, 8);
            return W(q, n, ...rest);
          };
        }
        return of(...a);
      };
      bg.f.__h = true;
    }
    bg.f(() => {});
    fCalled = true;
  } catch {
    /* ignore */
  }
};
const ap = w.Array.prototype.push;
w.Array.prototype.push = function (...args) {
  const r = ap.apply(this, args);
  if (args[0] === 15) setTimeout(callF, 40);
  return r;
};

// call Fe periodically during collect (chrome ~2.2s)
const feTimers = [200, 800, 1500, 2200, 3000].map((ms) =>
  setTimeout(() => {
    try {
      if (typeof w._?.x?.Fe === "function") {
        w._.x.Fe();
        w._.x.Fe();
      }
    } catch {
      /* ignore */
    }
  }, ms)
);

const empty = [() => {}, () => {}, () => {}, () => {}];
const tok = await new Promise((resolve) => {
  const t = setTimeout(() => resolve(null), 16000);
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
    empty
  );
  // snap at 4s (after Fe ~2.2s)
  setTimeout(() => {
    if (typeof snap === "function") {
      snap(
        (t2) => {
          clearTimeout(t);
          resolve(String(t2));
        },
        [null, null, null, null]
      );
    } else {
      clearTimeout(t);
      resolve(null);
    }
  }, 4000);
});
for (const id of feTimers) clearTimeout(id);
process.off("uncaughtException", onU);
process.off("unhandledRejection", onU);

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

const out = {
  gErr,
  gLen,
  gstaticUrl: gstaticUrl?.slice(0, 80),
  feInfo,
  layouts,
  fCalled,
  nSample,
  r52: r52(tok),
  mi,
  prefix: pack.program.slice(0, 4),
};
writeFileSync(S + "/gstatic_fe_mint.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
if (mi?.TL) {
  writeFileSync(
    S + "/mint-accept.json",
    JSON.stringify(
      {
        engine: "jsdom",
        TL: true,
        uicd: false,
        via: "gstatic_fe_mint",
        r52: out.r52,
        layouts: layouts.length,
        ts: Date.now(),
      },
      null,
      2
    )
  );
}
process.exit(mi?.TL ? 0 : 3);
