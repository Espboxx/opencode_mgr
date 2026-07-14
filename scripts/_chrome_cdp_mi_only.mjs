/**
 * Chrome CDP mint → undici MI only (no full login).
 */
import { writeFileSync } from "node:fs";
import { mintBotguardViaChrome } from '../research/chromeMint.js';
import {
  CookieJar,
  resolveProxy,
  installProxy,
  batchUrl,
  batchBody,
  googleBatch,
} from "../src/httpJar.js";
import {
  buildMi613eParams,
  parseWrbFr,
  extractTL,
  extractTLFromText,
} from "../src/protocolLoginZero.js";
import { RPC } from "../src/env.js";
import { parseAccounts } from "../src/accountParser.js";
import { readFileSync } from "node:fs";

const SCRATCH =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];

installProxy(resolveProxy());
const m = await mintBotguardViaChrome({ email: acc.email });
console.log("minted", m.token.length, m.meta?.value, m.meta?.progLen);
await new Promise((r) => setTimeout(r, 1500));

const jar = new CookieJar();
for (const c of m.cookies) {
  jar.setRaw(
    c.name +
      "=" +
      c.value +
      "; Domain=" +
      c.domain +
      "; Path=" +
      (c.path || "/"),
    (c.domain || "").replace(/^\./, "")
  );
}
const miParams = buildMi613eParams({
  email: acc.email,
  bgToken: m.token,
  wiz: m.wiz,
});
const miUrl = batchUrl({
  rpcids: RPC.email,
  sourcePath: RPC.sourceIdentifier,
  fSid: m.wiz.fSid,
  bl: m.wiz.bl,
  dsh: m.wiz.dsh,
  hl: "zh-CN",
});
const miBody = batchBody(RPC.email, miParams, m.wiz.at);
const miRes = await googleBatch(jar, {
  url: miUrl,
  dsh: m.wiz.dsh,
  body: miBody,
  referer: m.pageUrl,
});
const miText = await miRes.text();
const TL =
  extractTL(parseWrbFr(miText, RPC.email)?.data) || extractTLFromText(miText);
const out = {
  TL: !!TL,
  uicd: miText.includes("gf.uicd"),
  firstAuth: miText.includes("firstAuth"),
  pwd: miText.includes("challenge/pwd"),
  len: m.token.length,
  head: miText.slice(0, 200).replace(/\n/g, "|"),
};
console.log(JSON.stringify(out, null, 2));
writeFileSync(SCRATCH + "/chrome_cdp_mi.json", JSON.stringify(out, null, 2));
process.exit(TL ? 0 : 1);
