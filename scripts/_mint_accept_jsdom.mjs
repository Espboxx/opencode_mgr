/**
 * Mint-accept probe: pure jsdom zero path → MI613e.
 * Writes {SCRATCH}/mint-accept.json (acceptance criterion 3 gate).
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
import { OPENAUTH, RPC } from "../src/env.js";
import {
  assertMiAcceptsToken,
  buildMi613eParams,
} from "../src/protocolLoginZero.js";
import { parseAccounts } from "../src/accountParser.js";

const S =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-9fa9d0f211cd/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());

function analyze(tok) {
  if (!tok?.startsWith("!")) return { err: "no bang" };
  let b = tok.slice(1).replace(/-/g, "+").replace(/_/g, "/");
  while (b.length % 4) b += "=";
  const buf = Buffer.from(b, "base64");
  let r52 = null;
  for (let i = 85; i < 130 && i < buf.length - 8; i++) {
    if (buf[i] === 0x52) {
      r52 = {
        at: i,
        prev: buf.readUInt32BE(i - 4),
        next: buf[i + 1],
        bodyHex: buf
          .subarray(i + 5, Math.min(i + 40, buf.length))
          .toString("hex"),
        midHex: buf.subarray(5, 48).toString("hex"),
      };
      break;
    }
  }
  return {
    len: tok.length,
    bytes: buf.length,
    hasAAAA: tok.includes("AAAA"),
    r52,
  };
}

const jar = new CookieJar();
const authUrl =
  OPENAUTH.authorizeBase + "tma" + Math.random().toString(36).slice(2);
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

// Shipped zero-path mint (createFingerprintEnv + base-js no-load markers)
const jMint = await mintBotguardToken({
  interpreter: pack.interpreter,
  program: pack.program,
  globalName: pack.globalName,
  pageUrl,
  email: acc.email,
  html,
  cookie: jar.header(pageUrl) || "",
});
const jTok = jMint?.token || null;

const a = analyze(jTok);
const p = buildMi613eParams({ email: acc.email, bgToken: jTok, wiz });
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
const mi = { status: res.status, ...assertMiAcceptsToken(await res.text()) };

const out = {
  engine: "jsdom",
  TL: !!mi.TL,
  uicd: !!mi.uicd,
  firstAuth: !!mi.firstAuth,
  pwd: !!mi.pwd,
  bang: !!jTok?.startsWith?.("!"),
  tok: a,
  programHead: pack.program.slice(0, 48),
  programLen: pack.program.length,
  prefix: pack.program.slice(0, 4),
  via: "mintBotguardToken shipped path (base-js no-load + reverse env patches)",
  mintMeta: {
    bang: jMint?.bang,
    loadVia: jMint?.loadVia,
    attemptsN: jMint?.attempts?.length,
  },
  residual: mi.TL
    ? null
    : "still gf.uicd after reverse env patches; body host digest open",
  ts: Date.now(),
};

writeFileSync(S + "/mint-accept.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
process.exitCode = mi.TL ? 0 : 3;
