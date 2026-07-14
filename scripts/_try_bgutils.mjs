import { BG } from "bgutils-js";
import { readFileSync, writeFileSync } from "node:fs";
import { createFingerprintEnv, CHROME_UA } from "../src/env.js";
import { extractBotguardPack } from "../src/botguardMint.js";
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
import { buildMi613eParams, parseWrbFr, extractTL } from "../src/protocolLoginZero.js";
import { OPENAUTH, RPC } from "../src/env.js";
import { parseAccounts } from "../src/accountParser.js";

const SCRATCH = "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer";
const EMAIL = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0].email;

installProxy(resolveProxy());
const jar = new CookieJar();
const authUrl = OPENAUTH.authorizeBase + "bu" + Math.random().toString(36).slice(2);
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
const { extractWizContext } = await import("../src/botguardMint.js");
const wiz = extractWizContext(html, pageUrl);

const { window } = await createFingerprintEnv({ url: pageUrl, userAgent: CHROME_UA });
window.eval(pack.interpreter);

// wait a bit for signals
await new Promise((r) => setTimeout(r, 2000));

const client = await BG.BotGuardClient.create({
  globalName: pack.globalName || "botguard",
  globalObj: window,
  program: pack.program,
});

const confs = [
  {},
  { contentBinding: { c: "identity-signin-identifier" } },
  { contentBinding: { c: pack.view || "identity-signin-identifier" } },
  null,
];

for (const conf of confs) {
  try {
    const tok = await client.snapshot(conf || {}, 15000);
    console.log("snap", conf, typeof tok, String(tok).slice(0, 40), String(tok).length, String(tok).startsWith("!"));
    if (String(tok).startsWith("!")) {
      const miParams = buildMi613eParams({ email: EMAIL, bgToken: String(tok), wiz });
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
      const TL = extractTL(parseWrbFr(miText, RPC.email)?.data);
      console.log("MI", {
        TL: !!TL,
        uicd: miText.includes("gf.uicd"),
        pwd: miText.includes("challenge/pwd") || miText.includes("challenge\\/pwd"),
        head: miText.replace(/\n/g, "|").slice(0, 200),
      });
      if (TL) {
        writeFileSync(SCRATCH + "/BGUTILS_SUCCESS.txt", String(tok).slice(0, 100));
        process.exit(0);
      }
      break; // one MI attempt per run to avoid rate limit
    }
  } catch (e) {
    console.log("snap err", conf, e.message);
  }
}
process.exit(3);
