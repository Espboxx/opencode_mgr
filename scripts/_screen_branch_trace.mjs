/**
 * Deep-trace why jsdom still hits screen.avail* during mint
 * despite non-zero span.offsetWidth (HTMLElement layout patch).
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
  process.env.OPENCODE_SCRATCH ||
  "C:/Users/93715/AppData/Local/Temp/grok-goal-449fced5b757/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());

function analyze(tok) {
  if (!tok?.startsWith("!")) return { err: "no bang" };
  let b = tok.slice(1).replace(/-/g, "+").replace(/_/g, "/");
  while (b.length % 4) b += "=";
  const buf = Buffer.from(b, "base64");
  for (let i = 85; i < 130 && i < buf.length - 8; i++) {
    if (buf[i] === 0x52) {
      return {
        len: tok.length,
        hasAAAA: tok.includes("AAAA"),
        r52: {
          at: i,
          prev: buf.readUInt32BE(i - 4),
          next: buf[i + 1],
          bodyHex: buf
            .subarray(i + 5, Math.min(i + 48, buf.length))
            .toString("hex"),
          midHex: buf.subarray(5, 48).toString("hex"),
        },
      };
    }
  }
  return { len: tok.length, hasAAAA: tok.includes("AAAA") };
}

const jar = new CookieJar();
const authUrl =
  OPENAUTH.authorizeBase + "tr" + Math.random().toString(36).slice(2);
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
  if (log.length < 500) log.push({ t: hostNow() - t0, k, v });
};
const stack = () => {
  try {
    return (new Error("x")).stack
      .split("\n")
      .slice(2, 8)
      .map((s) => s.trim().slice(0, 120));
  } catch {
    return [];
  }
};

// Screen.prototype getters
const Scr = w.Screen?.prototype || Object.getPrototypeOf(w.screen);
for (const key of [
  "width",
  "height",
  "availWidth",
  "availHeight",
  "colorDepth",
  "pixelDepth",
  "availLeft",
  "availTop",
]) {
  try {
    const d =
      Object.getOwnPropertyDescriptor(Scr, key) ||
      Object.getOwnPropertyDescriptor(w.screen, key);
    if (!d?.get) continue;
    const g = d.get;
    Object.defineProperty(Scr, key, {
      configurable: true,
      enumerable: true,
      get: function () {
        const v = g.call(this);
        push("screen." + key, { v, stack: stack() });
        return v;
      },
    });
  } catch (e) {
    push("wrap_err_screen." + key, String(e).slice(0, 80));
  }
}

// offsetWidth/Height on HTMLElement + HTMLSpanElement
for (const proto of [w.HTMLElement?.prototype, w.HTMLSpanElement?.prototype].filter(
  Boolean
)) {
  for (const dim of ["offsetWidth", "offsetHeight", "clientWidth", "clientHeight"]) {
    const d = Object.getOwnPropertyDescriptor(proto, dim);
    if (!d?.get) continue;
    const g = d.get;
    Object.defineProperty(proto, dim, {
      configurable: true,
      enumerable: true,
      get: function () {
        const v = g.call(this);
        const tag = String(this.tagName || "").toLowerCase();
        if (tag === "span" || tag === "div" || tag === "i" || v === 0) {
          push(dim, {
            tag,
            v,
            text: String(this.textContent || "").slice(0, 48),
            style: String(
              this.getAttribute?.("style") || this.style?.cssText || ""
            ).slice(0, 140),
            stack: stack().slice(0, 5),
          });
        }
        return v;
      },
    });
  }
}

// getComputedStyle for font
try {
  const oGCS = w.getComputedStyle.bind(w);
  w.getComputedStyle = function (el, pseudo) {
    const cs = oGCS(el, pseudo);
    try {
      const tag = String(el?.tagName || "").toLowerCase();
      if (tag === "span" || tag === "div") {
        push("getComputedStyle", {
          tag,
          fontSize: cs.fontSize,
          fontFamily: String(cs.fontFamily || "").slice(0, 80),
          position: cs.position,
          display: cs.display,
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

// style setters
try {
  const CSD = w.CSSStyleDeclaration?.prototype;
  if (CSD) {
    for (const prop of ["font", "fontFamily", "fontSize", "cssText"]) {
      const d = Object.getOwnPropertyDescriptor(CSD, prop);
      if (d?.set) {
        const os = d.set;
        const og = d.get;
        Object.defineProperty(CSD, prop, {
          configurable: true,
          enumerable: d.enumerable,
          get: og
            ? function () {
                return og.call(this);
              }
            : undefined,
          set: function (v) {
            push("style." + prop, String(v).slice(0, 100));
            return os.call(this, v);
          },
        });
      }
    }
  }
} catch {
  /* ignore */
}

const creates = [];
const oce = w.document.createElement.bind(w.document);
w.document.createElement = function (tag, ...rest) {
  creates.push(String(tag).toLowerCase());
  push("createElement", String(tag).toLowerCase());
  return oce(tag, ...rest);
};

const oap = w.Node.prototype.appendChild;
w.Node.prototype.appendChild = function (ch) {
  try {
    const tag = String(ch?.tagName || "").toLowerCase();
    if (tag === "span" || tag === "div" || tag === "i") {
      push("appendChild", {
        tag,
        text: String(ch.textContent || "").slice(0, 48),
        ow: ch.offsetWidth,
        oh: ch.offsetHeight,
        style: String(ch.getAttribute?.("style") || "").slice(0, 120),
      });
    }
  } catch {
    /* ignore */
  }
  return oap.call(this, ch);
};

// insertBefore too
try {
  const oib = w.Node.prototype.insertBefore;
  w.Node.prototype.insertBefore = function (ch, ref) {
    try {
      const tag = String(ch?.tagName || "").toLowerCase();
      if (tag === "span" || tag === "div") {
        push("insertBefore", {
          tag,
          text: String(ch.textContent || "").slice(0, 48),
          ow: ch.offsetWidth,
          oh: ch.offsetHeight,
        });
      }
    } catch {
      /* ignore */
    }
    return oib.call(this, ch, ref);
  };
} catch {
  /* ignore */
}

w.eval(pack.interpreter);
const bg = w.botguard;
const el = w.document.querySelector("#identifierId");
if (el) {
  el.value = acc.email;
  el.setAttribute("data-initial-value", acc.email);
}
log.length = 0;
creates.length = 0;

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
const miRes = await googleBatch(jar, {
  url,
  dsh: wiz.dsh,
  body,
  referer: pageUrl,
});
const accept = assertMiAcceptsToken(await miRes.text());

const out = {
  mi: accept,
  tok: a,
  creates,
  screenReads: log.filter((x) => String(x.k).startsWith("screen.")).slice(0, 25),
  offsetReads: log
    .filter((x) => /offset|client/.test(x.k))
    .slice(0, 50),
  appends: log.filter((x) => x.k === "appendChild" || x.k === "insertBefore").slice(0, 25),
  styles: log.filter((x) => String(x.k).startsWith("style.")).slice(0, 40),
  gcs: log.filter((x) => x.k === "getComputedStyle").slice(0, 25),
  createsLog: log.filter((x) => x.k === "createElement").slice(0, 25),
  timeline: log
    .filter((x) =>
      /screen\.|offset|append|createElement|style\.|getComputed/.test(x.k)
    )
    .slice(0, 80),
  logN: log.length,
};
writeFileSync(S + "/screen_branch_trace.json", JSON.stringify(out, null, 2));
console.log(
  JSON.stringify(
    {
      TL: accept.TL,
      uicd: accept.uicd,
      AAAA: a.hasAAAA,
      creates,
      screenN: out.screenReads.length,
      offsetN: out.offsetReads.length,
      appendN: out.appends.length,
      styleN: out.styles.length,
      gcsN: out.gcs.length,
      firstScreen: out.screenReads[0],
      firstOffsets: out.offsetReads.slice(0, 8),
      firstAppends: out.appends.slice(0, 8),
      styles: out.styles.slice(0, 12),
      gcs: out.gcs.slice(0, 6),
      timeline: out.timeline.slice(0, 40),
    },
    null,
    2
  )
);
