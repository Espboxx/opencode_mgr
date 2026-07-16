/**
 * Profile GUI product login wall stages (OAuth / mint / MI / full).
 * OPENCODE_MINT_PARALLEL overrides (default 3 for less CPU thrash).
 */
import { writeFileSync, readFileSync, mkdirSync } from "node:fs";
import { parseAccounts } from "../src/accountParser.js";
import {
  CookieJar,
  jarFetch,
  installProxy,
  ensureNetworkDispatcher,
  absUrl,
  resolveProxy,
  batchUrl,
  batchBody,
  googleBatch,
} from "../src/httpJar.js";
import { OPENAUTH, RPC } from "../src/env.js";
import {
  extractBotguardPack,
  extractWizContext,
} from "../src/botguardMint.js";
import {
  mintPureCalcToken,
  applyPureCalcEnvDefaults,
} from "../src/bgPureCalcMint.js";
import {
  assertMiAcceptsToken,
  buildMi613eParams,
  loginAccountZeroBrowser,
} from "../src/protocolLoginZero.js";

const S =
  process.env.OPENCODE_SCRATCH ||
  "C:/Users/93715/AppData/Local/Temp/grok-goal-b9b0100aac1e/implementer";
mkdirSync(S, { recursive: true });

// GUI product knobs
process.env.OPENCODE_LOGIN_MODE = "purecalc";
process.env.OPENCODE_MINT_ENGINE = "purecalc";
process.env.OPENCODE_LOGIN_NO_FALLBACK = "1";
process.env.OPENCODE_MINT_SNAP_OFFSETS = "150";
process.env.BOTGUARD_COLLECT_MS = process.env.BOTGUARD_COLLECT_MS || "550";
process.env.OPENCODE_MINT_MULTI = "0";
process.env.OPENCODE_MINT_ALL_CANDIDATES = "0";
process.env.OPENCODE_MINT_FIRST_SNAP_ONLY = "1";
process.env.OPENCODE_MINT_COLLECT_PAD = "1";
process.env.OPENCODE_MINT_TIMER_PAD = "0";
process.env.OPENCODE_MINT_FULL_HTML = process.env.OPENCODE_MINT_FULL_HTML || "0";
process.env.OPENCODE_ST0_MS = "1";
process.env.OPENCODE_ST0_RIC = "0";
process.env.OPENCODE_PURECALC_INVM = "0";
process.env.OPENCODE_PURECALC_POST_EXPAND = "0";
process.env.OPENCODE_PROXY_PROBE = "0";
process.env.OPENCODE_MI_CANDIDATES = process.env.OPENCODE_MI_CANDIDATES || "3";
applyPureCalcEnvDefaults();
// re-force after apply
process.env.OPENCODE_MINT_SNAP_OFFSETS = "150";
process.env.BOTGUARD_COLLECT_MS = process.env.BOTGUARD_COLLECT_MS || "550";
process.env.OPENCODE_MINT_FULL_HTML = process.env.OPENCODE_MINT_FULL_HTML || "0";

const acc = parseAccounts(readFileSync("测试账号.txt", "utf8"))[0];
installProxy(resolveProxy());
await ensureNetworkDispatcher();

const t0 = Date.now();
const mark = (s) => {
  const ms = Date.now() - t0;
  console.log(String(ms).padStart(5), s);
  return ms;
};

// Stage 1: OAuth to identifier
const jar = new CookieJar();
const f = (u, o) => jarFetch(jar, u, { ...o, retries: 1 });
const auth = OPENAUTH.authorizeBase + "sp" + Math.random().toString(36).slice(2);
let r = await f(auth);
mark("oauth authorize");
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
const oauthMs = mark("oauth identifier html");
const pack = extractBotguardPack(html);
const wiz = extractWizContext(html, pageUrl);

// Stage 2: mint only
const cookie =
  jar.header(pageUrl) || jar.header("https://accounts.google.com/") || "";
const mintT0 = Date.now();
const mint = await mintPureCalcToken({
  email: acc.email,
  html,
  pageUrl,
  cookie,
  jar,
  program: pack.program,
  interpreter: pack.interpreter,
  invm: false,
  expand: false,
});
const mintMs = Date.now() - mintT0;
mark(
  "mint bang=" +
    !!mint.bang +
    " len=" +
    (mint.token?.length || 0) +
    " body=" +
    (mint.framing?.r52?.bodyLen ?? "?") +
    " fs=" +
    (mint.framing?.fieldStart ?? "?")
);

// Stage 3: single MI
let miMs = null;
let TL = false;
if (mint.bang) {
  const miT0 = Date.now();
  const p = buildMi613eParams({
    email: acc.email,
    bgToken: mint.token,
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
  const accept = assertMiAcceptsToken(await res.text());
  miMs = Date.now() - miT0;
  TL = !!accept.TL;
  mark("mi TL=" + TL + " ms=" + miMs);
}

// Stage 4: full login wall (separate, product parallel)
const fullT0 = Date.now();
process.env.OPENCODE_MINT_PARALLEL = process.env.OPENCODE_MINT_PARALLEL || "3";
process.env.OPENCODE_MINT_TL_TRIES = process.env.OPENCODE_MINT_TL_TRIES || "6";
let full = null;
try {
  full = await loginAccountZeroBrowser(acc, {
    mode: "purecalc",
    mintTlTries: Number(process.env.OPENCODE_MINT_TL_TRIES || 6),
    mintParallel: Number(process.env.OPENCODE_MINT_PARALLEL || 3),
  });
} catch (e) {
  full = { ok: false, err: e.message?.slice(0, 120), meta: e.meta };
}
const fullMs = Date.now() - fullT0;
mark(
  "fullLogin ok=" +
    !!full?.authCookie +
    " metaMs=" +
    (full?.meta?.ms ?? fullMs)
);

const out = {
  stages: {
    oauthMs,
    mintMs,
    miMs,
    fullLoginMs: full?.meta?.ms ?? fullMs,
    wallMs: Date.now() - t0,
  },
  mint: {
    bang: mint.bang,
    body: mint.framing?.r52?.bodyLen,
    fs: mint.framing?.fieldStart,
    prev: mint.framing?.r52?.prev,
  },
  miTL: TL,
  fullOk: !!full?.authCookie,
  knobs: {
    COLLECT: process.env.BOTGUARD_COLLECT_MS,
    SNAP: process.env.OPENCODE_MINT_SNAP_OFFSETS,
    PARALLEL: process.env.OPENCODE_MINT_PARALLEL,
    TL_TRIES: process.env.OPENCODE_MINT_TL_TRIES,
  },
};
writeFileSync(S + "/gui_speed_profile.json", JSON.stringify(out, null, 2));
console.log("DONE", JSON.stringify(out));
