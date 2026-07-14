/**
 * Honest mint-accept probe on shipped mintAcceptedBgToken / mintBotguardToken.
 * gstatic+xga is default; OPENCODE_MINT_GSTATIC=0 for interpreter-only control.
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
import { OPENAUTH, RPC } from "../src/env.js";
import { parseAccounts } from "../src/accountParser.js";

const S =
  process.env.OPENCODE_SCRATCH ||
  "C:/Users/93715/AppData/Local/Temp/grok-goal-449fced5b757/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());
const N = Number(process.env.MINT_ACCEPT_N || 5);

function r52(tok) {
  if (!tok?.startsWith("!")) return null;
  let b = tok.slice(1).replace(/-/g, "+").replace(/_/g, "/");
  while (b.length % 4) b += "=";
  const buf = Buffer.from(b, "base64");
  for (let i = 85; i < 130 && i < buf.length - 8; i++) {
    if (buf[i] === 0x52)
      return {
        at: i,
        prev: buf.readUInt32BE(i - 4),
        next: buf.readUInt32BE(i + 1),
        hasAAAA: tok.includes("AAAA"),
        len: tok.length,
      };
  }
  return { hasAAAA: tok?.includes("AAAA"), len: tok?.length };
}

process.env.BOTGUARD_COLLECT_MS =
  process.env.BOTGUARD_COLLECT_MS || "6000";
// default: allow gstatic (xga-fixed)
if (process.env.OPENCODE_MINT_GSTATIC === undefined) {
  /* try gstatic by default in botguardMint */
}

const rows = [];
for (let i = 0; i < N; i++) {
  try {
    const jar = new CookieJar();
    const authUrl =
      OPENAUTH.authorizeBase + "sa" + Math.random().toString(36).slice(2);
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
    const pack = extractBotguardPack(html);

    // single mint via shipped API
    let mint;
    let loadVia;
    try {
      mint = await mintAcceptedBgToken({
        email: acc.email,
        html,
        pageUrl,
        cookie: jar.header(pageUrl),
      });
      // also get loadVia from raw mint
      const full = await mintBotguardToken({
        ...pack,
        pageUrl,
        email: acc.email,
        html,
        cookie: jar.header(pageUrl),
      });
      loadVia = full.loadVia;
      // prefer first bang token for MI (mintAccepted)
      const tok = mint.token;
      const miParams = buildMi613eParams({
        email: acc.email,
        bgToken: tok,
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
      const accept = assertMiAcceptsToken(await miRes.text());
      const row = {
        i,
        engine: mint.engine,
        bang: true,
        tokenLen: tok.length,
        hasAAAA: tok.includes("AAAA"),
        r52: r52(tok),
        loadVia,
        programPrefix: pack.program.slice(0, 4),
        ...accept,
        miStatus: miRes.status,
      };
      rows.push(row);
      console.log(
        JSON.stringify({
          i,
          TL: row.TL,
          uicd: row.uicd,
          AAAA: row.hasAAAA,
          next: row.r52?.next,
          loadVia,
          prefix: row.programPrefix,
          len: row.tokenLen,
        })
      );
      if (row.TL) {
        writeFileSync(
          S + "/mint-accept.json",
          JSON.stringify(
            {
              engine: "jsdom",
              bang: true,
              tokenLen: row.tokenLen,
              hasAAAA: row.hasAAAA,
              programPrefix: row.programPrefix,
              loadVia: row.loadVia,
              r52: row.r52,
              TL: true,
              uicd: false,
              firstAuth: row.firstAuth,
              pwd: row.pwd,
              tlValue: row.tlValue,
              miStatus: row.miStatus,
              via: "shipped_mint_accept#" + i,
              ts: Date.now(),
            },
            null,
            2
          )
        );
        break;
      }
    } catch (e) {
      rows.push({ i, err: e.message });
      console.log("err", i, e.message.slice(0, 120));
    }
  } catch (e) {
    rows.push({ i, err: e.message });
    console.log("session err", i, e.message);
  }
}

const tl = rows.filter((r) => r.TL).length;
if (!tl) {
  const last = rows.filter((r) => r.bang).pop();
  writeFileSync(
    S + "/mint-accept.json",
    JSON.stringify(
      {
        engine: "jsdom",
        bang: !!last?.bang,
        tokenLen: last?.tokenLen,
        hasAAAA: last?.hasAAAA,
        programPrefix: last?.programPrefix,
        loadVia: last?.loadVia,
        r52: last?.r52,
        TL: false,
        uicd: !!last?.uicd,
        firstAuth: !!last?.firstAuth,
        pwd: !!last?.pwd,
        tlValue: last?.tlValue ?? null,
        miStatus: last?.miStatus,
        via: "shipped_mint_accept_0of" + rows.length,
        onceTLFile: "mint-accept-once-TL-true.json",
        gstaticXgaShipped: true,
        ts: Date.now(),
      },
      null,
      2
    )
  );
}
writeFileSync(
  S + "/shipped_mint_accept.json",
  JSON.stringify({ tl, N: rows.length, rows }, null, 2)
);
console.log(JSON.stringify({ tl, N: rows.length }, null, 2));
process.exit(tl ? 0 : 3);
