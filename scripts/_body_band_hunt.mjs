/**
 * Hunt early_f delay / layout / midblock for bodyLen 28-40 band.
 * MI check only when body in band.
 */
import { writeFileSync, readFileSync } from "node:fs";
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
installProxy(resolveProxy());

function r52(tok) {
  if (!tok?.startsWith("!")) return null;
  let b = tok.slice(1).replace(/-/g, "+").replace(/_/g, "/");
  while (b.length % 4) b += "=";
  const buf = Buffer.from(b, "base64");
  for (let i = 85; i < 140 && i < buf.length - 8; i++) {
    if (buf[i] !== 0x52) continue;
    const next = buf.readUInt32BE(i + 1);
    if (next <= 0 || next > 4000) continue;
    const p = buf.subarray(i + 5, Math.min(i + 5 + next, buf.length));
    return {
      prev: buf.readUInt32BE(i - 4),
      next,
      bodyLen: Math.max(0, p.length - 6),
      body: p.subarray(6).toString("hex").slice(0, 80),
      marker: p.subarray(0, 6).toString("hex"),
      AAAA: tok.includes("AAAA"),
      len: tok.length,
    };
  }
  return null;
}

async function open() {
  const jar = new CookieJar();
  const auth =
    OPENAUTH.authorizeBase + "bb" + Math.random().toString(36).slice(2);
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
  return {
    jar,
    html,
    pageUrl,
    wiz: extractWizContext(html, pageUrl),
    pack: extractBotguardPack(html),
  };
}

async function mi(jar, tok, wiz, pageUrl) {
  const p = buildMi613eParams({ email: acc.email, bgToken: tok, wiz });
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
  return { status: res.status, ...assertMiAcceptsToken(await res.text()) };
}

function clearKnobs() {
  for (const k of Object.keys(process.env)) {
    if (
      k.startsWith("OPENCODE_MINT_") ||
      k.startsWith("BOTGUARD_") ||
      k === "OPENCODE_BSC_LOAD_MS" ||
      k === "OPENCODE_BLOCK_MID_IFRAME" ||
      k === "OPENCODE_MINT_HOST_PAD"
    )
      delete process.env[k];
  }
  process.env.OPENCODE_BSC_LOAD_MS = "140";
}

const variants = [
  { name: "ef0_lay0_mid1", env: { OPENCODE_MINT_EARLY_F: "0", OPENCODE_MINT_LAYOUT_EMIT: "0", OPENCODE_BLOCK_MID_IFRAME: "1", BOTGUARD_COLLECT_MS: "4500" } },
  { name: "ef0_lay0_mid0", env: { OPENCODE_MINT_EARLY_F: "0", OPENCODE_MINT_LAYOUT_EMIT: "0", OPENCODE_BLOCK_MID_IFRAME: "0", BOTGUARD_COLLECT_MS: "4500" } },
  { name: "ef10_lay0", env: { OPENCODE_MINT_EARLY_F_MS: "10", OPENCODE_MINT_LAYOUT_EMIT: "0", BOTGUARD_COLLECT_MS: "2000" } },
  { name: "ef20_lay0", env: { OPENCODE_MINT_EARLY_F_MS: "20", OPENCODE_MINT_LAYOUT_EMIT: "0", BOTGUARD_COLLECT_MS: "2000" } },
  { name: "ef30_lay0", env: { OPENCODE_MINT_EARLY_F_MS: "30", OPENCODE_MINT_LAYOUT_EMIT: "0", BOTGUARD_COLLECT_MS: "2000" } },
  { name: "ef40_lay0", env: { OPENCODE_MINT_EARLY_F_MS: "40", OPENCODE_MINT_LAYOUT_EMIT: "0", BOTGUARD_COLLECT_MS: "2000" } },
  { name: "ef60_lay0", env: { OPENCODE_MINT_EARLY_F_MS: "60", OPENCODE_MINT_LAYOUT_EMIT: "0", BOTGUARD_COLLECT_MS: "2000" } },
  { name: "ef80_lay0", env: { OPENCODE_MINT_EARLY_F_MS: "80", OPENCODE_MINT_LAYOUT_EMIT: "0", BOTGUARD_COLLECT_MS: "2000" } },
  { name: "ef100_lay0", env: { OPENCODE_MINT_EARLY_F_MS: "100", OPENCODE_MINT_LAYOUT_EMIT: "0", BOTGUARD_COLLECT_MS: "2000" } },
  { name: "ef40_lay_late", env: { OPENCODE_MINT_EARLY_F_MS: "40", OPENCODE_MINT_LAYOUT_EMIT: "late", BOTGUARD_COLLECT_MS: "2500" } },
  { name: "ef40_lay0_nopad", env: { OPENCODE_MINT_EARLY_F_MS: "40", OPENCODE_MINT_LAYOUT_EMIT: "0", OPENCODE_MINT_HOST_PAD: "0", BOTGUARD_COLLECT_MS: "2000" } },
  { name: "callf1_lay0", env: { OPENCODE_MINT_CALL_F: "1", OPENCODE_MINT_EARLY_F: "0", OPENCODE_MINT_LAYOUT_EMIT: "0", BOTGUARD_COLLECT_MS: "3000" } },
];

const sess = await open();
const rows = [];
for (const v of variants) {
  clearKnobs();
  for (const [k, val] of Object.entries(v.env)) process.env[k] = val;
  try {
    const m = await mintBotguardToken({
      html: sess.html,
      pageUrl: sess.pageUrl,
      email: acc.email,
      jar: sess.jar,
      program: sess.pack.program,
      interpreter: sess.pack.interpreter,
    });
    const tok = m.token || m.full || null;
    const r = r52(tok);
    let miRes = null;
    const inBand = r && r.bodyLen >= 24 && r.bodyLen <= 48;
    if (tok?.startsWith("!") && (inBand || process.env.OPENCODE_MI_ALWAYS === "1")) {
      miRes = await mi(sess.jar, tok, sess.wiz, sess.pageUrl);
    }
    const row = {
      name: v.name,
      env: v.env,
      bang: !!tok?.startsWith("!"),
      r52: r,
      inBand: !!inBand,
      TL: miRes?.TL ?? null,
      uicd: miRes?.uicd ?? null,
    };
    rows.push(row);
    console.log(
      JSON.stringify({
        name: v.name,
        bodyLen: r?.bodyLen,
        next: r?.next,
        prev: r?.prev,
        AAAA: r?.AAAA,
        inBand,
        TL: row.TL,
        uicd: row.uicd,
      })
    );
  } catch (e) {
    rows.push({ name: v.name, err: String(e.message || e).slice(0, 120) });
    console.log(v.name, "ERR", e.message);
  }
}

writeFileSync(S + "/body_band_hunt.json", JSON.stringify(rows, null, 2));
const bands = rows.filter((r) => r.inBand);
console.log(
  "inBand",
  bands.length,
  bands.map((b) => ({ n: b.name, bl: b.r52?.bodyLen, TL: b.TL }))
);
