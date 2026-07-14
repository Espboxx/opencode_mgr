/**
 * js-reverse validation: apply LIVE chrome-devtools headed metrics to jsdom mint.
 * Capture from chrome-devtools cold mint on accounts identifier:
 *   outer 1540x1054, screen 2560x1440 availH 1392, dpr 1.5
 *   createElement: iframe×3, canvas, span, a, audio, video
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
  "C:/Users/93715/AppData/Local/Temp/grok-goal-9fa9d0f211cd/implementer";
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
          .subarray(i + 5, Math.min(i + 45, buf.length))
          .toString("hex"),
        midHex: buf.subarray(5, 48).toString("hex"),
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

const jar = new CookieJar();
const authUrl =
  OPENAUTH.authorizeBase + "rv" + Math.random().toString(36).slice(2);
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
const pack = extractBotguardPack(html);
const wiz = extractWizContext(html, pageUrl);

async function mintJsdom(label, apply) {
  const shell = html.replace(
    /<script\b([^>]*)\bsrc\s*=\s*(["'])([^"']*)\2([^>]*)>\s*<\/script>/gi,
    (full, pre, q, src, post) => {
      const attrs = String(pre) + String(post);
      if (/\bid\s*=\s*["']base-js["']/i.test(attrs)) return full;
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
      } catch {}
  }
  if (apply) apply(w);
  w.eval(pack.interpreter);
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
    }, 5500);
  });
  const accept = await mi(jar, tok, wiz, pageUrl);
  return {
    label,
    bang: !!tok?.startsWith("!"),
    r52: r52(tok),
    mi: accept,
    outer: [w.outerWidth, w.outerHeight, w.innerWidth, w.innerHeight],
    screen: [
      w.screen.width,
      w.screen.height,
      w.screen.availWidth,
      w.screen.availHeight,
    ],
    keys: bg ? Object.keys(bg) : null,
  };
}

const setMetric = (w, k, v) => {
  try {
    Object.defineProperty(w, k, { configurable: true, get: () => v });
  } catch {
    w[k] = v;
  }
};
const setScreen = (w, k, v) => {
  try {
    Object.defineProperty(w.screen, k, { configurable: true, get: () => v });
  } catch {}
};

const rows = [];
rows.push(await mintJsdom("shipped_default", null));
rows.push(
  await mintJsdom("live_headed_1540", (w) => {
    setMetric(w, "outerWidth", 1540);
    setMetric(w, "outerHeight", 1054);
    setMetric(w, "innerWidth", 1525);
    setMetric(w, "innerHeight", 904);
    setScreen(w, "availHeight", 1392);
    setScreen(w, "availWidth", 2560);
  })
);
rows.push(
  await mintJsdom("live_1540_preseed_tags", (w) => {
    setMetric(w, "outerWidth", 1540);
    setMetric(w, "outerHeight", 1054);
    setScreen(w, "availHeight", 1392);
    for (const t of [
      "iframe",
      "iframe",
      "iframe",
      "canvas",
      "span",
      "a",
      "audio",
      "video",
    ]) {
      try {
        const el = w.document.createElement(t);
        if (t === "canvas") {
          el.width = 300;
          el.height = 150;
        }
        w.document.body.appendChild(el);
      } catch {}
    }
  })
);

const out = {
  programHead: pack.program.slice(0, 40),
  prefix: pack.program.slice(0, 4),
  programLen: pack.program.length,
  chromeDevtools: JSON.parse(
    readFileSync(S + "/chrome_devtools_cold_mint.json", "utf8")
  ),
  rows: rows.map((r) => ({
    label: r.label,
    TL: r.mi?.TL,
    uicd: r.mi?.uicd,
    AAAA: r.r52?.hasAAAA,
    next: r.r52?.next,
    bang: r.bang,
    outer: r.outer,
    screen: r.screen,
    keys: r.keys,
    bodyHex: r.r52?.bodyHex,
    midHex: r.r52?.midHex,
  })),
};
writeFileSync(S + "/jsdom_live_metrics_ab.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify(out.rows, null, 2));
const tl = rows.find((r) => r.mi?.TL);
if (tl) {
  writeFileSync(
    S + "/mint-accept.json",
    JSON.stringify(
      {
        engine: "jsdom",
        bang: true,
        ...tl.mi,
        r52: tl.r52,
        via: "jsdom_live_metrics:" + tl.label,
        ts: Date.now(),
      },
      null,
      2
    )
  );
}
process.exit(tl ? 0 : 3);
