/**
 * Vary collect time and snap via (async vs ret0 vs both) — chase natural ~2400B tokens.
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
  mintAcceptedBgToken,
} from "../src/protocolLoginZero.js";
import { createFingerprintEnv, OPENAUTH, RPC, CHROME_UA } from "../src/env.js";
import { parseAccounts } from "../src/accountParser.js";

const SCRATCH =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());

async function session() {
  const jar = new CookieJar();
  const authUrl = OPENAUTH.authorizeBase + "lc" + Math.random().toString(36).slice(2);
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
  return {
    jar,
    html,
    pageUrl,
    wiz: extractWizContext(html, pageUrl),
    pack: extractBotguardPack(html),
  };
}

async function mi(jar, pageUrl, wiz, token) {
  const miParams = buildMi613eParams({
    email: acc.email,
    bgToken: token,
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
  const text = await miRes.text();
  return { ...assertMiAcceptsToken(text), status: miRes.status };
}

const results = [];
for (const collectMs of [2000, 4000, 8000, 12000]) {
  process.env.BOTGUARD_COLLECT_MS = String(collectMs);
  const s = await session();
  const mint = await mintAcceptedBgToken({
    email: acc.email,
    html: s.html,
    pageUrl: s.pageUrl,
    cookie: s.jar.header(s.pageUrl),
  });
  const accept = await mi(s.jar, s.pageUrl, s.wiz, mint.token);
  results.push({
    collectMs,
    len: mint.token.length,
    head: mint.token.slice(0, 32),
    bang: mint.bang,
    engine: mint.engine,
    ...accept,
  });
  console.log(
    "collect",
    collectMs,
    "len",
    mint.token.length,
    "TL",
    accept.TL,
    "uicd",
    accept.uicd
  );
  if (accept.TL) {
    writeFileSync(
      SCRATCH + "/mint-accept.json",
      JSON.stringify(
        {
          engine: "jsdom",
          bang: true,
          tokenLen: mint.token.length,
          tokenHead: mint.token.slice(0, 48),
          TL: true,
          uicd: false,
          firstAuth: accept.firstAuth,
          pwd: accept.pwd,
          tlValue: accept.tlValue,
          miStatus: accept.status,
          ts: Date.now(),
          collectMs,
        },
        null,
        2
      )
    );
    break;
  }
}
delete process.env.BOTGUARD_COLLECT_MS;
writeFileSync(SCRATCH + "/mint_long_collect.json", JSON.stringify(results, null, 2));
console.log(JSON.stringify(results, null, 2));
