/**
 * Probe R()-equivalent at bscframe load time: href.match(/^h/) ? null : false
 * Log exact values when BG would see them.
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
  OPENAUTH.authorizeBase + "rk" + Math.random().toString(36).slice(2);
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
const hostNow = Date.now.bind(Date);
const t0 = hostNow();
const push = (k, v) => log.push({ t: hostNow() - t0, k, v });

// Capture-phase FIRST on every iframe load
const origCreate = w.document.createElement.bind(w.document);
w.document.createElement = function (tag, ...rest) {
  const el = origCreate(tag, ...rest);
  if (String(tag).toLowerCase() === "iframe") {
    const n = log.filter((e) => e.k === "iframe.create").length;
    push("iframe.create", { n });
    el.addEventListener(
      "load",
      () => {
        let href = null,
          match = null,
          err = null,
          rs = null,
          R = null;
        try {
          href = el.contentWindow?.location?.href;
          match = href != null ? !!String(href).match(/^h/) : null;
          // R semantics: match ? null : false
          R = match ? null : false;
          rs = el.contentDocument?.readyState;
        } catch (e) {
          err = String(e.message || e);
          // R catch path returns ""+error → truthy string → fail
          R = "ERR:" + err;
        }
        push("iframe.load.R", {
          n,
          src: String(el.src || "").slice(0, 80),
          href,
          match,
          R: R === null ? "null_SUCCESS" : R === false ? "false_FAIL" : R,
          rs,
          err,
        });
      },
      true
    );
  }
  return el;
};

w.eval(pack.interpreter);
const bg = w.botguard;
const el = w.document.querySelector("#identifierId");
if (el) {
  el.value = acc.email;
  el.setAttribute("data-initial-value", acc.email);
}
log.length = 0;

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
  events: log,
};
writeFileSync(S + "/probe_r_check.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
