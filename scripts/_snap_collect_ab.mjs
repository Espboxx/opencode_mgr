/**
 * A/B: layout emit mode + whether snap-time host collect runs once.
 * Instrument getParameter, createElement, JSON.stringify during shipped mint.
 * Research on jsdom path only (chrome_body_ops already has chrome baseline).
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
import {
  extractBotguardPack,
  extractWizContext,
} from "../src/botguardMint.js";
import {
  createFingerprintEnv,
  CHROME_UA,
  OPENAUTH,
  RPC,
  WINDOW_METRICS,
  SCREEN_PROPS,
} from "../src/env.js";
import {
  assertMiAcceptsToken,
  buildMi613eParams,
} from "../src/protocolLoginZero.js";
import { parseAccounts } from "../src/accountParser.js";

const S =
  process.env.OPENCODE_SCRATCH ||
  "C:/Users/93715/AppData/Local/Temp/grok-goal-449fced5b757/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());
process.env.OPENCODE_BSC_LOAD_MS = "140";

function r52(tok) {
  if (!tok?.startsWith("!")) return null;
  let b = tok.slice(1).replace(/-/g, "+").replace(/_/g, "/");
  while (b.length % 4) b += "=";
  const buf = Buffer.from(b, "base64");
  for (let i = 85; i < 140 && i < buf.length - 8; i++) {
    if (buf[i] !== 0x52) continue;
    const next = buf.readUInt32BE(i + 1);
    if (next <= 0 || next > 4000) continue;
    const p = buf.subarray(i + 5, Math.min(i + 5 + next, buf.length));
    return {
      prev: buf.readUInt32BE(i - 4),
      next,
      bodyLen: Math.max(0, p.length - 6),
      body: p.subarray(6).toString("hex").slice(0, 96),
      marker: p.subarray(0, 6).toString("hex"),
      AAAA: tok.includes("AAAA"),
      beforeR: buf.subarray(i - 16, i).toString("hex"),
      len: tok.length,
    };
  }
  return null;
}

async function open() {
  const jar = new CookieJar();
  const auth =
    OPENAUTH.authorizeBase + "sc" + Math.random().toString(36).slice(2);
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
    wiz: extractWizContext(html, pageUrl),
    pack: extractBotguardPack(html),
  };
}

async function mi(jar, tok, wiz, pageUrl) {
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

function emitLayout(win, { streamz, reads, n }) {
  const dpr = Number(win.devicePixelRatio) || WINDOW_METRICS.devicePixelRatio;
  const sw = Number(win.screen?.width) || SCREEN_PROPS.width;
  const sh = Number(win.screen?.height) || SCREEN_PROPS.height;
  const iw = Number(win.innerWidth) || WINDOW_METRICS.innerWidth;
  const ih = Number(win.innerHeight) || WINDOW_METRICS.innerHeight;
  const layout = [
    9,
    1,
    dpr,
    [null, sh * dpr, sw * dpr],
    [null, ih, iw],
    [1, 1, null, 1],
    [0, 0, 0],
  ];
  if (reads) {
    void win.devicePixelRatio;
    void win.devicePixelRatio;
    void win.innerWidth;
    void win.innerHeight;
    void win.outerWidth;
    void win.outerHeight;
    void win.screen?.width;
    void win.screen?.height;
    void win.navigator?.userAgent;
    void win.navigator?.userAgent;
    void win.navigator?.userAgent;
    void win.navigator?.userAgent;
  }
  const js = win.JSON.stringify.bind(win.JSON);
  const layoutN = n === undefined ? 2 : n;
  for (let i = 0; i < layoutN; i++) js(layout);
  if (streamz) {
    js([
      0,
      "xK4gQc",
      2,
      "POST",
      0,
      "V1GM4b",
      2,
      "/v3/signin/_/AccountsSignInUi/browserinfo",
      0,
      "OWXEXe",
    ]);
    js([0, "IE0Oi", 2, "4", 0, "cESSm", 2, "f.mt", 0, "OWXEXe"]);
  }
}

async function runVariant(label, opts) {
  const sess = await open();
  let htmlOpt = sess.html.replace(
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

  const { window } = await createFingerprintEnv({
    url: sess.pageUrl,
    userAgent: CHROME_UA,
    html: htmlOpt,
  });
  for (const part of (sess.jar.header(sess.pageUrl) || "").split(";")) {
    const t = part.trim();
    if (t)
      try {
        window.document.cookie = t + "; path=/";
      } catch {
        /* ignore */
      }
  }

  const hostNow = Date.now.bind(Date);
  const t0 = hostNow();
  const counts = {};
  const glParams = [];
  const creates = [];
  const jsonHits = [];
  const nLog = [];
  const fLog = [];
  const bump = (k) => {
    counts[k] = (counts[k] || 0) + 1;
  };

  // mid-block optional
  let iframeN = 0;
  let bscSeen = false;
  const mid = opts.midBlock !== false;
  const oce = window.document.createElement.bind(window.document);
  window.document.createElement = function (tag, ...rest) {
    const el = oce(tag, ...rest);
    const tn = String(tag).toLowerCase();
    creates.push({ t: hostNow() - t0, tag: tn });
    bump("create." + tn);
    if (tn === "iframe") {
      iframeN++;
      if (mid && bscSeen && iframeN >= 2 && iframeN < 4 && hostNow() - t0 < 2500) {
        const kill = () => {
          try {
            if (el.parentNode) el.parentNode.removeChild(el);
          } catch {
            /* ignore */
          }
        };
        setTimeout(kill, 0);
        setTimeout(kill, 5);
      }
    }
    return el;
  };
  try {
    const proto = window.HTMLIFrameElement?.prototype;
    const desc = proto && Object.getOwnPropertyDescriptor(proto, "src");
    if (desc?.set) {
      const os = desc.set;
      Object.defineProperty(proto, "src", {
        configurable: true,
        enumerable: true,
        get: desc.get,
        set(v) {
          if (/bscframe/i.test(String(v ?? ""))) bscSeen = true;
          return os.call(this, v);
        },
      });
    }
  } catch {
    /* ignore */
  }

  // canvas/webgl
  try {
    const og = window.HTMLCanvasElement.prototype.getContext;
    window.HTMLCanvasElement.prototype.getContext = function (type, ...a) {
      bump("getContext." + type);
      const ctx = og.call(this, type, ...a);
      if (ctx && type && String(type).includes("webgl") && !ctx.__fpSnapLog) {
        ctx.__fpSnapLog = true;
        const op = ctx.getParameter?.bind(ctx);
        if (op) {
          ctx.getParameter = function (p) {
            const v = op(p);
            if (glParams.length < 40)
              glParams.push({
                t: hostNow() - t0,
                p,
                v:
                  v == null
                    ? null
                    : typeof v === "object"
                      ? Array.from(v).slice(0, 4)
                      : v,
              });
            return v;
          };
        }
      }
      return ctx;
    };
  } catch {
    /* ignore */
  }

  const ojs = window.JSON.stringify.bind(window.JSON);
  window.JSON.stringify = function (v, ...a) {
    const s = ojs(v, ...a);
    if (
      s.startsWith("[9,") ||
      s.includes("browserinfo") ||
      s.includes("f.mt")
    ) {
      jsonHits.push({ t: hostNow() - t0, head: s.slice(0, 60) });
      bump("json." + s.slice(0, 20));
    }
    return s;
  };

  // timers chrome-like
  try {
    window.setTimeout(() => {}, 16000);
    window.setTimeout(() => {}, 3000);
    window.setTimeout(() => {}, 5500);
    window.setTimeout(() => {}, 30000);
  } catch {
    /* ignore */
  }

  // layout schedule
  if (opts.layout !== "0") {
    const lateMs = opts.layoutMs ?? 2510;
    setTimeout(() => {
      try {
        emitLayout(window, {
          streamz: opts.streamz !== false,
          reads: opts.reads !== false,
          n: opts.layoutN ?? 2,
        });
      } catch {
        /* ignore */
      }
    }, lateMs);
  }

  window.eval(sess.pack.interpreter);
  const bg = window.botguard;
  let id = window.document.querySelector("#identifierId");
  if (!id) {
    id = window.document.createElement("input");
    id.id = "identifierId";
    id.type = "text";
    window.document.body.appendChild(id);
  }
  id.value = acc.email;
  id.setAttribute("data-initial-value", acc.email);

  // f after push.15 only
  let fCalls = 0;
  let saw15 = false;
  const ap = window.Array.prototype.push;
  window.Array.prototype.push = function (...args) {
    const r = ap.apply(this, args);
    try {
      if (typeof args[0] === "number" && [15, 82, 29].includes(args[0])) {
        if (nLog.length < 15)
          nLog.push({
            t: hostNow() - t0,
            via: "push." + args[0],
            sample: this.slice(0, 8).map((x) =>
              typeof x === "number" ? Math.round(x) : typeof x
            ),
          });
      }
      if (!saw15 && args[0] === 15 && typeof bg.f === "function") {
        saw15 = true;
        Promise.resolve().then(() => {
          const callF = (why) => {
            if (fCalls >= 2) return;
            try {
              const of = bg.f.bind(bg);
              bg.f = function (...a) {
                fLog.push({ t: hostNow() - t0, why });
                if (typeof a[0] === "function") {
                  const W = a[0];
                  a[0] = function (q, n, ...rest) {
                    nLog.push({
                      t: hostNow() - t0,
                      via: "f.W",
                      sample: Array.isArray(n)
                        ? n.slice(0, 8).map((x) =>
                            typeof x === "number" ? Math.round(x) : typeof x
                          )
                        : null,
                    });
                    return W(q, n, ...rest);
                  };
                }
                return of(...a);
              };
              bg.f(() => {});
              fCalls++;
            } catch (e) {
              fLog.push({ why, err: String(e.message || e).slice(0, 80) });
            }
          };
          callF("15a");
          setTimeout(() => callF("15b"), 1);
        });
      }
    } catch {
      /* ignore */
    }
    return r;
  };

  let asyncSnap = null;
  const empty = [() => {}, () => {}, () => {}, () => {}];
  const ret = bg.a(
    sess.pack.program,
    (s) => {
      if (typeof s === "function") asyncSnap = s;
    },
    true,
    undefined,
    () => {},
    [[], []],
    "",
    false,
    empty
  );

  const snapMs = opts.snapMs ?? 3200;
  await new Promise((r) => setTimeout(r, snapMs));

  let tok = null;
  if (typeof asyncSnap === "function") {
    await new Promise((resolve) => {
      const to = setTimeout(resolve, 800);
      try {
        asyncSnap((s) => {
          if (typeof s === "string" && s.startsWith("!")) tok = s;
          clearTimeout(to);
          resolve();
        }, [null, null, null, null]);
      } catch {
        clearTimeout(to);
        resolve();
      }
    });
  }
  if (!tok && Array.isArray(ret) && typeof ret[0] === "function") {
    try {
      const s = ret[0](() => {});
      if (typeof s === "string" && s.startsWith("!")) tok = s;
    } catch {
      /* ignore */
    }
  }

  const r = r52(tok);
  let miRes = null;
  if (tok) miRes = await mi(sess.jar, tok, sess.wiz, sess.pageUrl);

  return {
    label,
    opts,
    saw15,
    fCalls,
    fLog,
    nLog,
    r52: r,
    mi: miRes,
    counts,
    glParams: glParams.slice(0, 20),
    creates: creates.slice(0, 30),
    jsonHits,
    iframeEnd: window.document.querySelectorAll("iframe").length,
  };
}

const variants = [
  {
    label: "late_layout_streamz_snap3200",
    opts: { layout: "late", streamz: true, reads: true, snapMs: 3200, midBlock: true },
  },
  {
    label: "late_layout_only_snap3200",
    opts: { layout: "late", streamz: false, reads: true, snapMs: 3200, midBlock: true },
  },
  {
    label: "reads_only_no_json_snap3200",
    opts: {
      layout: "late",
      streamz: false,
      reads: true,
      layoutN: 0,
      snapMs: 3200,
      midBlock: true,
      // custom: only reads via emit with n=0
    },
  },
  {
    label: "no_layout_snap3200",
    opts: { layout: "0", snapMs: 3200, midBlock: true },
  },
  {
    label: "late_layout_streamz_snap3600",
    opts: { layout: "late", streamz: true, reads: true, snapMs: 3600, midBlock: true },
  },
  {
    label: "late_layout_nomid_snap3200",
    opts: { layout: "late", streamz: true, reads: true, snapMs: 3200, midBlock: false },
  },
];

// fix reads_only: emitLayout with n=0 still needs reads
async function runReadsOnly(label) {
  return runVariant(label, {
    layout: "late",
    streamz: false,
    reads: true,
    layoutN: 0,
    snapMs: 3200,
    midBlock: true,
  });
}

const rows = [];
for (const v of variants) {
  try {
    let row;
    if (v.label === "reads_only_no_json_snap3200") {
      row = await runReadsOnly(v.label);
    } else {
      row = await runVariant(v.label, v.opts);
    }
    rows.push(row);
    console.log(
      JSON.stringify({
        label: row.label,
        bodyLen: row.r52?.bodyLen,
        next: row.r52?.next,
        prev: row.r52?.prev,
        AAAA: row.r52?.AAAA,
        marker: row.r52?.marker,
        TL: row.mi?.TL,
        uicd: row.mi?.uicd,
        fCalls: row.fCalls,
        fW: row.nLog.filter((x) => x.via === "f.W").length,
        canvas: row.counts["create.canvas"] || 0,
        webgl: row.counts["getContext.webgl"] || 0,
        iframeCreates: row.creates.filter((c) => c.tag === "iframe").length,
        jsonN: row.jsonHits.length,
      })
    );
  } catch (e) {
    rows.push({ label: v.label, err: String(e.message || e).slice(0, 160) });
    console.log(v.label, "ERR", e.message);
  }
}

writeFileSync(S + "/snap_collect_ab.json", JSON.stringify(rows, null, 2));
const band = rows.filter(
  (r) => r.r52 && r.r52.bodyLen >= 26 && r.r52.bodyLen <= 48
);
console.log(
  "band",
  band.map((b) => ({
    l: b.label,
    bl: b.r52.bodyLen,
    prev: b.r52.prev,
    TL: b.mi?.TL,
  }))
);
