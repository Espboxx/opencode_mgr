/**
 * Tight isolation of layout[5][3] 0→1.
 * chrome: [9,1,1.5,[null,2160,3840],[null,904,1525],[1,1,null,1],[0,0,0]]
 * jsdom:  same but last flag 0.
 * Hypotheses: outer chrome chrome shell (2058), BarProp, focus/active, gstatic f.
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
  "C:/Users/93715/AppData/Local/Temp/grok-goal-01f64fa3363a/implementer";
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
        at: i,
        prev: buf.readUInt32BE(i - 4),
        next: buf.readUInt32BE(i + 1),
        hasAAAA: tok.includes("AAAA"),
        len: tok.length,
        bodyHex: buf
          .subarray(i + 5, Math.min(i + 37, buf.length))
          .toString("hex"),
      };
  }
  return null;
}

async function mi(jar, tok, wiz, pageUrl) {
  if (!tok?.startsWith("!")) return { err: "no bang" };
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

async function open() {
  const jar = new CookieJar();
  const authUrl =
    OPENAUTH.authorizeBase + "lt" + Math.random().toString(36).slice(2);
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
    wiz: extractWizContext(html, pageUrl),
    pack: extractBotguardPack(html),
  };
}

function parseFlag(hits) {
  for (const s of hits) {
    const m = s.match(/\[1,1,null,(\d+)\]/);
    if (m) return Number(m[1]);
  }
  return null;
}

async function mint(sess, label, apply) {
  const shell = sess.html.replace(
    /<script\b([^>]*)\bsrc\s*=\s*(["'])([^"']*)\2([^>]*)>\s*<\/script>/gi,
    (full, pre, q, src, post) => {
      const attrs = String(pre) + String(post);
      if (/\bid\s*=\s*["']base-js["']/i.test(attrs)) return full;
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
      } catch {}
  }
  const hits = [];
  const ojs = w.JSON.stringify.bind(w.JSON);
  w.JSON.stringify = function (v, ...a) {
    const s = ojs(v, ...a);
    if (
      hits.length < 30 &&
      (s.includes("[9,") ||
        s.includes("1.5") ||
        s.includes("null,1]") ||
        s.includes("null,0]"))
    )
      hits.push(s.slice(0, 200));
    return s;
  };
  if (apply) apply(w);
  w.eval(sess.pack.interpreter);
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
    }, 6000);
  });
  const accept = await mi(sess.jar, tok, sess.wiz, sess.pageUrl);
  return {
    label,
    flag: parseFlag(hits),
    hits: hits.slice(0, 6),
    bang: !!tok?.startsWith("!"),
    r52: r52(tok),
    mi: accept,
    outer: [w.outerWidth, w.outerHeight, w.innerWidth, w.innerHeight],
    bars: {
      menu: w.menubar?.visible,
      tool: w.toolbar?.visible,
      loc: w.locationbar?.visible,
      scroll: w.scrollbars?.visible,
    },
  };
}

const variants = [
  ["baseline", null],
  [
    "outer2058",
    (w) => {
      Object.defineProperty(w, "outerHeight", {
        configurable: true,
        get: () => 2058,
      });
      Object.defineProperty(w, "outerWidth", {
        configurable: true,
        get: () => 1898,
      });
    },
  ],
  [
    "bars_all_visible",
    (w) => {
      for (const k of [
        "menubar",
        "toolbar",
        "locationbar",
        "personalbar",
        "scrollbars",
        "statusbar",
      ]) {
        try {
          Object.defineProperty(w[k], "visible", {
            configurable: true,
            get: () => true,
          });
        } catch {
          w[k] = { visible: true };
        }
      }
    },
  ],
  [
    "bars_chrome_like_outer",
    (w) => {
      // chrome shell: outer > inner by chrome UI
      Object.defineProperty(w, "outerHeight", {
        configurable: true,
        get: () => 2058,
      });
      Object.defineProperty(w, "outerWidth", {
        configurable: true,
        get: () => 1898,
      });
      for (const k of [
        "menubar",
        "toolbar",
        "locationbar",
        "personalbar",
        "scrollbars",
        "statusbar",
      ]) {
        try {
          Object.defineProperty(w[k], "visible", {
            configurable: true,
            get: () => true,
          });
        } catch {
          w[k] = { visible: true };
        }
      }
    },
  ],
  [
    "toolbar_false_menubar_true",
    (w) => {
      // some headed configs hide toolbar
      try {
        Object.defineProperty(w.toolbar, "visible", {
          configurable: true,
          get: () => false,
        });
      } catch {}
      try {
        Object.defineProperty(w.menubar, "visible", {
          configurable: true,
          get: () => true,
        });
      } catch {}
      Object.defineProperty(w, "outerHeight", {
        configurable: true,
        get: () => 2058,
      });
    },
  ],
  [
    "self_top_parent_eq",
    (w) => {
      // ensure window === top === parent === self (no iframe frame)
      try {
        Object.defineProperty(w, "top", { configurable: true, get: () => w });
      } catch {}
      try {
        Object.defineProperty(w, "parent", { configurable: true, get: () => w });
      } catch {}
      try {
        Object.defineProperty(w, "self", { configurable: true, get: () => w });
      } catch {}
      try {
        Object.defineProperty(w, "frames", {
          configurable: true,
          get: () => w,
        });
      } catch {}
      Object.defineProperty(w, "outerHeight", {
        configurable: true,
        get: () => 2058,
      });
    },
  ],
  [
    "history_length_2",
    (w) => {
      try {
        Object.defineProperty(w.history, "length", {
          configurable: true,
          get: () => 2,
        });
      } catch {}
      Object.defineProperty(w, "outerHeight", {
        configurable: true,
        get: () => 2058,
      });
    },
  ],
  [
    "performance_timing_nav",
    (w) => {
      Object.defineProperty(w, "outerHeight", {
        configurable: true,
        get: () => 2058,
      });
      try {
        const now = Date.now();
        const t = {
          navigationStart: now - 2000,
          fetchStart: now - 1900,
          domainLookupStart: now - 1850,
          domainLookupEnd: now - 1840,
          connectStart: now - 1840,
          connectEnd: now - 1800,
          requestStart: now - 1790,
          responseStart: now - 1600,
          responseEnd: now - 1500,
          domLoading: now - 1400,
          domInteractive: now - 800,
          domContentLoadedEventStart: now - 700,
          domContentLoadedEventEnd: now - 690,
          domComplete: now - 100,
          loadEventStart: now - 90,
          loadEventEnd: now - 80,
        };
        Object.defineProperty(w.performance, "timing", {
          configurable: true,
          get: () => t,
        });
      } catch {}
    },
  ],
  [
    "styleMedia_type",
    (w) => {
      Object.defineProperty(w, "outerHeight", {
        configurable: true,
        get: () => 2058,
      });
      try {
        w.styleMedia = { type: "screen", matchMedium: () => true };
      } catch {}
    },
  ],
  [
    "chrome_app_isInstalled",
    (w) => {
      Object.defineProperty(w, "outerHeight", {
        configurable: true,
        get: () => 2058,
      });
      if (w.chrome) {
        try {
          w.chrome.app = {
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
            runningState: () => "cannot_run",
          };
        } catch {}
      }
    },
  ],
];

const rows = [];
for (const [label, apply] of variants) {
  try {
    const sess = await open();
    const row = await mint(sess, label, apply);
    rows.push(row);
    console.log(
      JSON.stringify({
        label: row.label,
        flag: row.flag,
        TL: row.mi?.TL,
        uicd: row.mi?.uicd,
        AAAA: row.r52?.hasAAAA,
        next: row.r52?.next,
        bang: row.bang,
        hit0: row.hits?.[0],
      })
    );
    if (row.mi?.TL) {
      writeFileSync(
        S + "/mint-accept.json",
        JSON.stringify(
          {
            engine: "jsdom",
            bang: true,
            tokenLen: row.r52?.len,
            hasAAAA: row.r52?.hasAAAA,
            loadVia: "interpreter",
            r52: row.r52,
            ...row.mi,
            via: "layout_flag_tight:" + label,
            flag: row.flag,
            ts: Date.now(),
          },
          null,
          2
        )
      );
      break;
    }
  } catch (e) {
    rows.push({ label, err: e.message });
    console.log("err", label, e.message);
  }
}

const out = {
  rows: rows.map((r) => ({
    label: r.label,
    flag: r.flag,
    TL: r.mi?.TL,
    uicd: r.mi?.uicd,
    AAAA: r.r52?.hasAAAA,
    next: r.r52?.next,
    bang: r.bang,
    hit0: r.hits?.[0],
    err: r.err,
  })),
  flag1: rows.filter((r) => r.flag === 1).map((r) => r.label),
  tl: rows.filter((r) => r.mi?.TL).map((r) => r.label),
};
writeFileSync(S + "/layout_flag_tight.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify({ flag1: out.flag1, tl: out.tl }, null, 2));
process.exit(out.tl.length ? 0 : 3);
