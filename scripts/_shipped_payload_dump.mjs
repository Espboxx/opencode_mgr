/**
 * Dump r52 payload from shipped mintBotguardToken (midblock+early f ON).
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
  process.env.OPENCODE_SCRATCH ||
  "C:/Users/93715/AppData/Local/Temp/grok-goal-449fced5b757/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
process.env.OPENCODE_BSC_BLANK_FAIL = "0";
process.env.BOTGUARD_COLLECT_MS = "6000";
installProxy(resolveProxy());

function r52full(tok) {
  if (!tok?.startsWith("!")) return null;
  let b = tok.slice(1).replace(/-/g, "+").replace(/_/g, "/");
  while (b.length % 4) b += "=";
  const buf = Buffer.from(b, "base64");
  for (let i = 85; i < 130 && i < buf.length - 8; i++) {
    if (buf[i] === 0x52) {
      const next = buf.readUInt32BE(i + 1);
      const payload = buf.subarray(i + 5, Math.min(i + 5 + next, buf.length));
      return {
        prev: buf.readUInt32BE(i - 4),
        next,
        hasAAAA: tok.includes("AAAA"),
        len: tok.length,
        bytes: buf.length,
        payloadHex: payload.toString("hex"),
        payloadLen: payload.length,
        marker: payload.subarray(0, 6).toString("hex"),
        body: payload.subarray(6).toString("hex"),
        bodyLen: Math.max(0, payload.length - 6),
        headHex: buf.subarray(0, 48).toString("hex"),
        midHex: buf.subarray(5, 48).toString("hex"),
        preRHex: buf.subarray(48, i).toString("hex"),
      };
    }
  }
  return null;
}

const rows = [];
for (let i = 0; i < 4; i++) {
  const jar = new CookieJar();
  const auth =
    OPENAUTH.authorizeBase + "spd" + Math.random().toString(36).slice(2);
  let r = await jarFetch(jar, auth);
  r = await jarFetch(jar, OPENAUTH.googleAuthorize, { referer: auth });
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
  const mint = await mintBotguardToken({
    ...pack,
    pageUrl,
    email: acc.email,
    html,
    cookie: jar.header(pageUrl),
  });
  const tok = mint.token;
  let mi = null;
  if (tok?.startsWith("!")) {
    const p = buildMi613eParams({
      email: acc.email,
      bgToken: tok,
      wiz,
    });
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
    mi = assertMiAcceptsToken(await res.text());
  }
  const r52 = r52full(tok);
  const row = {
    i,
    prefix: pack.program.slice(0, 4),
    programLen: pack.program.length,
    r52: r52 && {
      prev: r52.prev,
      next: r52.next,
      hasAAAA: r52.hasAAAA,
      len: r52.len,
      payloadLen: r52.payloadLen,
      bodyLen: r52.bodyLen,
      body: r52.body,
      preRHex: r52.preRHex,
    },
    TL: mi?.TL,
    uicd: mi?.uicd,
    loadVia: mint.loadVia,
  };
  rows.push(row);
  console.log(
    JSON.stringify({
      i,
      prefix: row.prefix,
      prev: row.r52?.prev,
      next: row.r52?.next,
      bodyLen: row.r52?.bodyLen,
      AAAA: row.r52?.hasAAAA,
      TL: row.TL,
      uicd: row.uicd,
    })
  );
  if (mi?.TL) {
    writeFileSync(
      S + "/mint-accept.json",
      JSON.stringify(
        {
          engine: "jsdom",
          TL: true,
          uicd: false,
          via: "shipped_payload_dump",
          row,
          ts: Date.now(),
        },
        null,
        2
      )
    );
    break;
  }
  if (r52?.body) {
    writeFileSync(S + "/shipped_body_" + i + ".hex", r52.body);
    writeFileSync(S + "/shipped_payload_" + i + ".hex", r52.payloadHex);
  }
}
writeFileSync(S + "/shipped_payload_dump.json", JSON.stringify(rows, null, 2));
const best = rows
  .filter((r) => r.r52)
  .sort((a, b) => a.r52.next - b.r52.next)[0];
console.log(
  JSON.stringify(
    {
      best: best && {
        next: best.r52.next,
        bodyLen: best.r52.bodyLen,
        AAAA: best.r52.hasAAAA,
        TL: best.TL,
      },
      tl: rows.filter((r) => r.TL).length,
    },
    null,
    2
  )
);
process.exit(rows.some((r) => r.TL) ? 0 : 3);
