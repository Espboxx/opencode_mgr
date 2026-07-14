/**
 * Log getComputedStyle calls during jsdom mint (r52_body_writers: jsdom 28×, chrome 0×).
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
import { createFingerprintEnv, CHROME_UA, OPENAUTH } from "../src/env.js";
import { parseAccounts } from "../src/accountParser.js";

const S =
  process.env.OPENCODE_SCRATCH ||
  "C:/Users/93715/AppData/Local/Temp/grok-goal-449fced5b757/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
process.env.OPENCODE_BSC_BLANK_FAIL = "0";
installProxy(resolveProxy());

const jar = new CookieJar();
const auth =
  OPENAUTH.authorizeBase + "gcs" + Math.random().toString(36).slice(2);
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
const t0 = Date.now();
const og = w.getComputedStyle.bind(w);
w.getComputedStyle = function (el, pseudo) {
  let tag = "";
  let fontSize = "";
  let fontFamily = "";
  let styleAttr = "";
  try {
    tag = String(el?.tagName || "").toLowerCase();
    styleAttr = String(el?.getAttribute?.("style") || "").slice(0, 80);
    const cs = og(el, pseudo);
    fontSize = cs.fontSize;
    fontFamily = String(cs.fontFamily || "").slice(0, 40);
  } catch {
    tag = "err";
  }
  if (log.length < 50)
    log.push({
      t: Date.now() - t0,
      tag,
      fontSize,
      fontFamily,
      styleAttr,
      pseudo: pseudo || null,
    });
  return og(el, pseudo);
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

const out = {
  n: log.length,
  log,
  tags: [...new Set(log.map((x) => x.tag))],
  sizes: [...new Set(log.map((x) => x.fontSize))],
  bang: !!tok?.startsWith("!"),
  AAAA: !!tok?.includes("AAAA"),
  len: tok?.length,
};
writeFileSync(S + "/gcs_mint_log.json", JSON.stringify(out, null, 2));
console.log(
  JSON.stringify(
    {
      n: out.n,
      tags: out.tags,
      sizes: out.sizes,
      sample: log.slice(0, 12),
      late: log.slice(-5),
      bang: out.bang,
      AAAA: out.AAAA,
    },
    null,
    2
  )
);
