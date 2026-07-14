/**
 * During jsdom mint, capture any Error.stack / thrown errors containing
 * node_modules or absolute paths (host leak residual).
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
  OPENAUTH.authorizeBase + "slm" + Math.random().toString(36).slice(2);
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

const leaks = [];
const samples = [];
const leakRe =
  /node_modules|opencodego_mgr|file:\/\/\/|\\code\\|Users\\93715|jsdom\\lib/i;

// Hook Error constructor stack after create
const OE = w.Error;
const wrapErr = (E) => {
  try {
    const d = Object.getOwnPropertyDescriptor(E.prototype, "stack");
    // sample some throws
  } catch {
    /* ignore */
  }
};
wrapErr(w.Error);

// Intercept console and unhandled
w.addEventListener("error", (ev) => {
  const s = String(ev?.error?.stack || ev?.message || "");
  if (leakRe.test(s)) leaks.push({ k: "window.error", s: s.slice(0, 300) });
});

// Periodic stack sample via throwing from BG context
const origCE = w.document.createElement.bind(w.document);
w.document.createElement = function (tag, ...rest) {
  const el = origCE(tag, ...rest);
  if (String(tag).toLowerCase() === "audio" || String(tag).toLowerCase() === "video") {
    try {
      const cpt = el.canPlayType.bind(el);
      el.canPlayType = function (type) {
        try {
          return cpt(type);
        } catch (e) {
          const s = String(e.stack || e.message || "");
          if (leakRe.test(s)) leaks.push({ k: "canPlayType", s: s.slice(0, 400) });
          throw e;
        }
      };
    } catch {
      /* ignore */
    }
  }
  return el;
};

// Patch Function to catch stack on new Error inside interpreter — too heavy.
// Instead after mint, force brand checks.
w.eval(pack.interpreter);
const bg = w.botguard;
const el = w.document.querySelector("#identifierId");
if (el) {
  el.value = acc.email;
  el.setAttribute("data-initial-value", acc.email);
}

// Sample Error.stack mid-mint via interval
const iv = setInterval(() => {
  try {
    throw new w.Error("probe");
  } catch (e) {
    const s = String(e.stack || "");
    samples.push(s.slice(0, 200));
    if (leakRe.test(s)) leaks.push({ k: "Error.probe", s: s.slice(0, 400) });
  }
  try {
    const v = w.document.createElement("video");
    v.canPlayType("video/mp4");
    try {
      w.HTMLMediaElement.prototype.canPlayType.call({}, "video/mp4");
    } catch (e) {
      const s = String(e.stack || "");
      samples.push("brand:" + s.slice(0, 200));
      if (leakRe.test(s)) leaks.push({ k: "canPlay.brand", s: s.slice(0, 400) });
    }
  } catch (e) {
    const s = String(e.stack || "");
    if (leakRe.test(s)) leaks.push({ k: "canPlay.outer", s: s.slice(0, 400) });
  }
}, 200);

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
clearInterval(iv);

const out = {
  bang: !!tok?.startsWith("!"),
  AAAA: !!tok?.includes("AAAA"),
  len: tok?.length,
  leakN: leaks.length,
  leaks: leaks.slice(0, 20),
  samples: samples.slice(0, 6),
};
writeFileSync(S + "/stack_leak_mint.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
