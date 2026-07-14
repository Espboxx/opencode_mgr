/**
 * Same program/jar: baseline mint vs layout-JSON inject during collect.
 * Proves whether chrome layout stringify is causal for body shrink / TL.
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
process.env.OPENCODE_BSC_BLANK_FAIL = "0";

const LAYOUT = [
  9,
  1,
  1.5,
  [null, 2160, 3840],
  [null, 904, 1525],
  [1, 1, null, 1],
  [0, 0, 0],
];

function r52full(tok) {
  if (!tok?.startsWith("!")) return null;
  let b = tok.slice(1).replace(/-/g, "+").replace(/_/g, "/");
  while (b.length % 4) b += "=";
  const buf = Buffer.from(b, "base64");
  for (let i = 85; i < 140 && i < buf.length - 8; i++) {
    if (buf[i] !== 0x52) continue;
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
      body: payload.subarray(6).toString("hex"),
      midHex: buf.subarray(5, 48).toString("hex"),
    };
  }
  return null;
}

const jar = new CookieJar();
const auth =
  OPENAUTH.authorizeBase + "sp" + Math.random().toString(36).slice(2);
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

async function mi(tok) {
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
  return assertMiAcceptsToken(await res.text());
}

async function mintOnce(inject) {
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

  let dateNow = 0;
  const odn = w.Date.now.bind(w.Date);
  w.Date.now = function now() {
    dateNow++;
    return odn();
  };
  let jsonN = 0;
  const ojs = w.JSON.stringify.bind(w.JSON);
  w.JSON.stringify = function (v, ...a) {
    jsonN++;
    return ojs(v, ...a);
  };

  w.eval(pack.interpreter);
  const bg = w.botguard;
  const el = w.document.querySelector("#identifierId");
  if (el) {
    el.value = acc.email;
    el.setAttribute("data-initial-value", acc.email);
  }

  if (inject) {
    try {
      w.JSON.stringify(LAYOUT);
      w.JSON.stringify(LAYOUT);
      w.JSON.stringify([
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
      w.JSON.stringify([0, "IE0Oi", 2, "4", 0, "cESSm", 2, "f.mt", 0, "OWXEXe"]);
    } catch {
      /* ignore */
    }
    // pad date/dpr/ua toward chrome counts
    for (let i = 0; i < 3; i++) w.Date.now();
    void w.devicePixelRatio;
    void w.devicePixelRatio;
    void w.innerWidth;
    void w.innerWidth;
    void w.innerHeight;
    void w.navigator.userAgent;
    void w.navigator.userAgent;
    void w.navigator.userAgent;
    void w.navigator.plugins;
    void w.navigator.plugins;
  }

  let fCalled = false;
  const callF = () => {
    if (fCalled || typeof bg.f !== "function") return;
    try {
      bg.f(() => {});
      fCalled = true;
    } catch {
      /* ignore */
    }
  };
  const ap = w.Array.prototype.push;
  w.Array.prototype.push = function (...args) {
    const r = ap.apply(this, args);
    if (args[0] === 15) {
      Promise.resolve().then(callF);
      setTimeout(callF, 0);
    }
    return r;
  };
  for (const ms of [40, 100, 200, 300]) setTimeout(callF, ms);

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

  return {
    inject,
    r52: r52full(tok),
    mi: await mi(tok),
    dateNow,
    jsonN,
  };
}

const base = await mintOnce(false);
const inj = await mintOnce(true);
const out = {
  prefix: pack.program.slice(0, 4),
  programLen: pack.program.length,
  sharedMid: base.r52?.midHex && base.r52.midHex === inj.r52?.midHex,
  baseline: base,
  inject: inj,
};
writeFileSync(S + "/same_prog_layout_inject.json", JSON.stringify(out, null, 2));
console.log(
  JSON.stringify(
    {
      prefix: out.prefix,
      sharedMid: out.sharedMid,
      baseline: {
        TL: base.mi?.TL,
        uicd: base.mi?.uicd,
        prev: base.r52?.prev,
        next: base.r52?.next,
        bodyLen: base.r52?.bodyLen,
        AAAA: base.r52?.hasAAAA,
        dateNow: base.dateNow,
        jsonN: base.jsonN,
      },
      inject: {
        TL: inj.mi?.TL,
        uicd: inj.mi?.uicd,
        prev: inj.r52?.prev,
        next: inj.r52?.next,
        bodyLen: inj.r52?.bodyLen,
        AAAA: inj.r52?.hasAAAA,
        dateNow: inj.dateNow,
        jsonN: inj.jsonN,
        bodyEq: base.r52?.body === inj.r52?.body,
      },
    },
    null,
    2
  )
);
if (base.mi?.TL || inj.mi?.TL) {
  writeFileSync(
    S + "/mint-accept.json",
    JSON.stringify(
      {
        engine: "jsdom",
        TL: true,
        uicd: false,
        via: "same_prog_layout_inject:" + (inj.mi?.TL ? "inject" : "base"),
        ts: Date.now(),
      },
      null,
      2
    )
  );
}
process.exit(base.mi?.TL || inj.mi?.TL ? 0 : 3);
