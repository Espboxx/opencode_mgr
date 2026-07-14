/**
 * List all bfkj programs; mint only AOa/EOa candidates; MI each.
 * After Date.now path ship — prefer chrome-shaped prefixes.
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
import { OPENAUTH, RPC, CHROME_UA } from "../src/env.js";
import {
  assertMiAcceptsToken,
  buildMi613eParams,
} from "../src/protocolLoginZero.js";
import { parseAccounts } from "../src/accountParser.js";

const S =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-01f64fa3363a/implementer";
const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());

function decodeBang(tok) {
  if (!tok?.startsWith("!")) return null;
  let b = tok.slice(1).replace(/-/g, "+").replace(/_/g, "/");
  while (b.length % 4) b += "=";
  return Buffer.from(b, "base64");
}
function r52(tok) {
  const buf = decodeBang(tok);
  if (!buf) return null;
  for (let i = 80; i < 140 && i < buf.length - 8; i++) {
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

function listPrograms(html) {
  const candidates = [];
  const keys = ["ds:4", "ds:3", "ds:2", "ds:1", "ds:5", "ds:0"];
  for (const key of keys) {
    const marker = "key: '" + key + "'";
    let idx = 0;
    while (true) {
      const start = html.indexOf(marker, idx);
      if (start < 0) break;
      const chunk = html.slice(start, start + 300000);
      const dataStart = chunk.indexOf("data:");
      if (dataStart < 0) {
        idx = start + 5;
        continue;
      }
      const dataPart = chunk.slice(dataStart + 5);
      const end = dataPart.indexOf(", sideChannel");
      if (end <= 0) {
        idx = start + 5;
        continue;
      }
      try {
        const data = Function("return (" + dataPart.slice(0, end) + ")")();
        const walk = (node) => {
          if (!node) return;
          if (Array.isArray(node)) {
            if (node[0] === "bfkj") {
              const interpreter = node[1]?.[5];
              const program = node[4];
              const globalName = node[5] || "botguard";
              if (
                typeof interpreter === "string" &&
                typeof program === "string" &&
                program.length > 500
              ) {
                candidates.push({
                  key,
                  prefix: program.slice(0, 4),
                  programLen: program.length,
                  head: program.slice(0, 28),
                  interpreter,
                  program,
                  globalName,
                });
              }
            }
            for (const c of node) walk(c);
          }
        };
        walk(data);
      } catch {
        /* next */
      }
      idx = start + 5;
    }
  }
  return candidates;
}

const jar = new CookieJar();
const authUrl =
  OPENAUTH.authorizeBase + "la" + Math.random().toString(36).slice(2);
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
const all = listPrograms(html);
const chosen = extractBotguardPack(html);

// rank prefer AOa EOa pOa
const rank = (p) =>
  p.startsWith("AOa")
    ? 100
    : p.startsWith("EOa")
      ? 95
      : p.startsWith("pOa")
        ? 90
        : p.startsWith("uOa")
          ? 70
          : p.startsWith("oOa")
            ? 5
            : 20;

const unique = [];
const seen = new Set();
for (const c of all.sort(
  (a, b) => rank(b.prefix) - rank(a.prefix) || b.programLen - a.programLen
)) {
  const k = c.prefix + ":" + c.programLen + ":" + c.head;
  if (seen.has(k)) continue;
  seen.add(k);
  unique.push(c);
}

process.env.BOTGUARD_COLLECT_MS = "4000";
const results = [];
// mint top 3 preferred + chosen
const toMint = unique
  .filter((c) => /^(AOa|EOa|pOa)/.test(c.prefix))
  .slice(0, 3);
if (!toMint.length) toMint.push(unique[0]);

for (const c of toMint) {
  try {
    const mint = await mintBotguardToken({
      interpreter: c.interpreter,
      program: c.program,
      globalName: c.globalName,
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
      mi = {
        status: res.status,
        ...assertMiAcceptsToken(await res.text()),
      };
    }
    results.push({
      key: c.key,
      prefix: c.prefix,
      programLen: c.programLen,
      bang: mint.bang,
      r52: r52(tok),
      mi,
      head: tok?.slice?.(0, 40),
    });
    if (mi?.TL) {
      writeFileSync(
        S + "/mint-accept.json",
        JSON.stringify(
          {
            engine: "jsdom",
            bang: true,
            tokenLen: tok.length,
            hasAAAA: tok.includes("AAAA"),
            programPrefix: c.prefix,
            ...mi,
            via: "list_bfkj_aoa:" + c.key,
            ts: Date.now(),
          },
          null,
          2
        )
      );
    }
  } catch (e) {
    results.push({
      key: c.key,
      prefix: c.prefix,
      err: e.message,
    });
  }
}

const out = {
  all: unique.map((c) => ({
    key: c.key,
    prefix: c.prefix,
    programLen: c.programLen,
    head: c.head,
    rank: rank(c.prefix),
  })),
  chosen: {
    prefix: chosen.program.slice(0, 4),
    len: chosen.program.length,
  },
  results,
};
writeFileSync(S + "/list_bfkj_aoa_mint.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
process.exit(results.some((r) => r.mi?.TL) ? 0 : 3);
