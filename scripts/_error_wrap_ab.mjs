/**
 * A/B: mint with Error sanitize OFF vs ON vs soft (no wrap ctor).
 * Also try OPENCODE_NO_ERROR_WRAP=1 path we'll add if needed.
 */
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

async function session() {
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
  return { jar, html, pageUrl, wiz: extractWizContext(html, pageUrl) };
}

async function mi(jar, pageUrl, wiz, email, token) {
  const miParams = buildMi613eParams({ email, bgToken: token, wiz });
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
  return { ...assertMiAcceptsToken(text), status: miRes.status, len: text.length };
}

const results = [];
for (const mode of ["baseline", "no_error_wrap"]) {
  if (mode === "no_error_wrap") process.env.OPENCODE_NO_ERROR_WRAP = "1";
  else delete process.env.OPENCODE_NO_ERROR_WRAP;
  const { jar, html, pageUrl, wiz } = await session();
  const pack = extractBotguardPack(html);
  const mint = await mintBotguardToken({
    ...pack,
    email: acc.email,
    html,
    pageUrl,
    cookie: jar.header(pageUrl),
  });
  let accept = { TL: false, uicd: null };
  if (mint.bang) {
    accept = await mi(jar, pageUrl, wiz, acc.email, mint.token);
  }
  results.push({
    mode,
    bang: mint.bang,
    tokenLen: mint.token?.length,
    head: mint.token?.slice(0, 40),
    ...accept,
  });
  console.log(JSON.stringify(results[results.length - 1]));
}
writeFileSync(SCRATCH + "/error_wrap_ab.json", JSON.stringify(results, null, 2));
