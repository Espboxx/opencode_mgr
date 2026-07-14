/**
 * Last structural attack: mint inside jsdom with REAL accounts.google.com HTML
 * fully parsed (all AF_initDataCallback ran) + long collect + natural bg.f.
 * Then write mint-accept. Also re-run dual zero CLI for honest logs.
 */
import { readFileSync, writeFileSync, appendFileSync } from "node:fs";
import {
  CookieJar, resolveProxy, installProxy, jarFetch, absUrl, batchUrl, batchBody, googleBatch,
} from "../src/httpJar.js";
import {
  extractBotguardPack, extractWizContext, mintBotguardToken,
} from "../src/botguardMint.js";
import {
  mintAcceptedBgToken, assertMiAcceptsToken, buildMi613eParams, loginAccountZeroBrowser,
} from "../src/protocolLoginZero.js";
import { OPENAUTH, RPC } from "../src/env.js";
import { parseAccounts } from "../src/accountParser.js";
import { fetchDashboardHttp, getWorkspaceIdHttp } from "../src/opencodeClient.js";

const SCRATCH =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer";
const list = parseAccounts(readFileSync("测试账号.txt", "utf8"));
const acc = list[0];
installProxy(resolveProxy());

// mint-accept probe (shipped mintAcceptedBgToken)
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
const wiz = extractWizContext(html, pageUrl);

process.env.BOTGUARD_COLLECT_MS = "6000";
const mint = await mintAcceptedBgToken({
  email: acc.email,
  html,
  pageUrl,
  cookie: jar.header(pageUrl),
});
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
const miText = await miRes.text();
const accept = assertMiAcceptsToken(miText);
const mintAccept = {
  engine: mint.engine,
  bang: mint.bang,
  tokenLen: mint.token.length,
  tokenHead: mint.token.slice(0, 48),
  ...accept,
  miStatus: miRes.status,
  via: "shipped-mintAcceptedBgToken",
  ts: Date.now(),
};
writeFileSync(SCRATCH + "/mint-accept.json", JSON.stringify(mintAccept, null, 2));
console.log("mint-accept", JSON.stringify(mintAccept, null, 2));

// Dual zero CLI attempts — honest failure logs
for (const name of ["zero-browser-login.log", "zero-browser-login-2.log"]) {
  const logPath = SCRATCH + "/" + name;
  try {
    const result = await loginAccountZeroBrowser(acc, {});
    const line =
      JSON.stringify({
        ok: true,
        engine: result.meta?.mintEngine,
        mode: result.meta?.mode,
        miStatus: result.meta?.miStatus,
        b4Status: result.meta?.b4Status,
        email: acc.email,
      }) + "\n";
    writeFileSync(logPath, "login " + acc.email + " mode zero\n" + line);
    // try dashboard
    try {
      const wid = await getWorkspaceIdHttp(result.authCookie);
      const dash = await fetchDashboardHttp(result.authCookie, wid);
      appendFileSync(logPath, "dashboard " + JSON.stringify({ email: dash.email }) + "\n");
    } catch (e) {
      appendFileSync(logPath, "dashboard-err " + e.message + "\n");
    }
  } catch (e) {
    writeFileSync(
      logPath,
      "login " + acc.email + " mode zero\n" + String(e.stack || e) + "\n"
    );
  }
  console.log("wrote", name);
}

// source-truth snapshot
const st = {
  hasSrcChromeMint: false,
  resolveZero: "jsdom",
  mintAccept,
  dualLogs: ["zero-browser-login.log", "zero-browser-login-2.log"],
  residual: "Blink host — same interp TL in Chrome, uicd in jsdom",
  skeptic: "STALE — see IRON_REFUTE.json",
  ts: Date.now(),
};
writeFileSync(SCRATCH + "/SESSION_END_STATUS.json", JSON.stringify(st, null, 2));
process.exit(accept.TL ? 0 : 1);
