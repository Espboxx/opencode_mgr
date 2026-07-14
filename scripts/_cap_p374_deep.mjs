/**
 * Deeper probe: intercept _.Cd / hook Uint8Array and capture args for p37[4].
 * Also try replaying MI with live-captured p37[4] from same session vs stale.
 */
import puppeteer from "puppeteer";
import { writeFileSync } from "node:fs";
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
import { buildMi613eParams, parseWrbFr, extractTL } from "../src/protocolLoginZero.js";
import { OPENAUTH, RPC } from "../src/env.js";
import { parseAccounts } from "../src/accountParser.js";
import { readFileSync } from "node:fs";

const SCRATCH = "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer";
const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

// First: understand byte structure of p37[4]
function decodeP374(b64) {
  const buf = Buffer.from(b64, "base64");
  return {
    len: buf.length,
    hex: buf.toString("hex"),
    b0: buf[0],
    // try parse as protobuf-ish: tag=field<<3|wire
    fields: (() => {
      const out = [];
      let i = 0;
      while (i < buf.length) {
        const tag = buf[i++];
        const field = tag >> 3;
        const wire = tag & 7;
        if (wire === 0) {
          // varint
          let v = 0,
            s = 0;
          while (i < buf.length) {
            const b = buf[i++];
            v |= (b & 0x7f) << s;
            if (!(b & 0x80)) break;
            s += 7;
          }
          out.push({ field, wire, v });
        } else if (wire === 2) {
          let len = 0,
            s = 0;
          while (i < buf.length) {
            const b = buf[i++];
            len |= (b & 0x7f) << s;
            if (!(b & 0x80)) break;
            s += 7;
          }
          const data = buf.subarray(i, i + len);
          i += len;
          out.push({ field, wire, len, hex: data.toString("hex").slice(0, 40), dataLen: data.length });
        } else if (wire === 1) {
          const data = buf.subarray(i, i + 8);
          i += 8;
          out.push({ field, wire, hex: data.toString("hex") });
        } else if (wire === 5) {
          const data = buf.subarray(i, i + 4);
          i += 4;
          out.push({ field, wire, hex: data.toString("hex") });
        } else {
          out.push({ field, wire, rest: buf.length - i + 1 });
          break;
        }
      }
      return out;
    })(),
  };
}

const samples = [
  "BCw2Oct3ufyKY5CozJnMuZeEUA1ATRsmjCjkIs13vej59Hrco09bt6gzaSXDW/n9pv82PVzLfHaj3mKNBPoJNfM=",
  "BLyRG76XP3bZiWbXoRf55M/gE2S4nfGyU6H4rWFiMQpXfwTL1uZE+tiiEaqxqEMLR6i4JjFgvNYmwNTYbj/kMNk=",
  "BHFQZj4Voe2clqmz+4YFEW7sjx3Z4IP9lAr8CC8OFc/Cw7zZYt4c0az/T5uhjE+zyeCyiUA3ACzw6X0gcK8cNyA=",
];
for (const s of samples) {
  console.log(JSON.stringify(decodeP374(s), null, 2));
}

// Experiment: zero path but null out p37[4] or random 65-byte
installProxy(resolveProxy());
const list = parseAccounts(readFileSync("测试账号.txt", "utf8"));
const acc = list[0];
const jar = new CookieJar();
const appState = "p" + Math.random().toString(36).slice(2);
const authUrl = OPENAUTH.authorizeBase + appState;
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
pack.pageUrl = pageUrl;
const wiz = extractWizContext(html, pageUrl);
const mint = await mintBotguardToken(pack);
console.log("mint", mint.bang, mint.token?.length);

async function tryMi(label, mutator) {
  const miParams = buildMi613eParams({ email: acc.email, bgToken: mint.token, wiz });
  mutator?.(miParams);
  const miUrl = batchUrl({
    rpcids: RPC.email,
    sourcePath: RPC.sourceIdentifier,
    fSid: wiz.fSid,
    bl: wiz.bl,
    dsh: wiz.dsh,
  });
  const miBody = batchBody(RPC.email, miParams, wiz.at);
  const miRes = await googleBatch(jar, { url: miUrl, dsh: wiz.dsh, body: miBody, referer: pageUrl });
  const miText = await miRes.text();
  const parsed = parseWrbFr(miText, RPC.email);
  const TL = extractTL(parsed?.data);
  const empty = !!parsed?.empty;
  const hasData = parsed?.data != null;
  const uicd = miText.includes("gf.uicd");
  console.log(label, {
    status: miRes.status,
    empty,
    hasData,
    TL: TL?.slice(0, 20),
    uicd,
    bodyHead: miText.replace(/\n/g, "|").slice(0, 180),
  });
  return { TL, empty, miText };
}

// variants
await tryMi("baseline-stale-p374", null);
await tryMi("p374-null", (p) => {
  p[37][4] = null;
});
await tryMi("p374-empty", (p) => {
  p[37][4] = "";
});
await tryMi("p374-random65", (p) => {
  const buf = Buffer.alloc(65);
  buf[0] = 4;
  for (let i = 1; i < 65; i++) buf[i] = Math.floor(Math.random() * 256);
  p[37][4] = buf.toString("base64");
});
await tryMi("p374-drop-field", (p) => {
  p[37] = p[37].slice(0, 4); // remove index 4
});
await tryMi("p23-empty-like-chrome", (p) => {
  p[23] = ["", "", 0];
  p[21] = "CN";
});
await tryMi("p23-empty+p374null", (p) => {
  p[23] = ["", "", 0];
  p[21] = "CN";
  p[37][4] = null;
});

// minimal payload: only essential fields?
await tryMi("minimal-shape", (p) => {
  // keep structure but clear p37[4]
  p[21] = "CN";
  p[23] = ["", "", 0];
  p[37][4] = null;
});

writeFileSync(SCRATCH + "/p374_decode.json", JSON.stringify(samples.map(decodeP374), null, 2));
