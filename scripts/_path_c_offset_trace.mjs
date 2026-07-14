/**
 * Trace offsetWidth + screen reads during same-program mint (jsdom only deep).
 * Find why jsdom still hits screen.avail* after HTMLElement offset patch.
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
  "C:/Users/93715/AppData/Local/Temp/grok-goal-449fced5b757/implementer";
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
        prev: buf.readUInt32BE(i - 4),
        next: buf[i + 1],
        bodyHex: buf.subarray(i + 5, Math.min(i + 40, buf.length)).toString("hex"),
        midHex: buf.subarray(5, 48).toString("hex"),
        hasAAAA: tok.includes("AAAA"),
      };
      break;
    }
  }
  return { len: tok.length, hasAAAA: tok.includes("AAAA"), r52 };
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
  const res = await googleBatch(jar, { url, dsh: wiz.dsh, body, referer: pageUrl });
  return { status: res.status, ...assertMiAcceptsToken(await res.text()) };
}

const jar = new CookieJar();
const authUrl = OPENAUTH.authorizeBase + "ot" + Math.random().toString(36).slice(2);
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

const log = [];
const hostNow = Date.now.bind(Date);
const t0 = hostNow();
const push = (k, v) => {
  if (log.length < 300) log.push({ t: hostNow() - t0, k, v });
};

// wrap offsetWidth on HTMLElement
for (const proto of [w.HTMLElement?.prototype, w.Element?.prototype].filter(Boolean)) {
  const d = Object.getOwnPropertyDescriptor(proto, "offsetWidth");
  if (d?.get) {
    const g = d.get;
    Object.defineProperty(proto, "offsetWidth", {
      configurable: true,
      enumerable: true,
      get: function () {
        const v = g.call(this);
        const tag = String(this.tagName || "").toLowerCase();
        const text = String(this.textContent || "").slice(0, 40);
        const font = String(this.style?.font || this.style?.fontFamily || "").slice(0, 60);
        push("offsetWidth", { tag, v, text, font, pos: this.style?.position });
        return v;
      },
    });
  }
  const dh = Object.getOwnPropertyDescriptor(proto, "offsetHeight");
  if (dh?.get) {
    const g = dh.get;
    Object.defineProperty(proto, "offsetHeight", {
      configurable: true,
      enumerable: true,
      get: function () {
        const v = g.call(this);
        const tag = String(this.tagName || "").toLowerCase();
        if (tag === "span" || tag === "div")
          push("offsetHeight", { tag, v, text: String(this.textContent || "").slice(0, 20) });
        return v;
      },
    });
  }
}

// wrap screen
for (const key of ["width", "height", "availWidth", "availHeight"]) {
  try {
    const d = Object.getOwnPropertyDescriptor(w.screen, key);
    const g = d?.get || (() => w.screen[key]);
    Object.defineProperty(w.screen, key, {
      configurable: true,
      enumerable: true,
      get() {
        const v = typeof g === "function" ? g.call(w.screen) : g;
        push("screen." + key, v);
        return v;
      },
    });
  } catch {
    /* ignore */
  }
}

// getComputedStyle font
try {
  const oGCS = w.getComputedStyle.bind(w);
  w.getComputedStyle = function (el, pseudo) {
    const cs = oGCS(el, pseudo);
    try {
      const tag = String(el?.tagName || "").toLowerCase();
      if (tag === "span" || tag === "div") {
        push("getComputedStyle", {
          tag,
          font: String(cs.font || "").slice(0, 80),
          fontSize: cs.fontSize,
          fontFamily: String(cs.fontFamily || "").slice(0, 60),
        });
      }
    } catch {
      /* ignore */
    }
    return cs;
  };
} catch {
  /* ignore */
}

const createTags = {};
const oce = w.document.createElement.bind(w.document);
w.document.createElement = function (tag, ...rest) {
  createTags[tag] = (createTags[tag] || 0) + 1;
  push("createElement", String(tag).toLowerCase());
  return oce(tag, ...rest);
};

// mint
w.eval(pack.interpreter);
const bg = w.botguard;
const el = w.document.querySelector("#identifierId");
if (el) {
  el.value = acc.email;
  el.setAttribute("data-initial-value", acc.email);
}
log.length = 0;
for (const k of Object.keys(createTags)) delete createTags[k];

const emptyFns = [() => {}, () => {}, () => {}, () => {}];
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
  }, 5500);
});

const a = analyze(tok);
const accept = await mi(jar, tok, wiz, pageUrl);
const out = {
  createTags,
  mi: accept,
  tok: a,
  offsetReads: log.filter((x) => x.k === "offsetWidth").slice(0, 40),
  offsetH: log.filter((x) => x.k === "offsetHeight").slice(0, 20),
  screenReads: log.filter((x) => String(x.k).startsWith("screen.")).slice(0, 20),
  gcs: log.filter((x) => x.k === "getComputedStyle").slice(0, 20),
  create: log.filter((x) => x.k === "createElement").slice(0, 30),
  logN: log.length,
};
writeFileSync(S + "/path_c_offset_trace.json", JSON.stringify(out, null, 2));
console.log(
  JSON.stringify(
    {
      TL: accept.TL,
      uicd: accept.uicd,
      AAAA: a.hasAAAA,
      createTags,
      offsetN: out.offsetReads.length,
      screenN: out.screenReads.length,
      offsetSample: out.offsetReads.slice(0, 8),
      screenSample: out.screenReads,
      create: out.create,
    },
    null,
    2
  )
);
