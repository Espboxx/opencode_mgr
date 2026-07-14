/**
 * Detailed bscframe load/R/n.push timeline for jsdom blank OFF vs ON.
 * Also patches createElement to log iframe index + src sets.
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
installProxy(resolveProxy());

async function session() {
  const jar = new CookieJar();
  const authUrl =
    OPENAUTH.authorizeBase + "blt" + Math.random().toString(36).slice(2);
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
  return { jar, html, pageUrl, pack: extractBotguardPack(html) };
}

async function run(sess, blankFlag) {
  process.env.OPENCODE_BSC_BLANK_FAIL = blankFlag;
  const shell = sess.html.replace(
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
    url: sess.pageUrl,
    html: shell,
    userAgent: CHROME_UA,
  });
  for (const part of (sess.jar.header(sess.pageUrl) || "").split(";")) {
    const t = part.trim();
    if (t)
      try {
        w.document.cookie = t + "; path=/";
      } catch {
        /* ignore */
      }
  }
  Object.defineProperty(w, "outerWidth", {
    configurable: true,
    get: () => 1898,
  });
  Object.defineProperty(w, "outerHeight", {
    configurable: true,
    get: () => 2058,
  });

  const log = [];
  const t0 = Date.now();
  const mark = (k, v) => log.push({ t: Date.now() - t0, k, v });

  const ap = w.Array.prototype.push;
  w.Array.prototype.push = function (...args) {
    try {
      if (
        args.length >= 1 &&
        typeof args[0] === "number" &&
        [15, 29, 60, 64, 66, 35, 82].includes(args[0])
      ) {
        mark("n.push", { code: args[0], rest: args.slice(1, 4) });
      }
    } catch {
      /* ignore */
    }
    return ap.apply(this, args);
  };

  let iframeN = 0;
  const oce = w.document.createElement.bind(w.document);
  w.document.createElement = function (tag, ...rest) {
    const el = oce(tag, ...rest);
    if (String(tag).toLowerCase() === "iframe") {
      const id = iframeN++;
      mark("iframe.create", { id });
      el.addEventListener(
        "load",
        () => {
          let href = null;
          let R = null;
          try {
            href = el.contentWindow?.location?.href;
            R = href && String(href).match(/^h/) ? null : false;
          } catch (e) {
            href = "err:" + e.message;
            R = "throw";
          }
          mark("iframe.load", {
            id,
            attr: String(el.getAttribute("src") || "").slice(0, 60),
            src: String(el.src || "").slice(0, 80),
            href: String(href || "").slice(0, 80),
            R,
            forceBlank: !!el.__fpForceBlankFail,
            blankApplied: !!el.__fpBlankFailApplied,
            bscLoadCount: el.__fpBscLoadCount || 0,
          });
        },
        true
      );
      try {
        const desc = Object.getOwnPropertyDescriptor(
          w.HTMLIFrameElement.prototype,
          "src"
        );
        if (desc?.set) {
          Object.defineProperty(el, "src", {
            configurable: true,
            enumerable: true,
            get() {
              try {
                return desc.get.call(this);
              } catch {
                return "";
              }
            },
            set(v) {
              mark("iframe.src", {
                id,
                v: String(v).slice(0, 80),
                forceBlank: !!this.__fpForceBlankFail,
              });
              return desc.set.call(this, v);
            },
          });
        }
      } catch {
        /* ignore */
      }
    }
    return el;
  };

  // also wrap setTimeout for 0
  const oST = w.setTimeout.bind(w);
  w.setTimeout = function (cb, ms, ...r) {
    if (ms === 0 || ms === undefined)
      mark("setTimeout0", { ms, src: String(cb).slice(0, 40) });
    else if (log.filter((e) => e.k === "setTimeout").length < 8)
      mark("setTimeout", { ms });
    return oST(cb, ms, ...r);
  };

  w.eval(sess.pack.interpreter);
  const bg = w.botguard;
  const el = w.document.querySelector("#identifierId");
  if (el) {
    el.value = acc.email;
    el.setAttribute("data-initial-value", acc.email);
  }
  const emptyFns = [() => {}, () => {}, () => {}, () => {}];
  const tok = await new Promise((resolve) => {
    const t = setTimeout(() => resolve(null), 16000);
    let snap = null;
    bg.a(
      sess.pack.program,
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

  return {
    blankFlag,
    bang: !!tok?.startsWith("!"),
    AAAA: !!tok?.includes("AAAA"),
    len: tok?.length,
    iframeN,
    nPushes: log.filter((e) => e.k === "n.push").map((e) => e.v),
    loads: log.filter((e) => e.k === "iframe.load").map((e) => e.v),
    srcs: log.filter((e) => e.k === "iframe.src").map((e) => e.v),
    st0: log.filter((e) => e.k === "setTimeout0").length,
    log: log.filter(
      (e) =>
        e.k.startsWith("iframe") ||
        e.k === "n.push" ||
        e.k === "setTimeout0" ||
        e.k === "setTimeout"
    ),
  };
}

const sess = await session();
const rows = [];
rows.push(await run(sess, "0"));
rows.push(await run(sess, "1"));
writeFileSync(S + "/bsc_load_timeline.json", JSON.stringify(rows, null, 2));
console.log(
  JSON.stringify(
    rows.map((r) => ({
      blankFlag: r.blankFlag,
      bang: r.bang,
      AAAA: r.AAAA,
      len: r.len,
      iframeN: r.iframeN,
      nPushes: r.nPushes,
      loads: r.loads,
      srcs: r.srcs,
      st0: r.st0,
    })),
    null,
    2
  )
);
