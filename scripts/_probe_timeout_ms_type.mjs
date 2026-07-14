/**
 * Log exact typeof/value of setTimeout delay from BG M path.
 * Confirms whether x is true→1, ''→0, or real 0.
 */
import { readFileSync, writeFileSync } from "node:fs";
import {
  CookieJar,
  resolveProxy,
  installProxy,
  jarFetch,
  absUrl,
} from "../src/httpJar.js";
import { extractBotguardPack } from "../src/botguardMint.js";
import {
  createFingerprintEnv,
  CHROME_UA,
  OPENAUTH,
} from "../src/env.js";
import { parseAccounts } from "../src/accountParser.js";

const S =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-449fced5b757/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());

const jar = new CookieJar();
const authUrl =
  OPENAUTH.authorizeBase + "mt" + Math.random().toString(36).slice(2);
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

const log = [];
// Hook UNDER googleish wrapper by replacing after env applied
// Install a proxy on the raw timer path: wrap again on top
const cur = w.setTimeout;
w.setTimeout = function (cb, ms, ...rest) {
  const entry = {
    typeofMs: typeof ms,
    ms,
    numberMs: Number(ms),
    isTrue: ms === true,
    isFalse: ms === false,
    isEmpty: ms === "",
    isZero: ms === 0,
    cbHead: (() => {
      try {
        return Function.prototype.toString.call(cb).slice(0, 60);
      } catch {
        return "";
      }
    })(),
  };
  if (
    entry.numberMs === 0 ||
    entry.numberMs === 1 ||
    entry.numberMs === 30000 ||
    entry.isTrue ||
    entry.isEmpty
  ) {
    log.push(entry);
  }
  return cur.call(this, cb, ms, ...rest);
};

w.eval(pack.interpreter);
const bg = w.botguard;
const el = w.document.querySelector("#identifierId");
if (el) {
  el.value = acc.email;
  el.setAttribute("data-initial-value", acc.email);
}

const emptyFns = [() => {}, () => {}, () => {}, () => {}];
const tok = await new Promise((resolve) => {
  const t = setTimeout(() => resolve(null), 12000);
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

const out = {
  bang: tok?.startsWith("!"),
  len: tok?.length,
  AAAA: tok?.includes("AAAA"),
  log,
  rIC: typeof w.requestIdleCallback,
};
writeFileSync(S + "/probe_timeout_ms_type.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
