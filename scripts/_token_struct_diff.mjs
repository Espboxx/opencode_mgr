/**
 * Decode bang tokens: chrome live mint vs jsdom mint, compare structure.
 * Also mint jsdom with forced long warm before a().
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
  assertMiAcceptsToken,
  buildMi613eParams,
} from "../src/protocolLoginZero.js";
import {
  createFingerprintEnv,
  OPENAUTH,
  RPC,
  CHROME_UA,
} from "../src/env.js";
import { parseAccounts } from "../src/accountParser.js";

const S =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-01f64fa3363a/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());

function decodeBang(tok) {
  if (!tok || tok[0] !== "!") return null;
  let b = tok.slice(1).replace(/-/g, "+").replace(/_/g, "/");
  while (b.length % 4) b += "=";
  try {
    return Buffer.from(b, "base64");
  } catch {
    return null;
  }
}

function analyze(tok, label) {
  const buf = decodeBang(tok);
  if (!buf) return { label, err: "decode" };
  // look for printable markers
  const ascii = buf.toString("latin1");
  const markers = [];
  for (const m of [
    "AAAA",
    "gBB34",
    "AEABEAr",
    "NAAZw",
    "PAAQe",
    "identity",
  ]) {
    if (tok.includes(m) || ascii.includes(m)) markers.push(m);
  }
  // byte histogram entropy
  const hist = new Array(256).fill(0);
  for (const x of buf) hist[x]++;
  let ent = 0;
  for (const c of hist) {
    if (!c) continue;
    const p = c / buf.length;
    ent -= p * Math.log2(p);
  }
  return {
    label,
    len: tok.length,
    bytes: buf.length,
    head: tok.slice(0, 48),
    headHex: buf.subarray(0, 24).toString("hex"),
    midHex: buf.subarray(Math.floor(buf.length / 2), Math.floor(buf.length / 2) + 16).toString("hex"),
    tailHex: buf.subarray(buf.length - 16).toString("hex"),
    entropy: Math.round(ent * 1000) / 1000,
    markers,
    zeroRuns: (ascii.match(/\0{4,}/g) || []).length,
  };
}

// Chrome token from live page file if present
let chromeTok = null;
try {
  const live = JSON.parse(readFileSync(S + "/chrome_live_mint.json", "utf8"));
  chromeTok = live.token || live.head;
  if (live.token) chromeTok = live.token;
} catch {}
try {
  const live2 = JSON.parse(readFileSync(S + "/chrome_inpage_mint2.json", "utf8"));
  if (live2.token) chromeTok = live2.token;
} catch {}

// Fresh session + jsdom mint
const jar = new CookieJar();
const authUrl = OPENAUTH.authorizeBase + "td" + Math.random().toString(36).slice(2);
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
pack.pageUrl = pageUrl;
pack.email = acc.email;
pack.html = html;
pack.cookie = jar.header(pageUrl);

process.env.BOTGUARD_COLLECT_MS = "8000";
const mint = await mintBotguardToken(pack);

const out = {
  chrome: chromeTok ? analyze(chromeTok, "chrome_saved") : null,
  jsdom: mint.token ? analyze(mint.token, "jsdom") : { err: "no mint", attempts: mint.attempts },
  programLen: pack.program.length,
  programHead: pack.program.slice(0, 40),
};

if (mint.token?.startsWith("!")) {
  const miParams = buildMi613eParams({
    email: acc.email,
    bgToken: mint.token,
    wiz,
  });
  const miUrl = batchUrl({
    rpcids: RPC.email,
    sourcePath: RPC.sourceIdentifier,
    fSid: wiz.fSid,
    bl: wiz.bl,
    dsh: wiz.dsh,
    hl: "zh-CN",
  });
  const miBody = batchBody(RPC.email, miParams, wiz.at);
  const miRes = await googleBatch(jar, {
    url: miUrl,
    dsh: wiz.dsh,
    body: miBody,
    referer: pageUrl,
  });
  out.mi = { ...assertMiAcceptsToken(await miRes.text()), status: miRes.status };
}

// binary prefix compare if both
if (chromeTok && mint.token) {
  const a = decodeBang(chromeTok);
  const b = decodeBang(mint.token);
  if (a && b) {
    let i = 0;
    const n = Math.min(a.length, b.length);
    while (i < n && a[i] === b[i]) i++;
    out.binary = {
      divergeAt: i,
      sharedPrefixBytes: i,
      chromeBytes: a.length,
      jsdomBytes: b.length,
      chromePrefix: a.subarray(0, 32).toString("hex"),
      jsdomPrefix: b.subarray(0, 32).toString("hex"),
    };
  }
}

writeFileSync(S + "/token_struct_diff.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
process.exit(out.mi?.TL ? 0 : 1);
