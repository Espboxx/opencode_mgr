import { readFileSync, writeFileSync } from "node:fs";
import { CookieJar, resolveProxy, installProxy, jarFetch, absUrl } from "../src/httpJar.js";
import { extractBotguardPack } from "../src/botguardMint.js";
import { createFingerprintEnv, CHROME_UA, OPENAUTH } from "../src/env.js";
import { parseAccounts } from "../src/accountParser.js";

const S = "C:/Users/93715/AppData/Local/Temp/grok-goal-449fced5b757/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());
const jar = new CookieJar();
const auth = OPENAUTH.authorizeBase + "sk" + Math.random().toString(36).slice(2);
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
const stacks = [];
let n = 0;
const key = "availHeight";
const d = Object.getOwnPropertyDescriptor(w.screen, key) ||
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(w.screen), key);
const base = d?.get ? d.get.bind(w.screen) : () => w.screen[key];
const target = d && Object.getOwnPropertyDescriptor(w.screen, key) ? w.screen : Object.getPrototypeOf(w.screen);
Object.defineProperty(target, key, {
  configurable: true,
  enumerable: true,
  get() {
    n++;
    if (stacks.length < 8) {
      try {
        throw new Error("s");
      } catch (e) {
        stacks.push(
          String(e.stack || "")
            .split("\n")
            .slice(1, 10)
            .map((l) => l.trim())
        );
      }
    }
    return base();
  },
});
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
const out = { n, stacks, AAAA: !!tok?.includes("AAAA"), len: tok?.length };
writeFileSync(S + "/screen_stack.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
