/**
 * Prove f.W fires on jsdom after push.15-only f strategy.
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
      beforeR: buf.subarray(i - 16, i).toString("hex"),
      len: tok.length,
    };
  }
  return null;
}

async function open() {
  const jar = new CookieJar();
  const auth =
    OPENAUTH.authorizeBase + "fw" + Math.random().toString(36).slice(2);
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

// mid block
let iframeN = 0;
let bscSeen = false;
const oce = window.document.createElement.bind(window.document);
window.document.createElement = function (tag, ...rest) {
  const el = oce(tag, ...rest);
  if (String(tag).toLowerCase() === "iframe") {
    iframeN++;
    if (bscSeen && iframeN >= 2 && iframeN < 4) {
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

// timers + late layout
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
  } catch {
    /* ignore */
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

const hostNow = Date.now.bind(Date);
const t0 = hostNow();
const fLog = [];
const nLog = [];
let fCalls = 0;
let saw15 = false;

// wrap Array push for 15 + f
const ap = window.Array.prototype.push;
window.Array.prototype.push = function (...args) {
  const r = ap.apply(this, args);
  try {
    if (typeof args[0] === "number" && [15, 29, 82, 60].includes(args[0])) {
      if (nLog.length < 20)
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
            // wrap f.W if possible
            const of = bg.f.bind(bg);
            bg.f = function (...a) {
              fLog.push({ t: hostNow() - t0, why, n: a.length });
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
            fLog.push({ t: hostNow() - t0, why, err: String(e.message || e) });
          }
        };
        callF("push15");
        setTimeout(() => callF("push15b"), 1);
      });
    }
  } catch {
    /* ignore */
  }
  return r;
};

const empty = [() => {}, () => {}, () => {}, () => {}];
let asyncSnap = null;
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

// wait for layout + snap once
await new Promise((r) => setTimeout(r, 3000));
let tok = null;
if (typeof asyncSnap === "function") {
  await new Promise((resolve) => {
    const to = setTimeout(resolve, 500);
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

const out = {
  saw15,
  fCalls,
  fLog,
  nLog,
  r52: r,
  mi: miRes,
  iframe: window.document.querySelectorAll("iframe").length,
  keys: bg ? Object.keys(bg) : [],
  hasF: typeof bg?.f === "function",
};
writeFileSync(S + "/prove_fw.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
