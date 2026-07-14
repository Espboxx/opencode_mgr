/**
 * Load real gstatic AccountsSignInUi in jsdom with patched BarProp/screen15,
 * capture layout flag + mint body + MI.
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
  extractAccountsSignInUiScriptUrl,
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
process.env.OPENCODE_MINT_GSTATIC = "1";
process.env.OPENCODE_JSDOM_ALLOW_GSTATIC = "1";
process.env.OPENCODE_BSC_LOAD_MS = "140";
process.env.OPENCODE_MINT_EARLY_F_MS = "40";
process.env.BOTGUARD_COLLECT_MS = "2500";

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
      body: p.subarray(6).toString("hex").slice(0, 96),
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
    OPENAUTH.authorizeBase + "gs" + Math.random().toString(36).slice(2);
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
    gstaticUrl: extractAccountsSignInUiScriptUrl(html),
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

const rows = [];
for (let i = 0; i < 3; i++) {
  const sess = await open();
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
    if (tok?.startsWith("!")) {
      miRes = await mi(sess.jar, tok, sess.wiz, sess.pageUrl);
    }
    const row = {
      i,
      loadVia: m.loadVia,
      bang: !!tok?.startsWith("!"),
      r52: r,
      TL: miRes?.TL ?? false,
      uicd: miRes?.uicd ?? null,
      firstAuth: miRes?.firstAuth ?? null,
      err: m.err || null,
    };
    rows.push(row);
    console.log(JSON.stringify(row));
  } catch (e) {
    rows.push({ i, err: String(e.message || e).slice(0, 160) });
    console.log("ERR", e.message);
  }
}

writeFileSync(S + "/gstatic_flag_mint.json", JSON.stringify(rows, null, 2));
console.log("done", rows.length);
