/**
 * After layout fix (no gcs from offsetWidth): log offsetWidth values,
 * screen.* hits, Date.now count, dpr, r52, MI during shipped mint path.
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
import { createFingerprintEnv, CHROME_UA, OPENAUTH, RPC } from "../src/env.js";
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
process.env.BOTGUARD_COLLECT_MS = "6000";
installProxy(resolveProxy());

function r52full(tok) {
  if (!tok?.startsWith("!")) return null;
  let b = tok.slice(1).replace(/-/g, "+").replace(/_/g, "/");
  while (b.length % 4) b += "=";
  const buf = Buffer.from(b, "base64");
  for (let i = 85; i < 130 && i < buf.length - 8; i++) {
    if (buf[i] === 0x52) {
      const next = buf.readUInt32BE(i + 1);
      const payload = buf.subarray(i + 5, Math.min(i + 5 + next, buf.length));
      return {
        prev: buf.readUInt32BE(i - 4),
        next,
        hasAAAA: tok.includes("AAAA"),
        len: tok.length,
        bytes: buf.length,
        payloadHex: payload.toString("hex"),
        body: payload.subarray(6).toString("hex"),
        bodyLen: Math.max(0, payload.length - 6),
        marker: payload.subarray(0, 6).toString("hex"),
        midHex: buf.subarray(5, 48).toString("hex"),
        preRHex: buf.subarray(Math.max(0, i - 24), i).toString("hex"),
      };
    }
  }
  return null;
}

const jar = new CookieJar();
const auth =
  OPENAUTH.authorizeBase + "fb" + Math.random().toString(36).slice(2);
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

const hostNow = Date.now.bind(Date);
const t0 = hostNow();
const log = [];
const push = (k, v) => {
  if (log.length < 400) log.push({ t: hostNow() - t0, k, v });
};

// offsetWidth values (no gcs inside getter now)
for (const proto of [w.HTMLElement?.prototype, w.Element?.prototype].filter(
  Boolean
)) {
  const d = Object.getOwnPropertyDescriptor(proto, "offsetWidth");
  if (d?.get) {
    const g = d.get;
    Object.defineProperty(proto, "offsetWidth", {
      configurable: true,
      enumerable: true,
      get: function () {
        const v = g.call(this);
        const tag = String(this.tagName || "").toLowerCase();
        if (tag === "span" || tag === "div" || tag === "i") {
          push("offsetWidth", {
            tag,
            v,
            text: String(this.textContent || "").slice(0, 20),
            style: String(this.getAttribute?.("style") || "").slice(0, 100),
          });
        }
        return v;
      },
    });
  }
}

for (const key of [
  "width",
  "height",
  "availWidth",
  "availHeight",
  "availLeft",
  "availTop",
  "colorDepth",
  "pixelDepth",
]) {
  try {
    const d = Object.getOwnPropertyDescriptor(w.screen, key);
    const base = d?.get
      ? d.get.bind(w.screen)
      : () => w.screen[key];
    Object.defineProperty(w.screen, key, {
      configurable: true,
      enumerable: true,
      get() {
        const v = base();
        push("screen." + key, v);
        return v;
      },
    });
  } catch {
    /* ignore */
  }
}

let dateNowN = 0;
const odn = w.Date.now.bind(w.Date);
w.Date.now = function now() {
  dateNowN++;
  push("Date.now", dateNowN);
  return odn();
};

let dprN = 0;
try {
  const dd = Object.getOwnPropertyDescriptor(w, "devicePixelRatio");
  if (dd?.get) {
    Object.defineProperty(w, "devicePixelRatio", {
      configurable: true,
      enumerable: true,
      get() {
        dprN++;
        push("dpr", dprN);
        return dd.get.call(this);
      },
    });
  }
} catch {
  /* ignore */
}

let gcsN = 0;
const ogcs = w.getComputedStyle.bind(w);
w.getComputedStyle = function (...a) {
  gcsN++;
  return ogcs(...a);
};

const stVals = [];
const ost = w.setTimeout.bind(w);
w.setTimeout = function (fn, ms, ...rest) {
  stVals.push(Number(ms) || 0);
  return ost(fn, ms, ...rest);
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
  setTimeout(() => {
    try {
      if (typeof bg.f === "function") bg.f(() => {});
    } catch {
      /* ignore */
    }
  }, 40);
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
  }, 5500);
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

const r52 = r52full(tok);
const out = {
  prefix: pack.program.slice(0, 4),
  bang: !!tok?.startsWith("!"),
  AAAA: !!tok?.includes("AAAA"),
  len: tok?.length,
  r52,
  mi,
  dateNowN,
  dprN,
  gcsN,
  stVals: [...new Set(stVals)].sort((a, b) => a - b),
  stAll: stVals.slice(0, 20),
  offsetN: log.filter((x) => x.k === "offsetWidth").length,
  offsetSample: log.filter((x) => x.k === "offsetWidth").slice(0, 20),
  screenHits: log
    .filter((x) => String(x.k).startsWith("screen."))
    .slice(0, 20),
  dprHits: log.filter((x) => x.k === "dpr").slice(0, 10),
};

writeFileSync(S + "/font_branch_mint.json", JSON.stringify(out, null, 2));
console.log(
  JSON.stringify(
    {
      prefix: out.prefix,
      AAAA: out.AAAA,
      r52: out.r52 && {
        prev: out.r52.prev,
        next: out.r52.next,
        bodyLen: out.r52.bodyLen,
        marker: out.r52.marker,
      },
      mi,
      dateNowN,
      dprN,
      gcsN,
      offsetN: out.offsetN,
      offsetSample: out.offsetSample,
      screenHits: out.screenHits,
      stVals: out.stVals,
    },
    null,
    2
  )
);
process.exit(mi?.TL ? 0 : 3);
