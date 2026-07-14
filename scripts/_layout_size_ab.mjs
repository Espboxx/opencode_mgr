import { readFileSync, writeFileSync } from "node:fs";
import { CookieJar, resolveProxy, installProxy, jarFetch, absUrl, batchUrl, batchBody, googleBatch } from "../src/httpJar.js";
import { extractBotguardPack, extractWizContext } from "../src/botguardMint.js";
import { createFingerprintEnv, CHROME_UA, OPENAUTH, RPC } from "../src/env.js";
import { assertMiAcceptsToken, buildMi613eParams } from "../src/protocolLoginZero.js";
import { parseAccounts } from "../src/accountParser.js";

const S = process.env.OPENCODE_SCRATCH;
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());
process.env.OPENCODE_BSC_BLANK_FAIL = "0";
const LAYOUT = [9,1,1.5,[null,2160,3840],[null,904,1525],[1,1,null,1],[0,0,0]];
const STREAMZ1 = [0,"xK4gQc",2,"POST",0,"V1GM4b",2,"/v3/signin/_/AccountsSignInUi/browserinfo",0,"OWXEXe"];
const STREAMZ2 = [0,"IE0Oi",2,"4",0,"cESSm",2,"f.mt",0,"OWXEXe"];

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
    return { prev: buf.readUInt32BE(i - 4), next, AAAA: tok.includes("AAAA"), len: tok.length, bodyLen: Math.max(0, p.length - 6), marker: p.subarray(0, 6).toString("hex"), body: p.subarray(6).toString("hex").slice(0, 64) };
  }
  return null;
}

const jar = new CookieJar();
const auth = OPENAUTH.authorizeBase + "ab" + Math.random().toString(36).slice(2);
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

async function mi(tok) {
  if (!tok?.startsWith("!")) return { err: "no" };
  const p = buildMi613eParams({ email: acc.email, bgToken: tok, wiz });
  const url = batchUrl({ rpcids: RPC.email, sourcePath: RPC.sourceIdentifier, fSid: wiz.fSid, bl: wiz.bl, dsh: wiz.dsh, hl: "zh-CN" });
  const body = batchBody(RPC.email, p, wiz.at);
  const res = await googleBatch(jar, { url, dsh: wiz.dsh, body, referer: pageUrl });
  return assertMiAcceptsToken(await res.text());
}

async function run(label, injectFn) {
  const shell = html.replace(/<script\b([^>]*)\bsrc\s*=\s*(["'])([^"']*)\2([^>]*)>\s*<\/script>/gi, (full, pre, q, src, post) => {
    if (/\bid\s*=\s*["']base-js["']/i.test(String(pre) + String(post)))
      return "<script" + pre + ' id="base-js" data-src=' + q + src + q + post + "></script>";
    return "";
  });
  const { window: w } = await createFingerprintEnv({ url: pageUrl, html: shell, userAgent: CHROME_UA });
  for (const part of (jar.header(pageUrl) || "").split(";")) {
    const t = part.trim(); if (t) try { w.document.cookie = t + "; path=/"; } catch {}
  }
  w.eval(pack.interpreter);
  const bg = w.botguard;
  const el = w.document.querySelector("#identifierId");
  if (el) { el.value = acc.email; el.setAttribute("data-initial-value", acc.email); }
  injectFn?.(w);
  let fCalled = false;
  const callF = () => { if (fCalled || typeof bg.f !== "function") return; try { bg.f(() => {}); fCalled = true; } catch {} };
  const ap = w.Array.prototype.push;
  w.Array.prototype.push = function (...args) {
    const r = ap.apply(this, args);
    if (args[0] === 15) { Promise.resolve().then(callF); setTimeout(callF, 0); }
    return r;
  };
  for (const ms of [40, 100, 200, 300]) setTimeout(callF, ms);
  const empty = [() => {}, () => {}, () => {}, () => {}];
  const tok = await new Promise((resolve) => {
    const t = setTimeout(() => resolve(null), 14000);
    let snap = null;
    bg.a(pack.program, (s) => { snap = s; }, true, undefined, () => {}, [[], []], "", false, empty);
    setTimeout(() => {
      if (typeof snap === "function") snap((t2) => { clearTimeout(t); resolve(String(t2)); }, [null, null, null, null]);
      else { clearTimeout(t); resolve(null); }
    }, 5500);
  });
  const accept = await mi(tok);
  return { label, r52: r52(tok), TL: accept.TL, uicd: accept.uicd };
}

const variants = [
  ["none", null],
  ["L1", (w) => { w.JSON.stringify(LAYOUT); }],
  ["L2", (w) => { w.JSON.stringify(LAYOUT); w.JSON.stringify(LAYOUT); }],
  ["S2", (w) => { w.JSON.stringify(STREAMZ1); w.JSON.stringify(STREAMZ2); }],
  ["L1S2", (w) => { w.JSON.stringify(LAYOUT); w.JSON.stringify(STREAMZ1); w.JSON.stringify(STREAMZ2); }],
  ["L2S2", (w) => { w.JSON.stringify(LAYOUT); w.JSON.stringify(LAYOUT); w.JSON.stringify(STREAMZ1); w.JSON.stringify(STREAMZ2); }],
  ["L1mid", (w) => { setTimeout(() => w.JSON.stringify(LAYOUT), 500); setTimeout(() => w.JSON.stringify(LAYOUT), 2000); }],
  ["L1afterA", null], // special
];

const rows = [];
for (const [label, fn] of variants) {
  if (label === "L1afterA") {
    // inject during collect after a()
    const shell = html.replace(/<script\b([^>]*)\bsrc\s*=\s*(["'])([^"']*)\2([^>]*)>\s*<\/script>/gi, (full, pre, q, src, post) => {
      if (/\bid\s*=\s*["']base-js["']/i.test(String(pre) + String(post)))
        return "<script" + pre + ' id="base-js" data-src=' + q + src + q + post + "></script>";
      return "";
    });
    const { window: w } = await createFingerprintEnv({ url: pageUrl, html: shell, userAgent: CHROME_UA });
    for (const part of (jar.header(pageUrl) || "").split(";")) {
      const t = part.trim(); if (t) try { w.document.cookie = t + "; path=/"; } catch {}
    }
    w.eval(pack.interpreter);
    const bg = w.botguard;
    const el = w.document.querySelector("#identifierId");
    if (el) { el.value = acc.email; el.setAttribute("data-initial-value", acc.email); }
    let fCalled = false;
    const callF = () => { if (fCalled || typeof bg.f !== "function") return; try { bg.f(() => {}); fCalled = true; } catch {} };
    const ap = w.Array.prototype.push;
    w.Array.prototype.push = function (...args) {
      const r = ap.apply(this, args);
      if (args[0] === 15) { Promise.resolve().then(callF); setTimeout(callF, 0); }
      return r;
    };
    for (const ms of [40, 100, 200, 300]) setTimeout(callF, ms);
    const empty = [() => {}, () => {}, () => {}, () => {}];
    const tok = await new Promise((resolve) => {
      const t = setTimeout(() => resolve(null), 14000);
      let snap = null;
      bg.a(pack.program, (s) => { snap = s; }, true, undefined, () => {}, [[], []], "", false, empty);
      setTimeout(() => { try { w.JSON.stringify(LAYOUT); w.JSON.stringify(LAYOUT); } catch {} }, 200);
      setTimeout(() => {
        if (typeof snap === "function") snap((t2) => { clearTimeout(t); resolve(String(t2)); }, [null, null, null, null]);
        else { clearTimeout(t); resolve(null); }
      }, 5500);
    });
    const accept = await mi(tok);
    rows.push({ label, r52: r52(tok), TL: accept.TL, uicd: accept.uicd });
  } else {
    rows.push(await run(label, fn));
  }
  console.log(JSON.stringify(rows[rows.length - 1]));
}
writeFileSync(S + "/layout_size_ab.json", JSON.stringify(rows, null, 2));
console.log("BEST", JSON.stringify(rows.filter((x) => x.r52?.AAAA).sort((a, b) => Math.abs(a.r52.bodyLen - 30) - Math.abs(b.r52.bodyLen - 30))[0]));
process.exit(rows.some((x) => x.TL) ? 0 : 3);
