import { readFileSync, writeFileSync } from "node:fs";
import {
  CookieJar, resolveProxy, installProxy, jarFetch, absUrl, batchUrl, batchBody, googleBatch,
} from "../src/httpJar.js";
import { extractBotguardPack, extractWizContext, mintBotguardToken } from "../src/botguardMint.js";
import { assertMiAcceptsToken, buildMi613eParams } from "../src/protocolLoginZero.js";
import { OPENAUTH, RPC } from "../src/env.js";
import { parseAccounts } from "../src/accountParser.js";

const SCRATCH =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());
const jar = new CookieJar();
const authUrl = OPENAUTH.authorizeBase + "ma" + Math.random().toString(36).slice(2);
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

// Only hide process (keep Buffer) during mint
const realProcess = process;
const procDesc = Object.getOwnPropertyDescriptor(globalThis, "process");
Object.defineProperty(globalThis, "process", {
  configurable: true,
  enumerable: false,
  get() {
    // Allow Node internals that check process.versions via stack? always undefined for BG.
    return undefined;
  },
  set() {},
});

let mint;
let mintErr;
try {
  mint = await mintBotguardToken({
    ...pack,
    email: acc.email,
    html,
    pageUrl,
    cookie: jar.header(pageUrl),
  });
} catch (e) {
  mintErr = e.message;
} finally {
  if (procDesc) Object.defineProperty(globalThis, "process", procDesc);
  else {
    Object.defineProperty(globalThis, "process", {
      configurable: true,
      enumerable: true,
      writable: true,
      value: realProcess,
    });
  }
}

console.log("mintErr", mintErr);
console.log("mint", mint?.bang, mint?.token?.length, mint?.token?.slice(0, 40));
console.log("process ok", !!process?.version);

if (mint?.bang) {
  const miParams = buildMi613eParams({ email: acc.email, bgToken: mint.token, wiz });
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
  const text = await miRes.text();
  const accept = assertMiAcceptsToken(text);
  const out = {
    engine: "jsdom",
    bang: true,
    tokenLen: mint.token.length,
    tokenHead: mint.token.slice(0, 48),
    mode: "hide-process-only",
    ...accept,
    miStatus: miRes.status,
    ts: Date.now(),
  };
  console.log(JSON.stringify(out, null, 2));
  writeFileSync(SCRATCH + "/mint-accept.json", JSON.stringify(out, null, 2));
  writeFileSync(SCRATCH + "/mint-hide-process.json", JSON.stringify(out, null, 2));
  process.exit(accept.TL ? 0 : 1);
}
process.exit(2);
