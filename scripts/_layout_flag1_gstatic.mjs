/**
 * With gstatic loaded (emits layout via AccountsSignInUi), A/B host surfaces
 * that flip layout[5][3] 0→1. chrome_layout_stack: chrome flag=1; gstatic_fe_mint flag=0.
 */
import { readFileSync, writeFileSync } from "node:fs";
import {
  CookieJar,
  resolveProxy,
  installProxy,
  jarFetch,
  absUrl,
} from "../src/httpJar.js";
import {
  extractBotguardPack,
  extractAccountsSignInUiScriptUrl,
} from "../src/botguardMint.js";
import {
  createFingerprintEnv,
  CHROME_UA,
  OPENAUTH,
} from "../src/env.js";
import { parseAccounts } from "../src/accountParser.js";
import { fetch as ufetch, getGlobalDispatcher } from "undici";

const S =
  process.env.OPENCODE_SCRATCH ||
  "C:/Users/93715/AppData/Local/Temp/grok-goal-449fced5b757/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());
process.env.OPENCODE_JSDOM_ALLOW_GSTATIC = "1";
process.env.OPENCODE_BSC_LOAD_MS = "140";

function parseFlag(hits) {
  for (const s of hits) {
    const m = String(s).match(/\[1,1,null,(\d+)\]/);
    if (m) return Number(m[1]);
  }
  return null;
}

async function session() {
  const jar = new CookieJar();
  const auth =
    OPENAUTH.authorizeBase + "lf" + Math.random().toString(36).slice(2);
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
  return {
    jar,
    html,
    pageUrl,
    pack: extractBotguardPack(html),
    gstaticUrl: extractAccountsSignInUiScriptUrl(html),
  };
}

async function run(label, apply) {
  const sess = await session();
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
    allowGstaticScripts: true,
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
  if (apply) apply(w);

  const hits = [];
  const ojs = w.JSON.stringify.bind(w.JSON);
  w.JSON.stringify = function (v, ...a) {
    const s = ojs(v, ...a);
    if (s.startsWith("[9,") && hits.length < 10) hits.push(s);
    return s;
  };

  w._F_jsUrl = sess.gstaticUrl;
  if (!w._) w._ = {};
  if (!w._.ia) w._.ia = {};
  w._.ia._F_jsUrl = sess.gstaticUrl;

  const onU = () => {};
  process.on("uncaughtException", onU);
  process.on("unhandledRejection", onU);
  try {
    const res = await ufetch(sess.gstaticUrl, {
      dispatcher: getGlobalDispatcher(),
      headers: {
        "user-agent": CHROME_UA,
        referer: sess.pageUrl,
        cookie: sess.jar.header(sess.pageUrl) || "",
      },
    });
    const bundle = await res.text();
    w.eval(
      "try{this._F_jsUrl=" +
        JSON.stringify(sess.gstaticUrl) +
        ";}catch(e){}\n" +
        bundle
    );
  } catch (e) {
    process.off("uncaughtException", onU);
    process.off("unhandledRejection", onU);
    return { label, err: String(e.message || e).slice(0, 100) };
  }
  // settle + try invoke layout emitters
  await new Promise((r) => setTimeout(r, 300));
  try {
    if (typeof w._?.x?.Fe === "function") {
      w._.x.Fe();
      w._.x.Fe();
    }
  } catch {
    /* ignore */
  }
  // also eval interpreter which may trigger layout during mint path
  try {
    w.eval(sess.pack.interpreter);
    const bg = w.botguard;
    const el = w.document.querySelector("#identifierId");
    if (el) {
      el.value = acc.email;
      el.setAttribute("data-initial-value", acc.email);
    }
    if (bg?.a) {
      bg.a(
        sess.pack.program,
        () => {},
        true,
        undefined,
        () => {},
        [[], []],
        "",
        false,
        [() => {}, () => {}, () => {}, () => {}]
      );
    }
  } catch {
    /* ignore */
  }
  await new Promise((r) => setTimeout(r, 2500));
  process.off("uncaughtException", onU);
  process.off("unhandledRejection", onU);

  return {
    label,
    flag: parseFlag(hits),
    hits: hits.slice(0, 4),
    outer: [w.outerWidth, w.outerHeight],
    bars: {
      menu: w.menubar?.visible,
      tool: w.toolbar?.visible,
      loc: w.locationbar?.visible,
    },
    hasFocus: w.document.hasFocus?.(),
    chrome: !!w.chrome,
    webdriver: w.navigator?.webdriver,
  };
}

const variants = [
  ["baseline", null],
  [
    "outer_exact",
    (w) => {
      Object.defineProperty(w, "outerWidth", {
        configurable: true,
        get: () => 1898,
      });
      Object.defineProperty(w, "outerHeight", {
        configurable: true,
        get: () => 2058,
      });
    },
  ],
  [
    "chrome_app",
    (w) => {
      try {
        w.chrome = w.chrome || {};
        w.chrome.app = w.chrome.app || {
          isInstalled: false,
          InstallState: {
            DISABLED: "disabled",
            INSTALLED: "installed",
            NOT_INSTALLED: "not_installed",
          },
          RunningState: {
            CANNOT_RUN: "cannot_run",
            READY_TO_RUN: "ready_to_run",
            RUNNING: "running",
          },
          getDetails: () => null,
          getIsInstalled: () => false,
        };
      } catch {
        /* ignore */
      }
    },
  ],
  [
    "focus_input",
    (w) => {
      try {
        let el = w.document.querySelector("#identifierId");
        if (!el) {
          el = w.document.createElement("input");
          el.id = "identifierId";
          w.document.body.appendChild(el);
        }
        el.focus();
      } catch {
        /* ignore */
      }
    },
  ],
  [
    "screenLeftTop",
    (w) => {
      Object.defineProperty(w, "screenLeft", {
        configurable: true,
        get: () => 0,
      });
      Object.defineProperty(w, "screenTop", {
        configurable: true,
        get: () => 0,
      });
      Object.defineProperty(w, "screenX", {
        configurable: true,
        get: () => 0,
      });
      Object.defineProperty(w, "screenY", {
        configurable: true,
        get: () => 0,
      });
    },
  ],
  [
    "matchMedia_pointer",
    (w) => {
      const om = w.matchMedia?.bind(w);
      if (!om) return;
      w.matchMedia = function (q) {
        const m = om(q);
        if (/pointer:\s*fine|hover:\s*hover/i.test(String(q))) {
          try {
            Object.defineProperty(m, "matches", {
              configurable: true,
              get: () => true,
            });
          } catch {
            /* ignore */
          }
        }
        return m;
      };
    },
  ],
  [
    "combo_chrome",
    (w) => {
      Object.defineProperty(w, "outerWidth", {
        configurable: true,
        get: () => 1898,
      });
      Object.defineProperty(w, "outerHeight", {
        configurable: true,
        get: () => 2058,
      });
      try {
        let el = w.document.querySelector("#identifierId");
        if (!el) {
          el = w.document.createElement("input");
          el.id = "identifierId";
          w.document.body.appendChild(el);
        }
        el.focus();
      } catch {
        /* ignore */
      }
      try {
        w.chrome = w.chrome || {};
        w.chrome.app = {
          isInstalled: false,
          getDetails: () => null,
          getIsInstalled: () => false,
        };
      } catch {
        /* ignore */
      }
    },
  ],
];

const rows = [];
for (const [label, apply] of variants) {
  try {
    const row = await run(label, apply);
    rows.push(row);
    console.log(
      JSON.stringify({
        label: row.label,
        flag: row.flag,
        hits: row.hits?.map((h) => h.slice(0, 70)),
        err: row.err,
      })
    );
  } catch (e) {
    rows.push({ label, err: String(e.message || e) });
    console.log(JSON.stringify(rows[rows.length - 1]));
  }
}
writeFileSync(
  S + "/layout_flag1_gstatic.json",
  JSON.stringify(
    {
      rows,
      flag1: rows.filter((r) => r.flag === 1).map((r) => r.label),
    },
    null,
    2
  )
);
console.log(
  "flag1 labels:",
  rows.filter((r) => r.flag === 1).map((r) => r.label)
);
