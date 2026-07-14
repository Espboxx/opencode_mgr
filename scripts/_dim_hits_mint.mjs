import { readFileSync, writeFileSync } from "node:fs";
import { CookieJar, resolveProxy, installProxy, jarFetch, absUrl } from "../src/httpJar.js";
import { extractBotguardPack } from "../src/botguardMint.js";
import { createFingerprintEnv, CHROME_UA, OPENAUTH } from "../src/env.js";
import { parseAccounts } from "../src/accountParser.js";

const S = "C:/Users/93715/AppData/Local/Temp/grok-goal-449fced5b757/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());
const jar = new CookieJar();
const auth = OPENAUTH.authorizeBase + "ow" + Math.random().toString(36).slice(2);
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
const shell = html.replace(
  /<script\b([^>]*)\bsrc\s*=\s*(["'])([^"']*)\2([^>]*)>\s*<\/script>/gi,
  (full, pre, q, src, post) => {
    const attrs = String(pre) + String(post);
    if (/\bid\s*=\s*["']base-js["']/i.test(attrs)) {
      return "<script" + pre + ' id="base-js" data-src=' + q + src + q + post + "></script>";
    }
    return "";
  }
);
const { window: w } = await createFingerprintEnv({ url: pageUrl, html: shell, userAgent: CHROME_UA });
const hits = [];
const wrapDim = (proto, name) => {
  const d = Object.getOwnPropertyDescriptor(proto, name);
  if (!d?.get) return;
  const g = d.get;
  Object.defineProperty(proto, name, {
    configurable: true,
    enumerable: true,
    get: function () {
      const v = g.call(this);
      const tag = String(this.tagName || "").toLowerCase();
      if (hits.length < 80 && (tag === "span" || tag === "div" || tag === "i" || tag === "body" || name.includes("screen"))) {
        hits.push({
          name,
          tag,
          v,
          text: String(this.textContent || "").slice(0, 20),
          font: String(this.style?.font || "").slice(0, 50),
          fontSize: String(this.style?.fontSize || ""),
          attr: String(this.getAttribute?.("style") || "").slice(0, 60),
        });
      }
      return v;
    },
  });
};
for (const p of [w.HTMLElement.prototype, w.Element.prototype]) {
  for (const n of ["offsetWidth", "offsetHeight", "clientWidth", "clientHeight", "scrollWidth", "scrollHeight"]) {
    wrapDim(p, n);
  }
}
const oRect = w.Element.prototype.getBoundingClientRect;
w.Element.prototype.getBoundingClientRect = function () {
  const r = oRect.call(this);
  const tag = String(this.tagName || "").toLowerCase();
  if (hits.length < 80 && (tag === "span" || tag === "div")) {
    hits.push({ name: "gBCR", tag, w: r.width, h: r.height, text: String(this.textContent || "").slice(0, 16) });
  }
  return r;
};
const screenHits = [];
for (const k of ["width", "height", "availWidth", "availHeight"]) {
  const d = Object.getOwnPropertyDescriptor(w.screen, k);
  const base = d?.get ? d.get.bind(w.screen) : () => w.screen[k];
  Object.defineProperty(w.screen, k, {
    configurable: true,
    enumerable: true,
    get() {
      screenHits.push(k);
      return base();
    },
  });
}
const create = {};
const oc = w.document.createElement.bind(w.document);
w.document.createElement = function (tag, ...rest) {
  const t = String(tag).toLowerCase();
  create[t] = (create[t] || 0) + 1;
  return oc(tag, ...rest);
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
  const t = setTimeout(() => resolve(null), 14000);
  let snap = null;
  bg.a(pack.program, (s) => { snap = s; }, true, undefined, () => {}, [[], []], "", false, empty);
  setTimeout(() => { try { bg.f?.(() => {}); } catch {} }, 40);
  setTimeout(() => {
    if (typeof snap === "function") snap((t2) => { clearTimeout(t); resolve(String(t2)); }, [null, null, null, null]);
    else { clearTimeout(t); resolve(null); }
  }, 5500);
});
const out = {
  create,
  hits: hits.slice(0, 40),
  screenHits,
  bang: !!tok?.startsWith("!"),
  AAAA: !!tok?.includes("AAAA"),
  len: tok?.length,
  prefix: pack.program.slice(0, 4),
};
writeFileSync(S + "/dim_hits_mint.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
