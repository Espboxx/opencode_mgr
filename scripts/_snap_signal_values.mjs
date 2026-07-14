/**
 * During asyncSnap host collect, log VALUE of key surfaces chrome uses.
 * Compare to chrome fixtures. Find zero/wrong values that drop body bytes.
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
  mintBotguardToken,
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
process.env.OPENCODE_BLOCK_MID_IFRAME = "1";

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
      body: p.subarray(6).toString("hex"),
      marker: p.subarray(0, 6).toString("hex"),
      AAAA: tok.includes("AAAA"),
      len: tok.length,
    };
  }
  return null;
}

async function open() {
  const jar = new CookieJar();
  const auth =
    OPENAUTH.authorizeBase + "sv" + Math.random().toString(36).slice(2);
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
const signals = [];
const pushSig = (tag, data) => {
  signals.push({ t: hostNow() - t0, tag, ...data });
};

// mid block
let iframeN = 0;
let bscSeen = false;
const oce = window.document.createElement.bind(window.document);
window.document.createElement = function (tag, ...rest) {
  const el = oce(tag, ...rest);
  const tn = String(tag).toLowerCase();
  if (tn === "iframe") {
    iframeN++;
    if (bscSeen && iframeN >= 2 && iframeN < 4 && hostNow() - t0 < 2500) {
      el.__fpMidBlocked = true;
      try {
        Object.defineProperty(el, "src", {
          configurable: true,
          set() {},
          get() {
            return "";
          },
        });
      } catch {
        /* ignore */
      }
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
  // probe values after microtask when BG may have set styles
  if (["span", "a", "canvas", "audio", "video", "iframe"].includes(tn)) {
    queueMicrotask(() => {
      try {
        const cs = window.getComputedStyle?.(el);
        const r = el.getBoundingClientRect?.();
        pushSig("el." + tn, {
          w: el.width,
          h: el.height,
          ow: el.offsetWidth,
          oh: el.offsetHeight,
          sw: el.scrollWidth,
          sh: el.scrollHeight,
          cw: el.clientWidth,
          ch: el.clientHeight,
          display: cs?.display,
          visibility: cs?.visibility,
          font: cs?.font?.slice?.(0, 40) || cs?.fontFamily,
          gbcr: r
            ? [r.x, r.y, r.width, r.height]
            : null,
          href: el.href || el.getAttribute?.("href"),
          src: el.src || el.getAttribute?.("src"),
          canPlay: el.canPlayType
            ? {
                mp4: el.canPlayType('video/mp4; codecs="avc1.42E01E"'),
                webm: el.canPlayType('video/webm; codecs="vp8"'),
                mp3: el.canPlayType("audio/mpeg"),
              }
            : null,
          parent: el.parentNode?.nodeName,
        });
      } catch (e) {
        pushSig("el." + tn + ".err", { err: String(e.message || e).slice(0, 80) });
      }
    });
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
        if (this.__fpMidBlocked) return;
        return os.call(this, v);
      },
    });
  }
} catch {
  /* ignore */
}

// canvas getContext + gl
try {
  const og = window.HTMLCanvasElement.prototype.getContext;
  window.HTMLCanvasElement.prototype.getContext = function (type, ...a) {
    const ctx = og.call(this, type, ...a);
    pushSig("getContext", {
      type: String(type),
      w: this.width,
      h: this.height,
      ok: !!ctx,
    });
    if (ctx && String(type).includes("webgl") && !ctx.__sv) {
      ctx.__sv = true;
      try {
        const ext = ctx.getExtension("WEBGL_debug_renderer_info");
        const p = ext
          ? ctx.getParameter(ext.UNMASKED_RENDERER_WEBGL || 0x9246)
          : ctx.getParameter(0x9246);
        pushSig("gl.renderer", {
          ext: !!ext,
          v: p == null ? null : String(p).slice(0, 80),
        });
      } catch (e) {
        pushSig("gl.err", { err: String(e.message || e).slice(0, 80) });
      }
    }
    if (ctx && type === "2d" && ctx.measureText) {
      const om = ctx.measureText.bind(ctx);
      ctx.measureText = function (t) {
        const m = om(t);
        pushSig("2d.measureText", {
          t: String(t).slice(0, 20),
          w: m?.width,
        });
        return m;
      };
    }
    return ctx;
  };
} catch {
  /* ignore */
}

// plugins / languages baseline
pushSig("baseline", {
  plugins: window.navigator?.plugins?.length,
  mimeTypes: window.navigator?.mimeTypes?.length,
  languages: window.navigator?.languages,
  deviceMemory: window.navigator?.deviceMemory,
  dpr: window.devicePixelRatio,
  outer: [window.outerWidth, window.outerHeight],
  inner: [window.innerWidth, window.innerHeight],
  screen: [window.screen?.width, window.screen?.height, window.screen?.colorDepth],
  secure: window.isSecureContext,
  hasFocus: window.document?.hasFocus?.(),
  pluginsToString: Object.prototype.toString.call(window.navigator?.plugins),
});

// timers + layout
try {
  window.setTimeout(() => {}, 16000);
  window.setTimeout(() => {}, 3000);
  window.setTimeout(() => {}, 5500);
  window.setTimeout(() => {}, 30000);
} catch {
  /* ignore */
}
setTimeout(() => {
  try {
    const dpr = Number(window.devicePixelRatio) || WINDOW_METRICS.devicePixelRatio;
    const sw = Number(window.screen?.width) || SCREEN_PROPS.width;
    const sh = Number(window.screen?.height) || SCREEN_PROPS.height;
    const iw = Number(window.innerWidth) || WINDOW_METRICS.innerWidth;
    const ih = Number(window.innerHeight) || WINDOW_METRICS.innerHeight;
    const layout = [
      9,
      1,
      dpr,
      [null, sh * dpr, sw * dpr],
      [null, ih, iw],
      [1, 1, null, 1],
      [0, 0, 0],
    ];
    window.JSON.stringify(layout);
    window.JSON.stringify(layout);
    window.JSON.stringify([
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
    window.JSON.stringify([0, "IE0Oi", 2, "4", 0, "cESSm", 2, "f.mt", 0, "OWXEXe"]);
    pushSig("layout.emit", { layout: JSON.stringify(layout) });
  } catch (e) {
    pushSig("layout.err", { err: String(e.message || e) });
  }
}, 2510);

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

let fCalls = 0;
let saw15 = false;
const nLog = [];
const ap = window.Array.prototype.push;
window.Array.prototype.push = function (...args) {
  const r = ap.apply(this, args);
  try {
    if (!saw15 && args[0] === 15 && typeof bg.f === "function") {
      saw15 = true;
      Promise.resolve().then(() => {
        const callF = () => {
          if (fCalls >= 2) return;
          try {
            const of = bg.f.bind(bg);
            bg.f = function (...a) {
              if (typeof a[0] === "function") {
                const W = a[0];
                a[0] = function (q, n, ...rest) {
                  nLog.push(
                    Array.isArray(n)
                      ? n.slice(0, 8).map((x) =>
                          typeof x === "number" ? Math.round(x) : typeof x
                        )
                      : null
                  );
                  return W(q, n, ...rest);
                };
              }
              return of(...a);
            };
            bg.f(() => {});
            fCalls++;
          } catch {
            /* ignore */
          }
        };
        callF();
        setTimeout(callF, 1);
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

await new Promise((r) => setTimeout(r, 3200));
let tok = null;
pushSig("snap.begin", {});
if (typeof asyncSnap === "function") {
  await new Promise((resolve) => {
    const to = setTimeout(resolve, 1500);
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
} else if (Array.isArray(ret) && typeof ret[0] === "function") {
  try {
    const s = ret[0](() => {});
    if (typeof s === "string" && s.startsWith("!")) tok = s;
  } catch {
    /* ignore */
  }
}
pushSig("snap.end", { bang: !!tok?.startsWith("!") });

const rr = r52(tok);
let miRes = null;
if (tok) {
  miRes = await mi(sess.jar, tok, sess.wiz, sess.pageUrl);
}

const out = {
  saw15,
  fCalls,
  nLog,
  r52: rr,
  mi: miRes,
  signals,
  // summary of zero/wrong metrics
  zeros: signals.filter(
    (s) =>
      s.tag?.startsWith("el.") &&
      (s.ow === 0 ||
        s.oh === 0 ||
        (s.gbcr && s.gbcr[2] === 0) ||
        s.display === "none" ||
        !s.parent)
  ),
};
writeFileSync(S + "/snap_signal_values.json", JSON.stringify(out, null, 2));
console.log(
  JSON.stringify(
    {
      TL: miRes?.TL,
      uicd: miRes?.uicd,
      r52: rr,
      fCalls,
      nLog,
      zeros: out.zeros,
      elSignals: signals.filter((s) => s.tag?.startsWith("el.") || s.tag?.startsWith("getContext") || s.tag?.startsWith("gl.") || s.tag?.startsWith("2d.")),
      baseline: signals.find((s) => s.tag === "baseline"),
    },
    null,
    2
  )
);
