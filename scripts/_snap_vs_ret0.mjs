/**
 * Compare asyncSnap vs ret0 tokens at same time, and whether host collect
 * (canvas/webgl/span) runs inside asyncSnap callback on shipped path.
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
process.env.OPENCODE_MINT_LAYOUT_EMIT = "0";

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
      body: p.subarray(6).toString("hex").slice(0, 64),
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
    OPENAUTH.authorizeBase + "sr" + Math.random().toString(36).slice(2);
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

// mid kill
const hostNow = Date.now.bind(Date);
const t0 = hostNow();
let iframeN = 0;
let bscSeen = false;
const creates = [];
const oce = window.document.createElement.bind(window.document);
window.document.createElement = function (tag, ...rest) {
  const el = oce(tag, ...rest);
  const tn = String(tag).toLowerCase();
  creates.push({ t: hostNow() - t0, tag: tn });
  if (tn === "iframe") {
    iframeN++;
    if (bscSeen && iframeN >= 2 && hostNow() - t0 < 800 && iframeN < 3) {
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
      setTimeout(() => {
        try {
          if (el.parentNode) el.parentNode.removeChild(el);
        } catch {
          /* ignore */
        }
      }, 0);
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
        if (this.__fpMidBlocked) return;
        return os.call(this, v);
      },
    });
  }
} catch {
  /* ignore */
}

try {
  window.setTimeout(() => {}, 16000);
  window.setTimeout(() => {}, 3000);
  window.setTimeout(() => {}, 5500);
  window.setTimeout(() => {}, 30000);
} catch {
  /* ignore */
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
                      ? n
                          .slice(0, 8)
                          .map((x) =>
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

// Sample at multiple times with both async and ret0
const samples = [];
for (const ms of [200, 500, 1000, 1500, 2000, 2500, 3000, 3200, 3600, 4000]) {
  await new Promise((r) => setTimeout(r, ms === 200 ? 200 : ms - (samples.length ? [200, 500, 1000, 1500, 2000, 2500, 3000, 3200, 3600, 4000][samples.length - 1] : 0)));
  const t = hostNow() - t0;
  const createsBefore = creates.length;
  let asyncTok = null;
  let retTok = null;
  if (typeof asyncSnap === "function") {
    await new Promise((resolve) => {
      const to = setTimeout(resolve, 80);
      try {
        asyncSnap((s) => {
          if (typeof s === "string" && s.startsWith("!")) asyncTok = s;
          clearTimeout(to);
          resolve();
        }, [null, null, null, null]);
      } catch {
        clearTimeout(to);
        resolve();
      }
    });
  }
  try {
    if (Array.isArray(ret) && typeof ret[0] === "function") {
      const s = ret[0](() => {});
      if (typeof s === "string" && s.startsWith("!")) retTok = s;
    }
  } catch {
    /* ignore */
  }
  const createsAfter = creates.slice(createsBefore);
  samples.push({
    t,
    async: r52(asyncTok),
    ret0: r52(retTok),
    createsDuringSnap: createsAfter.map((c) => c.tag),
    asyncBang: !!asyncTok,
    ret0Bang: !!retTok,
  });
  console.log(
    JSON.stringify({
      t,
      async: samples[samples.length - 1].async && {
        bodyLen: samples[samples.length - 1].async.bodyLen,
        prev: samples[samples.length - 1].async.prev,
        next: samples[samples.length - 1].async.next,
        AAAA: samples[samples.length - 1].async.AAAA,
      },
      ret0: samples[samples.length - 1].ret0 && {
        bodyLen: samples[samples.length - 1].ret0.bodyLen,
        prev: samples[samples.length - 1].ret0.prev,
        next: samples[samples.length - 1].ret0.next,
        AAAA: samples[samples.length - 1].ret0.AAAA,
      },
      creates: createsAfter.map((c) => c.tag),
    })
  );
}

// MI on best async with body closest to 30
let best = null;
for (const s of samples) {
  const r = s.async || s.ret0;
  if (!r) continue;
  const score =
    Math.abs((r.bodyLen || 0) - 32) +
    Math.abs((r.prev || 99) - 30) * 2 +
    (r.AAAA ? 0 : 50);
  if (!best || score < best._s) {
    best = {
      ...r,
      t: s.t,
      via: s.async ? "async" : "ret0",
      _s: score,
      tok: null,
    };
  }
}

// re-snap for MI with best timing
await new Promise((r) => setTimeout(r, 100));
let finalTok = null;
if (typeof asyncSnap === "function") {
  await new Promise((resolve) => {
    const to = setTimeout(resolve, 500);
    try {
      asyncSnap((s) => {
        if (typeof s === "string" && s.startsWith("!")) finalTok = s;
        clearTimeout(to);
        resolve();
      }, [null, null, null, null]);
    } catch {
      clearTimeout(to);
      resolve();
    }
  });
}
let miRes = null;
if (finalTok) {
  miRes = await mi(sess.jar, finalTok, sess.wiz, sess.pageUrl);
}

const out = {
  fCalls,
  saw15,
  nLog,
  samples,
  best,
  final: r52(finalTok),
  mi: miRes,
  createsAll: creates,
};
writeFileSync(S + "/snap_vs_ret0.json", JSON.stringify(out, null, 2));
console.log(
  JSON.stringify(
    {
      fCalls,
      nLog,
      best,
      final: out.final,
      mi: miRes,
      band: samples.filter(
        (s) =>
          (s.async && s.async.bodyLen >= 26 && s.async.bodyLen <= 48) ||
          (s.ret0 && s.ret0.bodyLen >= 26 && s.ret0.bodyLen <= 48)
      ),
    },
    null,
    2
  )
);
