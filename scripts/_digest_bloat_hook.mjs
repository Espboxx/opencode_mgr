/**
 * Hook crypto.subtle, Uint8Array large allocs, DataView, and asyncSnap token
 * production to find what feeds r52 next≈400 bloat on jsdom.
 * Also run max2+early_f+shipped seal for compact path.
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
  process.env.OPENCODE_SCRATCH ||
  "C:/Users/93715/AppData/Local/Temp/grok-goal-449fced5b757/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
process.env.OPENCODE_BSC_BLANK_FAIL = "0";
process.env.OPENCODE_MINT_CALL_F = "0";
installProxy(resolveProxy());

function r52(tok) {
  if (!tok?.startsWith("!")) return null;
  let b = tok.slice(1).replace(/-/g, "+").replace(/_/g, "/");
  while (b.length % 4) b += "=";
  const buf = Buffer.from(b, "base64");
  for (let i = 85; i < 130 && i < buf.length - 8; i++) {
    if (buf[i] === 0x52) {
      return {
        prev: buf.readUInt32BE(i - 4),
        next: buf.readUInt32BE(i + 1),
        hasAAAA: tok.includes("AAAA"),
        len: tok.length,
        payloadLen: buf.readUInt32BE(i + 1),
      };
    }
  }
  return null;
}

async function mi(jar, tok, wiz, pageUrl) {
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

const jar = new CookieJar();
const auth =
  OPENAUTH.authorizeBase + "dbh" + Math.random().toString(36).slice(2);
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
Object.defineProperty(w, "outerWidth", {
  configurable: true,
  get: () => 1898,
});
Object.defineProperty(w, "outerHeight", {
  configurable: true,
  get: () => 2058,
});

const log = [];
const t0 = Date.now();
const mark = (k, v) => {
  if (log.length < 80) log.push({ t: Date.now() - t0, k, v });
};

// crypto.subtle
try {
  if (w.crypto?.subtle) {
    for (const name of ["digest", "encrypt", "sign", "importKey", "generateKey"]) {
      const o = w.crypto.subtle[name]?.bind(w.crypto.subtle);
      if (!o) continue;
      w.crypto.subtle[name] = async function (...args) {
        let size = null;
        try {
          const a = args[1] || args[0];
          if (a?.byteLength != null) size = a.byteLength;
          else if (a?.length != null) size = a.length;
        } catch {
          /* ignore */
        }
        mark("subtle." + name, { size, alg: String(args[0]?.name || args[0] || "").slice(0, 40) });
        return o(...args);
      };
    }
  }
} catch {
  /* ignore */
}

// large typed arrays
try {
  for (const Ctor of [w.Uint8Array, w.Uint32Array, w.Float32Array]) {
    if (!Ctor) continue;
    const name = Ctor.name;
    const O = Ctor;
    w[name] = function (...args) {
      const n = typeof args[0] === "number" ? args[0] : args[0]?.length;
      if (n > 100 && log.filter((e) => e.k === "typed." + name).length < 20)
        mark("typed." + name, n);
      return new O(...args);
    };
    w[name].prototype = O.prototype;
    Object.setPrototypeOf(w[name], O);
  }
} catch {
  /* ignore */
}

// max2 iframes + early f after 15
let iframeN = 0;
let saw15 = false;
const oce = w.document.createElement.bind(w.document);
w.document.createElement = function (tag, ...rest) {
  const el = oce(tag, ...rest);
  if (String(tag).toLowerCase() === "iframe") {
    iframeN++;
    mark("iframe", iframeN);
    if (iframeN >= 2 && Date.now() - t0 < 3000) {
      const kill = () => {
        try {
          if (el.parentNode) el.parentNode.removeChild(el);
        } catch {
          /* ignore */
        }
      };
      try {
        const obs = new w.MutationObserver(kill);
        obs.observe(w.document.documentElement, {
          childList: true,
          subtree: true,
        });
        setTimeout(() => obs.disconnect(), 4000);
      } catch {
        /* ignore */
      }
      queueMicrotask(kill);
    }
  }
  return el;
};

const ap = w.Array.prototype.push;
w.Array.prototype.push = function (...args) {
  try {
    if (args[0] === 15) saw15 = true;
  } catch {
    /* ignore */
  }
  return ap.apply(this, args);
};

w.eval(pack.interpreter);
const bg = w.botguard;
const el = w.document.querySelector("#identifierId");
if (el) {
  el.value = acc.email;
  el.setAttribute("data-initial-value", acc.email);
}

const empty = [() => {}, () => {}, () => {}, () => {}];
const tok = await new Promise((resolve) => {
  const t = setTimeout(() => resolve(null), 16000);
  let snap = null;
  let settled = false;
  const finish = (tok, via) => {
    if (settled) return;
    if (typeof tok === "string" && tok.startsWith("!")) {
      settled = true;
      mark("token", { via, len: tok.length });
      clearTimeout(t);
      resolve(tok);
    }
  };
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

  let fDone = false;
  const piv = setInterval(() => {
    if (settled || fDone || !saw15 || typeof bg.f !== "function") return;
    fDone = true;
    try {
      bg.f(() => {
        mark("f.W", 1);
        if (typeof snap === "function") {
          setTimeout(() => {
            try {
              snap(
                (tok) => finish(String(tok), "f+snap500"),
                [null, null, null, null]
              );
            } catch {
              /* ignore */
            }
          }, 500);
        }
      });
    } catch {
      fDone = false;
    }
  }, 5);

  setTimeout(() => {
    clearInterval(piv);
    if (settled) return;
    if (typeof snap === "function") {
      snap(
        (tok) => finish(String(tok), "collect"),
        [null, null, null, null]
      );
    } else finish(null, "none");
  }, 5500);
});

const miRes = tok?.startsWith("!")
  ? await mi(jar, tok, wiz, pageUrl)
  : null;
const out = {
  r52: r52(tok),
  TL: miRes?.TL,
  uicd: miRes?.uicd,
  AAAA: !!tok?.includes("AAAA"),
  len: tok?.length,
  iframeN,
  log,
  prefix: pack.program.slice(0, 4),
};
writeFileSync(S + "/digest_bloat_hook.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
if (miRes?.TL) {
  writeFileSync(
    S + "/mint-accept.json",
    JSON.stringify(
      {
        engine: "jsdom",
        TL: true,
        uicd: false,
        via: "digest_bloat_hook",
        r52: out.r52,
        ts: Date.now(),
      },
      null,
      2
    )
  );
}
process.exit(miRes?.TL ? 0 : 3);
