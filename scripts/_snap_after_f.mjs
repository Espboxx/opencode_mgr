import { readFileSync, writeFileSync } from "node:fs";
import { CookieJar, resolveProxy, installProxy, jarFetch, absUrl, batchUrl, batchBody, googleBatch } from "../src/httpJar.js";
import { extractBotguardPack, extractWizContext } from "../src/botguardMint.js";
import { createFingerprintEnv, CHROME_UA, OPENAUTH, RPC } from "../src/env.js";
import { assertMiAcceptsToken, buildMi613eParams } from "../src/protocolLoginZero.js";
import { parseAccounts } from "../src/accountParser.js";

const S = process.env.OPENCODE_SCRATCH || "C:/Users/93715/AppData/Local/Temp/grok-goal-449fced5b757/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());
process.env.OPENCODE_BSC_BLANK_FAIL = "0";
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
    return { prev: buf.readUInt32BE(i - 4), next, AAAA: tok.includes("AAAA"), len: tok.length, bodyLen: Math.max(0, p.length - 6), body: p.subarray(6).toString("hex"), marker: p.subarray(0, 6).toString("hex") };
  }
  return null;
}

const rows = [];
for (let i = 0; i < 5; i++) {
  const jar = new CookieJar();
  const auth = OPENAUTH.authorizeBase + "sf" + Math.random().toString(36).slice(2);
  let r = await jarFetch(jar, auth);
  r = await jarFetch(jar, OPENAUTH.googleAuthorize, { referer: auth });
  let loc = absUrl(OPENAUTH.googleAuthorize, r.headers.get("location"));
  r = await jarFetch(jar, loc); loc = absUrl(loc, r.headers.get("location"));
  let pageUrl = loc;
  while (loc && r.status >= 300 && r.status < 400) {
    pageUrl = loc; r = await jarFetch(jar, loc);
    const n = absUrl(loc, r.headers.get("location")); if (!n) break; loc = n;
  }
  const html = await r.text(); pageUrl = loc || pageUrl;
  const pack = extractBotguardPack(html);
  const wiz = extractWizContext(html, pageUrl);
  const shell = html.replace(/<script\b([^>]*)\bsrc\s*=\s*(["'])([^"']*)\2([^>]*)>\s*<\/script>/gi, (full, pre, q, src, post) => {
    if (/\bid\s*=\s*["']base-js["']/i.test(String(pre) + String(post)))
      return "<script" + pre + ' id="base-js" data-src=' + q + src + q + post + "></script>";
    return "";
  });
  const { window: w } = await createFingerprintEnv({ url: pageUrl, html: shell, userAgent: CHROME_UA });
  for (const part of (jar.header(pageUrl) || "").split(";")) {
    const t = part.trim(); if (t) try { w.document.cookie = t + "; path=/"; } catch {}
  }
  // host pad
  try {
    for (let k = 0; k < 4; k++) void w.devicePixelRatio;
    for (let k = 0; k < 4; k++) void w.navigator.userAgent;
    for (let k = 0; k < 3; k++) void w.navigator.plugins;
    w.Date.now(); w.Date.now(); w.Date.now();
  } catch {}
  w.eval(pack.interpreter);
  const bg = w.botguard;
  const el = w.document.querySelector("#identifierId");
  if (el) { el.value = acc.email; el.setAttribute("data-initial-value", acc.email); }
  let fCalled = false;
  let nSample = null;
  let tok = null;
  let snapFn = null;
  const callF = () => {
    if (fCalled || typeof bg.f !== "function") return;
    try {
      if (!bg.f.__h) {
        const of = bg.f.bind(bg);
        bg.f = function (...a) {
          if (typeof a[0] === "function") {
            const W = a[0];
            a[0] = function (q, n, ...rest) {
              if (Array.isArray(n)) nSample = n.slice(0, 8);
              return W(q, n, ...rest);
            };
          }
          return of(...a);
        };
        bg.f.__h = true;
      }
      bg.f(() => {});
      fCalled = true;
      // snap ASAP after f.W
      setTimeout(() => {
        try {
          if (typeof snapFn === "function") {
            snapFn((t2) => { tok = String(t2); }, [null, null, null, null]);
          }
        } catch {}
      }, 20);
    } catch {}
  };
  const ap = w.Array.prototype.push;
  w.Array.prototype.push = function (...args) {
    const r = ap.apply(this, args);
    if (args[0] === 15) setTimeout(callF, 40);
    return r;
  };
  const empty = [() => {}, () => {}, () => {}, () => {}];
  await new Promise((resolve) => {
    const t = setTimeout(() => resolve(), 8000);
    bg.a(pack.program, (s) => { snapFn = s; }, true, undefined, () => {}, [[], []], "", false, empty);
    // fallback snap at 1.5s if f path didn't produce
    setTimeout(() => {
      if (!tok && typeof snapFn === "function") {
        try { snapFn((t2) => { tok = String(t2); }, [null, null, null, null]); } catch {}
      }
    }, 1500);
    setTimeout(() => { clearTimeout(t); resolve(); }, 2500);
  });
  let mi = null;
  if (tok?.startsWith("!")) {
    const p = buildMi613eParams({ email: acc.email, bgToken: tok, wiz });
    const url = batchUrl({ rpcids: RPC.email, sourcePath: RPC.sourceIdentifier, fSid: wiz.fSid, bl: wiz.bl, dsh: wiz.dsh, hl: "zh-CN" });
    const body = batchBody(RPC.email, p, wiz.at);
    const res = await googleBatch(jar, { url, dsh: wiz.dsh, body, referer: pageUrl });
    mi = assertMiAcceptsToken(await res.text());
  }
  const row = { i, fCalled, nSample, r52: r52(tok), TL: mi?.TL, uicd: mi?.uicd, prefix: pack.program.slice(0, 4) };
  rows.push(row);
  console.log(JSON.stringify(row));
  if (mi?.TL) {
    writeFileSync(S + "/mint-accept.json", JSON.stringify({ engine: "jsdom", TL: true, via: "snap_after_f", row, ts: Date.now() }, null, 2));
    break;
  }
}
writeFileSync(S + "/snap_after_f.json", JSON.stringify(rows, null, 2));
process.exit(rows.some((r) => r.TL) ? 0 : 3);
