/**
 * Manual mint with early-f + f.W instrumentation (mirrors botguardMint early-f).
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
process.env.OPENCODE_BSC_BLANK_FAIL = "0";

function r52full(tok) {
  if (!tok?.startsWith("!")) return null;
  let b = tok.slice(1).replace(/-/g, "+").replace(/_/g, "/");
  while (b.length % 4) b += "=";
  const buf = Buffer.from(b, "base64");
  for (let i = 85; i < 140 && i < buf.length - 8; i++) {
    if (buf[i] === 0x52) {
      const next = buf.readUInt32BE(i + 1);
      if (next <= 0 || next > 4000) continue;
      const payload = buf.subarray(i + 5, Math.min(i + 5 + next, buf.length));
      return {
        prev: buf.readUInt32BE(i - 4),
        next,
        hasAAAA: tok.includes("AAAA"),
        len: tok.length,
        marker: payload.subarray(0, 6).toString("hex"),
        bodyLen: Math.max(0, payload.length - 6),
        body: payload.subarray(6).toString("hex").slice(0, 96),
      };
    }
  }
  return null;
}

const jar = new CookieJar();
const auth =
  OPENAUTH.authorizeBase + "fn" + Math.random().toString(36).slice(2);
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
const wiz = extractWizContext(html, pageUrl);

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

const host = { nLog: [], fLog: [], fCalls: 0 };
const t0 = Date.now();
const codes = new Set([15, 29, 60, 64, 66, 82]);
const snapArr = (arr, via) => {
  if (!Array.isArray(arr) || arr.length < 2) return;
  if (!arr.some((x) => codes.has(x)) && arr.length < 4) return;
  if (host.nLog.length < 30) {
    host.nLog.push({
      t: Date.now() - t0,
      via,
      len: arr.length,
      sample: arr.slice(0, 12).map((x) =>
        typeof x === "number" ? Math.round(x * 1000) / 1000 : typeof x
      ),
    });
  }
};

const ap0 = w.Array.prototype.push;
w.Array.prototype.push = function (...args) {
  const r = ap0.apply(this, args);
  try {
    if (args.length >= 1 && typeof args[0] === "number" && codes.has(args[0])) {
      snapArr(this, "push." + args[0]);
    }
  } catch {
    /* ignore */
  }
  return r;
};

w.eval(pack.interpreter);
const bg = w.botguard;

let fCalled = false;
const callF = (why) => {
  if (fCalled || typeof bg.f !== "function") return false;
  try {
    if (!bg.f.__probe) {
      const of = bg.f.bind(bg);
      bg.f = function (...a) {
        host.fCalls++;
        host.fLog.push({
          t: Date.now() - t0,
          why,
          n: a.length,
          types: a.map((x) => typeof x),
        });
        if (typeof a[0] === "function") {
          const W = a[0];
          a[0] = function (q, n, ...rest) {
            snapArr(n, "f.W");
            host.fLog.push({
              t: Date.now() - t0,
              via: "W",
              nLen: Array.isArray(n) ? n.length : -1,
              sample: Array.isArray(n)
                ? n.slice(0, 10).map((x) =>
                    typeof x === "number"
                      ? Math.round(x * 1000) / 1000
                      : typeof x
                  )
                : null,
            });
            return W(q, n, ...rest);
          };
        }
        return of(...a);
      };
      bg.f.__probe = true;
    }
    bg.f(() => {});
    fCalled = true;
    return true;
  } catch {
    return false;
  }
};

// early-f: push.15 + timers
const ap1 = w.Array.prototype.push;
w.Array.prototype.push = function (...args) {
  const r = ap1.apply(this, args);
  try {
    if (args[0] === 15) {
      Promise.resolve().then(() => callF("push.15"));
      setTimeout(() => callF("push.15.t0"), 0);
    }
  } catch {
    /* ignore */
  }
  return r;
};
for (const ms of [40, 100, 200, 300]) {
  setTimeout(() => callF("timer." + ms), ms);
}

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

let mi = null;
if (tok?.startsWith("!")) {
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
  mi = assertMiAcceptsToken(await res.text());
}

const out = {
  prefix: pack.program.slice(0, 4),
  fCalls: host.fCalls,
  fLog: host.fLog,
  nLog: host.nLog,
  r52: r52full(tok),
  mi,
  AAAA: !!tok?.includes("AAAA"),
  len: tok?.length,
};
writeFileSync(S + "/shipped_f_n_probe.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
if (mi?.TL) {
  writeFileSync(
    S + "/mint-accept.json",
    JSON.stringify(
      {
        engine: "jsdom",
        TL: true,
        uicd: false,
        via: "shipped_f_n_probe",
        r52: out.r52,
        ts: Date.now(),
      },
      null,
      2
    )
  );
}
process.exit(mi?.TL ? 0 : 3);
