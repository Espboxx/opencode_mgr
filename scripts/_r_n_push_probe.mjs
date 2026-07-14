/**
 * Probe R() outcomes + n[] event codes during jsdom mint (bscframe residual).
 * Compares OPENCODE_BSC_BLANK_FAIL=0 vs default(1).
 */
import { readFileSync, writeFileSync } from "node:fs";
import {
  CookieJar,
  resolveProxy,
  installProxy,
  jarFetch,
  absUrl,
} from "../src/httpJar.js";
import { extractBotguardPack, extractWizContext } from "../src/botguardMint.js";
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
    OPENAUTH.authorizeBase + "rnp" + Math.random().toString(36).slice(2);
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
  return {
    jar,
    html,
    pageUrl,
    pack: extractBotguardPack(html),
    wiz: extractWizContext(html, pageUrl),
  };
}

async function mintOnce(sess, label) {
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

  // wrap Array.prototype.push to catch n.push(code, …)
  const ap = w.Array.prototype.push;
  w.Array.prototype.push = function (...args) {
    try {
      if (
        args.length >= 1 &&
        typeof args[0] === "number" &&
        [15, 29, 60, 64, 66, 35, 82].includes(args[0])
      ) {
        mark("n.push", { code: args[0], rest: args.slice(1, 3), len: this.length });
      }
    } catch {
      /* ignore */
    }
    return ap.apply(this, args);
  };

  const oce = w.document.createElement.bind(w.document);
  w.document.createElement = function (tag, ...rest) {
    const el = oce(tag, ...rest);
    if (String(tag).toLowerCase() === "iframe") {
      mark("iframe.create", { n: log.filter((e) => e.k === "iframe.create").length });
      try {
        const desc = Object.getOwnPropertyDescriptor(
          w.HTMLIFrameElement.prototype,
          "src"
        );
        if (desc?.set && !el.__fpSrcHook) {
          el.__fpSrcHook = true;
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
              mark("iframe.src", { v: String(v).slice(0, 80) });
              return desc.set.call(this, v);
            },
          });
        }
      } catch {
        /* ignore */
      }
      el.addEventListener(
        "load",
        () => {
          let href = null;
          let rMatch = null;
          try {
            href = el.contentWindow?.location?.href;
            rMatch = href && String(href).match(/^h/) ? null : false;
          } catch (e) {
            href = "err:" + e.message;
          }
          mark("iframe.load", {
            src: String(el.getAttribute("src") || el.src || "").slice(0, 80),
            href: String(href || "").slice(0, 80),
            R: rMatch,
          });
        },
        true
      );
    }
    return el;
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

  const iframes = [...w.document.querySelectorAll("iframe")].map((f) => ({
    src: String(f.src || "").slice(0, 80),
    attr: String(f.getAttribute("src") || "").slice(0, 80),
  }));

  return {
    label,
    blankEnv: process.env.OPENCODE_BSC_BLANK_FAIL,
    bang: !!tok?.startsWith("!"),
    len: tok?.length,
    AAAA: !!tok?.includes("AAAA"),
    nPushes: log.filter((e) => e.k === "n.push").map((e) => e.v),
    loads: log.filter((e) => e.k === "iframe.load").map((e) => e.v),
    srcs: log.filter((e) => e.k === "iframe.src").map((e) => e.v),
    createN: log.filter((e) => e.k === "iframe.create").length,
    iframes,
    log,
  };
}

const sess = await session();
const rows = [];

process.env.OPENCODE_BSC_BLANK_FAIL = "0";
rows.push(await mintOnce(sess, "blank_off"));

// need fresh env for blank on
delete process.env.OPENCODE_BSC_BLANK_FAIL;
// default is on now
rows.push(await mintOnce(sess, "blank_default_on"));

process.env.OPENCODE_BSC_BLANK_FAIL = "1";
rows.push(await mintOnce(sess, "blank_on"));

writeFileSync(S + "/r_n_push_probe.json", JSON.stringify(rows, null, 2));
console.log(
  JSON.stringify(
    rows.map((r) => ({
      label: r.label,
      bang: r.bang,
      AAAA: r.AAAA,
      len: r.len,
      createN: r.createN,
      nPushes: r.nPushes,
      loads: r.loads,
      srcs: r.srcs,
    })),
    null,
    2
  )
);
