/**
 * Causal AB matrix for residual host flags → MI TL.
 * Each variant: same undici jar+program, only one env flag changed.
 * No chrome required for jsdom legs; optional chrome outer match.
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

function analyze(tok) {
  if (!tok?.startsWith("!")) return { err: "no bang" };
  let b = tok.slice(1).replace(/-/g, "+").replace(/_/g, "/");
  while (b.length % 4) b += "=";
  const buf = Buffer.from(b, "base64");
  let r52 = null;
  for (let i = 85; i < 130 && i < buf.length - 8; i++) {
    if (buf[i] === 0x52) {
      r52 = {
        at: i,
        next: buf[i + 1],
        prev: buf.readUInt32BE(i - 4),
        bodyHex: buf.subarray(i + 5, Math.min(i + 24, buf.length)).toString("hex"),
        midHex: buf.subarray(5, 48).toString("hex"),
      };
      break;
    }
  }
  return {
    len: tok.length,
    bytes: buf.length,
    hasAAAA: tok.includes("AAAA"),
    r52,
  };
}

const jar = new CookieJar();
const authUrl =
  OPENAUTH.authorizeBase + "tmx" + Math.random().toString(36).slice(2);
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

async function mintJsdom(label, apply) {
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
  if (apply) apply(w);
  w.eval(pack.interpreter);
  const bg = w.botguard;
  let el = w.document.querySelector("#identifierId");
  if (!el) {
    el = w.document.createElement("input");
    el.id = "identifierId";
    w.document.body.appendChild(el);
  }
  el.value = acc.email;
  el.setAttribute("data-initial-value", acc.email);
  const emptyFns = [() => {}, () => {}, () => {}, () => {}];
  const tok = await new Promise((resolve) => {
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
  const a = analyze(tok);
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
  const mi = { status: res.status, ...assertMiAcceptsToken(await res.text()) };
  return {
    label,
    TL: !!mi.TL,
    uicd: !!mi.uicd,
    bang: !!tok?.startsWith?.("!"),
    hasAAAA: a.hasAAAA,
    next: a.r52?.next,
    bytes: a.bytes,
    body: a.r52?.bodyHex?.slice(0, 24),
    outer: [w.outerWidth, w.outerHeight, w.innerWidth, w.innerHeight],
  };
}

const setOuter = (w, o) => {
  Object.defineProperty(w, "outerWidth", { configurable: true, get: () => o[0] });
  Object.defineProperty(w, "outerHeight", { configurable: true, get: () => o[1] });
  Object.defineProperty(w, "innerWidth", { configurable: true, get: () => o[2] });
  Object.defineProperty(w, "innerHeight", { configurable: true, get: () => o[3] });
};

const variants = [
  {
    label: "baseline_env_default",
    apply: null,
  },
  {
    label: "outer_1540x1054",
    apply: (w) => setOuter(w, [1540, 1054, 1525, 904]),
  },
  {
    label: "outer_1898x2058",
    apply: (w) => setOuter(w, [1898, 2058, 1525, 904]),
  },
  {
    label: "outer_1898x1058",
    apply: (w) => setOuter(w, [1898, 1058, 1525, 904]),
  },
  {
    label: "webdriver_true",
    apply: (w) => {
      setOuter(w, [1898, 2058, 1525, 904]);
      try {
        Object.defineProperty(w.navigator, "webdriver", {
          configurable: true,
          get: () => true,
        });
      } catch {}
    },
  },
  {
    label: "perf_now_always_0",
    apply: (w) => {
      setOuter(w, [1898, 2058, 1525, 904]);
      try {
        w.performance.now = function now() {
          return 0;
        };
      } catch {}
    },
  },
  {
    label: "no_date_wrap",
    apply: (w) => {
      setOuter(w, [1898, 2058, 1525, 904]);
      // restore host Date if wrapped
      try {
        if (w.Date?.__fpDateNowPath) {
          // can't fully unwrap; override now only
          const H = Date;
          w.Date.now = H.now.bind(H);
        }
      } catch {}
    },
  },
];

const results = [];
for (const v of variants) {
  try {
    const row = await mintJsdom(v.label, v.apply);
    results.push(row);
    console.log(JSON.stringify(row));
  } catch (e) {
    results.push({ label: v.label, err: String(e) });
    console.log(JSON.stringify({ label: v.label, err: String(e) }));
  }
}

const out = {
  programHead: pack.program.slice(0, 40),
  programLen: pack.program.length,
  results,
  anyTL: results.some((r) => r.TL),
};
writeFileSync(S + "/mint_ab_matrix.json", JSON.stringify(out, null, 2));
console.log("anyTL", out.anyTL);
if (out.anyTL) {
  writeFileSync(
    S + "/mint-accept.json",
    JSON.stringify(
      {
        engine: "jsdom",
        TL: true,
        uicd: false,
        via: "mint_ab_matrix " + results.find((r) => r.TL)?.label,
        results,
        ts: Date.now(),
      },
      null,
      2
    )
  );
}
