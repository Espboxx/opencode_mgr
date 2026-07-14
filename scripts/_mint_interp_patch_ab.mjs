/**
 * A/B interpreter patches for residual setTimeout(,0) and bsc blank.
 * Drive real mint → MI613e accept.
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
  "C:/Users/93715/AppData/Local/Temp/grok-goal-449fced5b757/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());

function analyze(tok) {
  if (!tok?.startsWith("!")) return { err: "no bang", head: String(tok).slice(0, 48) };
  let b = tok.slice(1).replace(/-/g, "+").replace(/_/g, "/");
  while (b.length % 4) b += "=";
  const buf = Buffer.from(b, "base64");
  for (let i = 85; i < 130 && i < buf.length - 8; i++) {
    if (buf[i] === 0x52) {
      return {
        len: tok.length,
        hasAAAA: tok.includes("AAAA"),
        r52: {
          at: i,
          prev: buf.readUInt32BE(i - 4),
          next: buf[i + 1],
          bodyHex: buf.subarray(i + 5, Math.min(i + 40, buf.length)).toString("hex"),
          midHex: buf.subarray(5, 48).toString("hex"),
        },
      };
    }
  }
  return { len: tok.length, hasAAAA: tok.includes("AAAA") };
}

async function session() {
  const jar = new CookieJar();
  const authUrl =
    OPENAUTH.authorizeBase + "ip" + Math.random().toString(36).slice(2);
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

async function mi(jar, tok, wiz, pageUrl) {
  if (!tok?.startsWith("!")) return { err: "no bang" };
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

function patchInterp(interp, mode) {
  // Current obfuscation (2026-07-14 live):
  //   setTimeout(function(){k(S,v)},0)
  // Older:
  //   (y(),setTimeout)(function(){W(q,n)},x)
  const needles = [
    {
      re: /setTimeout\(function\(\)\{([A-Za-z_$][\w$]*)\(([A-Za-z_$][\w$]*),([A-Za-z_$][\w$]*)\)\},0\)/g,
      name: "st0_literal",
    },
    {
      re: /\(y\(\),setTimeout\)\(function\(\)\{W\(q,n\)\},x\)/g,
      name: "st_x_old",
    },
    {
      re: /setTimeout\(function\(\)\{W\(q,n\)\},x\)/g,
      name: "st_x_plain",
    },
  ];

  let out = interp;
  const applied = [];
  for (const n of needles) {
    if (!n.re.test(out)) continue;
    n.re.lastIndex = 0;
    if (mode === "st0_to_1") {
      out = out.replace(n.re, (m, a, b, c) => {
        if (n.name === "st0_literal")
          return `setTimeout(function(){${a}(${b},${c})},1)`;
        if (n.name === "st_x_old")
          return `(y(),setTimeout)(function(){W(q,n)},1)`;
        return `setTimeout(function(){W(q,n)},1)`;
      });
      applied.push(n.name + "→1");
    } else if (mode === "st0_to_30k") {
      out = out.replace(n.re, (m, a, b, c) => {
        if (n.name === "st0_literal")
          return `setTimeout(function(){${a}(${b},${c})},30000)`;
        if (n.name === "st_x_old")
          return `(y(),setTimeout)(function(){W(q,n)},30000)`;
        return `setTimeout(function(){W(q,n)},30000)`;
      });
      applied.push(n.name + "→30k");
    } else if (mode === "st0_to_immediate") {
      // replace setTimeout(fn,0) with immediate fn()
      out = out.replace(n.re, (m, a, b, c) => {
        if (n.name === "st0_literal") return `(function(){${a}(${b},${c})})()`;
        return `(function(){W(q,n)})()`;
      });
      applied.push(n.name + "→imm");
    }
  }
  return { out, applied, changed: out !== interp };
}

async function runMode(mode, envFlags = {}) {
  // env flags via process.env for this run
  const prev = { ...process.env };
  try {
    if (envFlags.noBscBlank) process.env.OPENCODE_BSC_ALLOW_SUCCESS = "1";
    else delete process.env.OPENCODE_BSC_ALLOW_SUCCESS;
    if (envFlags.gstatic) process.env.OPENCODE_MINT_GSTATIC = "1";
    else delete process.env.OPENCODE_MINT_GSTATIC;

    const { jar, html, pageUrl, pack, wiz } = await session();

    if (mode === "shipped") {
      const mint = await mintAcceptedBgToken({
        email: acc.email,
        html,
        pageUrl,
        cookie: jar.header(pageUrl),
      });
      const accept = await mi(jar, mint.token, wiz, pageUrl);
      return {
        mode,
        envFlags,
        engine: mint.engine,
        ...accept,
        tok: analyze(mint.token),
      };
    }

    // Patch interpreter then mint via mintBotguardToken with custom pack
    const { out, applied, changed } = patchInterp(pack.interpreter, mode);
    pack.interpreter = out;
    pack.pageUrl = pageUrl;
    pack.email = acc.email;
    pack.html = html;
    pack.cookie = jar.header(pageUrl);

    const mint = await mintBotguardToken(pack);
    const tok = mint.token;
    const accept = tok?.startsWith("!")
      ? await mi(jar, tok, wiz, pageUrl)
      : { TL: false, uicd: false, err: "no bang" };

    return {
      mode,
      envFlags,
      applied,
      changed,
      bang: !!mint.bang,
      loadVia: mint.loadVia,
      ...accept,
      tok: analyze(tok),
    };
  } finally {
    // restore env
    for (const k of ["OPENCODE_BSC_ALLOW_SUCCESS", "OPENCODE_MINT_GSTATIC"]) {
      if (prev[k] === undefined) delete process.env[k];
      else process.env[k] = prev[k];
    }
  }
}

const combos = [
  { mode: "shipped", envFlags: {} },
  { mode: "shipped", envFlags: { noBscBlank: true } },
  { mode: "st0_to_1", envFlags: {} },
  { mode: "st0_to_1", envFlags: { noBscBlank: true } },
  { mode: "st0_to_30k", envFlags: {} },
  { mode: "st0_to_30k", envFlags: { noBscBlank: true } },
  { mode: "st0_to_immediate", envFlags: { noBscBlank: true } },
  { mode: "st0_to_1", envFlags: { gstatic: true, noBscBlank: true } },
  { mode: "shipped", envFlags: { gstatic: true, noBscBlank: true } },
];

const rows = [];
for (const c of combos) {
  try {
    const row = await runMode(c.mode, c.envFlags);
    rows.push(row);
    console.log(
      JSON.stringify({
        mode: row.mode,
        flags: row.envFlags,
        TL: row.TL,
        uicd: row.uicd,
        AAAA: row.tok?.hasAAAA,
        len: row.tok?.len || row.tok?.err,
        bang: row.bang,
        applied: row.applied,
        loadVia: row.loadVia,
        err: row.err,
      })
    );
  } catch (e) {
    rows.push({ mode: c.mode, envFlags: c.envFlags, err: e.message });
    console.log(JSON.stringify({ mode: c.mode, flags: c.envFlags, err: e.message }));
  }
}

writeFileSync(S + "/mint_interp_patch_ab.json", JSON.stringify(rows, null, 2));
const anyTL = rows.filter((r) => r.TL);
console.log(
  JSON.stringify({
    n: rows.length,
    anyTL: anyTL.length,
    winners: anyTL.map((r) => ({ mode: r.mode, flags: r.envFlags })),
  })
);
