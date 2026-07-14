/**
 * Matrix: env toggles × MI TL for same session.
 * Modes: baseline, no-error-wrap, no-isTrusted, no-webgl, long-collect, full-html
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
  buildMi613eParams,
  parseWrbFr,
  extractTL,
  extractTLFromText,
} from "../src/protocolLoginZero.js";
import { OPENAUTH, RPC } from "../src/env.js";
import { parseAccounts } from "../src/accountParser.js";

const SCRATCH =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];

installProxy(resolveProxy());

async function openSession() {
  const jar = new CookieJar();
  const authUrl = OPENAUTH.authorizeBase + "mx" + Math.random().toString(36).slice(2);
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
    pack: extractBotguardPack(html),
    wiz: extractWizContext(html, pageUrl),
  };
}

async function mi(jar, wiz, email, token, pageUrl) {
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
  const miText = await miRes.text();
  const TL =
    extractTL(parseWrbFr(miText, RPC.email)?.data) || extractTLFromText(miText);
  return {
    TL: !!TL,
    uicd: miText.includes("gf.uicd"),
    firstAuth: miText.includes("firstAuth"),
    pwd: /challenge\/pwd/.test(miText),
  };
}

const modes = [
  { name: "baseline", env: {} },
  { name: "collect8s", env: { BOTGUARD_COLLECT_MS: "8000" } },
  { name: "no-gl", env: { OPENCODE_WEBGL_RENDERER: "" } },
];

const results = [];

for (const mode of modes) {
  // apply env
  for (const [k, v] of Object.entries(mode.env)) {
    if (v === "") delete process.env[k];
    else process.env[k] = v;
  }
  if (mode.name === "baseline") {
    process.env.BOTGUARD_COLLECT_MS = "3000";
  }

  const sess = await openSession();
  const pack = {
    ...sess.pack,
    pageUrl: sess.pageUrl,
    email: acc.email,
    html: sess.html,
    cookie: sess.jar.header(sess.pageUrl),
  };
  const mint = await mintBotguardToken(pack);
  let miRes = null;
  if (mint.bang) {
    miRes = await mi(sess.jar, sess.wiz, acc.email, mint.token, sess.pageUrl);
  }
  const row = {
    mode: mode.name,
    bang: mint.bang,
    len: mint.token?.length,
    head: mint.token?.slice(0, 36),
    ...miRes,
  };
  console.log(JSON.stringify(row));
  results.push(row);
}

// full html already in baseline pack.html
// Second session: mint without email
{
  const sess = await openSession();
  const pack = {
    ...sess.pack,
    pageUrl: sess.pageUrl,
    email: "",
    html: sess.html,
  };
  const mint = await mintBotguardToken(pack);
  let miRes = null;
  if (mint.bang) {
    miRes = await mi(sess.jar, sess.wiz, acc.email, mint.token, sess.pageUrl);
  }
  const row = {
    mode: "no-email",
    bang: mint.bang,
    len: mint.token?.length,
    ...miRes,
  };
  console.log(JSON.stringify(row));
  results.push(row);
}

writeFileSync(SCRATCH + "/mint_env_matrix.json", JSON.stringify(results, null, 2));
console.log("done", results.filter((r) => r.TL).length, "TL");
process.exit(results.some((r) => r.TL) ? 0 : 1);
