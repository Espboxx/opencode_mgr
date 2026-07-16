/**
 * Live env-vector capture on purecalc/jsdom mint path.
 *
 * OAuth → identifier HTML (undici CookieJar + proxy 7897) → mintBotguardToken
 * with OPENCODE_ENV_VECTOR=1 / FULL_HTML multi-snap defaults → one MI613e
 * with top ranked token → research/zero_probe/jsdom_env_vector_live.json
 *
 * Chrome half remains oracle-only (body_host_reads.json); no puppeteer required.
 */
import { writeFileSync, readFileSync, mkdirSync, copyFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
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
  rankBgTokenCandidates,
  decodeR52,
} from "../src/botguardMint.js";
import { OPENAUTH, RPC } from "../src/env.js";
import {
  assertMiAcceptsToken,
  buildMi613eParams,
} from "../src/protocolLoginZero.js";
import { parseAccounts } from "../src/accountParser.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = join(ROOT, "research", "zero_probe");
const OUT_MAIN = join(OUT_DIR, "jsdom_env_vector_live.json");
const OUT_LATEST = join(OUT_DIR, "env_vector_live_latest.json");

// Research opt-in only — never mutates production defaults permanently.
process.env.OPENCODE_ENV_VECTOR = "1";
if (process.env.OPENCODE_MINT_FULL_HTML == null) {
  process.env.OPENCODE_MINT_FULL_HTML = "1";
}
// multi-snap defaults match purecalc / mint_multi_mi
if (process.env.OPENCODE_MINT_MULTI == null) {
  process.env.OPENCODE_MINT_MULTI = "1";
}

mkdirSync(OUT_DIR, { recursive: true });

const t0 = Date.now();
const accPath = join(ROOT, "测试账号.txt");
const acc = parseAccounts(readFileSync(accPath, "utf8"))[0];
if (!acc?.email) {
  throw new Error("no account in 测试账号.txt");
}

const proxy = resolveProxy();
installProxy(proxy);

function topCountKeys(counts, n = 12) {
  return Object.entries(counts || {})
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, n)
    .map(([k, v]) => ({ k, v }));
}

function writeArtifact(obj) {
  const json = JSON.stringify(obj, null, 2);
  writeFileSync(OUT_MAIN, json);
  writeFileSync(OUT_LATEST, json);
  try {
    copyFileSync(OUT_MAIN, OUT_LATEST);
  } catch {
    /* ignore */
  }
}

async function openSession() {
  const jar = new CookieJar();
  const f = (url, opts) => jarFetch(jar, url, { ...opts, retries: 1 });
  const auth =
    OPENAUTH.authorizeBase + "ev" + Math.random().toString(36).slice(2);
  let r = await f(auth);
  r = await f(OPENAUTH.googleAuthorize, { referer: auth });
  let loc = absUrl(OPENAUTH.googleAuthorize, r.headers.get("location"));
  r = await f(loc);
  loc = absUrl(loc, r.headers.get("location"));
  let pageUrl = loc;
  while (loc && r.status >= 300 && r.status < 400) {
    pageUrl = loc;
    r = await f(loc);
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

async function mi613e(jar, tok, wiz, pageUrl) {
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

const partial = {
  engine: "jsdom",
  path: "purecalc-undici",
  proxy,
  email: acc.email,
  ts: Date.now(),
  ms: 0,
  programHead: null,
  r52: null,
  mi: null,
  envVector: null,
  topCounts: null,
  note:
    "chrome half not minted here; oracle remains research/zero_probe/body_host_reads.json",
  error: null,
};

try {
  console.log(JSON.stringify({ phase: "oauth", proxy, email: acc.email }));
  const sess = await openSession();
  const programHead = String(sess.pack.program || "").slice(0, 40);
  partial.programHead = programHead;
  console.log(
    JSON.stringify({
      phase: "mint",
      programHead,
      htmlLen: sess.html?.length,
      pageUrl: String(sess.pageUrl || "").slice(0, 80),
    })
  );

  const m = await mintBotguardToken({
    html: sess.html,
    pageUrl: sess.pageUrl,
    email: acc.email,
    jar: sess.jar,
    program: sess.pack.program,
    interpreter: sess.pack.interpreter,
    envVector: true,
  });

  const envSnap = m.envVector || null;
  const ranked =
    Array.isArray(m.rankedCandidates) && m.rankedCandidates.length
      ? m.rankedCandidates
      : rankBgTokenCandidates(
          m.tokenCandidates || (m.token ? [m.token] : []),
          Number(process.env.OPENCODE_MINT_CANDIDATE_LIMIT || 8)
        );
  const top = ranked[0] || null;
  const tok = top?.token || m.token || null;
  const r52 = top?.r52 || decodeR52(tok);

  let miRes = null;
  if (tok?.startsWith("!")) {
    console.log(
      JSON.stringify({
        phase: "mi613e",
        score: top?.score,
        len: tok.length,
        r52: r52
          ? {
              prev: r52.prev,
              next: r52.next,
              bodyLen: r52.bodyLen,
              fieldStart: r52.fieldStart,
            }
          : null,
      })
    );
    miRes = await mi613e(sess.jar, tok, sess.wiz, sess.pageUrl);
  } else {
    partial.error = m.err || m.diagnostic?.[0]?.err || "mint produced no bang token";
  }

  const artifact = {
    engine: "jsdom",
    path: "purecalc-undici",
    proxy,
    email: acc.email,
    ts: Date.now(),
    ms: Date.now() - t0,
    programHead,
    loadVia: m.loadVia ?? null,
    bang: !!tok?.startsWith("!"),
    tokenLen: tok?.length ?? 0,
    score: top?.score ?? null,
    r52: r52
      ? {
          prev: r52.prev,
          next: r52.next,
          bodyLen: r52.bodyLen,
          afterR52: r52.afterR52,
          fieldStart: r52.fieldStart,
          chromeFieldLayout: r52.chromeFieldLayout,
          marker: r52.marker,
          hasAAAA: r52.hasAAAA,
          bytes: r52.bytes,
          r52at: r52.r52at,
        }
      : null,
    mi: miRes
      ? {
          status: miRes.status,
          TL: miRes.TL,
          uicd: miRes.uicd,
          firstAuth: miRes.firstAuth ?? null,
          tlValue: miRes.tlValue ?? null,
        }
      : null,
    envVector: envSnap
      ? {
          counts: envSnap.counts || {},
          tags: envSnap.tags || {},
          stVals: envSnap.stVals || [],
          ms: envSnap.ms ?? null,
          eventN: Array.isArray(envSnap.events) ? envSnap.events.length : 0,
        }
      : null,
    topCounts: topCountKeys(envSnap?.counts),
    candN: ranked.length,
    note:
      "chrome half not minted here; oracle remains research/zero_probe/body_host_reads.json",
    error: partial.error,
  };

  writeArtifact(artifact);
  console.log(
    JSON.stringify(
      {
        out: OUT_MAIN,
        programHead,
        r52: artifact.r52,
        mi: artifact.mi,
        topCounts: artifact.topCounts,
        envMs: artifact.envVector?.ms,
        ms: artifact.ms,
        error: artifact.error,
      },
      null,
      2
    )
  );
  process.exit(artifact.error && !tok ? 2 : 0);
} catch (e) {
  partial.ms = Date.now() - t0;
  partial.error = String(e?.message || e).slice(0, 400);
  partial.stack = String(e?.stack || "").split("\n").slice(0, 6);
  writeArtifact(partial);
  console.error(JSON.stringify({ error: partial.error, out: OUT_MAIN }, null, 2));
  process.exit(1);
}
