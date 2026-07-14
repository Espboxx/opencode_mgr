/**
 * Inventory generate_204 / img + iframe during jsdom mint after bscframe ship.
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

function r52(tok) {
  if (!tok?.startsWith("!")) return null;
  let b = tok.slice(1).replace(/-/g, "+").replace(/_/g, "/");
  while (b.length % 4) b += "=";
  const buf = Buffer.from(b, "base64");
  for (let i = 85; i < 130 && i < buf.length - 8; i++) {
    if (buf[i] === 0x52)
      return {
        next: buf.readUInt32BE(i + 1),
        prev: buf.readUInt32BE(i - 4),
        hasAAAA: tok.includes("AAAA"),
        len: tok.length,
        bodyHex: buf.subarray(i + 5, i + 37).toString("hex"),
      };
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
const authUrl =
  OPENAUTH.authorizeBase + "ib" + Math.random().toString(36).slice(2);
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
Object.defineProperty(w, "outerWidth", {
  configurable: true,
  get: () => 1898,
});
Object.defineProperty(w, "outerHeight", {
  configurable: true,
  get: () => 1058,
});

const imgSrc = [];
const iframeSrc = [];
try {
  const proto = w.HTMLImageElement?.prototype;
  const d = Object.getOwnPropertyDescriptor(proto, "src");
  if (d?.set) {
    const os = d.set;
    Object.defineProperty(proto, "src", {
      configurable: true,
      enumerable: true,
      get: d.get,
      set(v) {
        imgSrc.push(String(v || "").slice(0, 120));
        return os.call(this, v);
      },
    });
  }
} catch {}
try {
  const proto = w.HTMLIFrameElement?.prototype;
  const d = Object.getOwnPropertyDescriptor(proto, "src");
  if (d?.set) {
    const os = d.set;
    Object.defineProperty(proto, "src", {
      configurable: true,
      enumerable: true,
      get: d.get,
      set(v) {
        iframeSrc.push(String(v || "").slice(0, 120));
        return os.call(this, v);
      },
    });
  }
} catch {}

w.eval(pack.interpreter);
const bg = w.botguard;
let el = w.document.querySelector("#identifierId");
if (!el) {
  el = w.document.createElement("input");
  el.id = "identifierId";
  el.type = "text";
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
await new Promise((r) => setTimeout(r, 50));

const imgs = [...w.document.querySelectorAll("img")].map((i) => ({
  src: String(i.src || "").slice(0, 100),
  complete: i.complete,
  nw: i.naturalWidth,
}));
const ifr = [...w.document.querySelectorAll("iframe")].map((f) => ({
  src: String(f.src || "").slice(0, 80),
  rs: (() => {
    try {
      return f.contentWindow.document.readyState;
    } catch (e) {
      return e.message;
    }
  })(),
}));
const accept = await mi(jar, tok, wiz, pageUrl);
const out = {
  imgSrc,
  iframeSrc,
  imgs,
  ifr,
  bang: !!tok?.startsWith("!"),
  r52: r52(tok),
  mi: accept,
  prefix: pack.program.slice(0, 4),
};
writeFileSync(S + "/jsdom_img_beacon_mint.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
process.exit(accept?.TL ? 0 : 3);
