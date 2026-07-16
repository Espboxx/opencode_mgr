/**
 * JOINT residual hunter: same purecalc mint token must have
 *   chromeFieldLayout ∧ mid ∧ prev/body bands  AND  MI613e TL
 * Single-session, PARALLEL=1 serial, no Chromium.
 *
 * Only overwrites purecalc_mint_mi.json on joint success OR new fullGate.
 * OPENCODE_SCRATCH, OPENCODE_MINT_N, OPENCODE_ARM=dense|late|blend
 */
import { writeFileSync, readFileSync, mkdirSync } from "node:fs";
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
  rankBgTokenCandidates,
} from "../src/botguardMint.js";
import {
  mintPureCalcToken,
  applyPureCalcEnvDefaults,
} from "../src/bgPureCalcMint.js";
import { decodeBangToken } from "../src/bgTokenCodec.js";
import { OPENAUTH, RPC } from "../src/env.js";
import {
  assertMiAcceptsToken,
  buildMi613eParams,
} from "../src/protocolLoginZero.js";
import { parseAccounts } from "../src/accountParser.js";

const S =
  process.env.OPENCODE_SCRATCH ||
  "C:/Users/93715/AppData/Local/Temp/grok-goal-ffe91a76823c/implementer";
mkdirSync(S, { recursive: true });
const N = Number(process.env.OPENCODE_MINT_N || 100);
const ARM = process.env.OPENCODE_ARM || "dense";
const t0 = Date.now();
const accs = parseAccounts(readFileSync("测试账号.txt", "utf8"));
installProxy(resolveProxy());

process.env.OPENCODE_MINT_PARALLEL = "1";
process.env.OPENCODE_ST0_RIC = "0";
process.env.OPENCODE_ENV_VECTOR = "0";
if (process.env.OPENCODE_MINT_HOST_PAD == null)
  process.env.OPENCODE_MINT_HOST_PAD = "0";
if (process.env.OPENCODE_MINT_COLLECT_PAD == null)
  process.env.OPENCODE_MINT_COLLECT_PAD = "0";
if (process.env.OPENCODE_MINT_TIMER_PAD == null)
  process.env.OPENCODE_MINT_TIMER_PAD = "1";
if (process.env.OPENCODE_TAGNAME_CAP == null)
  process.env.OPENCODE_TAGNAME_CAP = "0";
if (process.env.OPENCODE_BLOCK_MID_IFRAME == null)
  process.env.OPENCODE_BLOCK_MID_IFRAME = "1";
if (process.env.OPENCODE_DATE_FORCE_NEW == null)
  process.env.OPENCODE_DATE_FORCE_NEW = "0";
if (process.env.OPENCODE_DATE_NOW_CAP == null)
  process.env.OPENCODE_DATE_NOW_CAP = "12";
if (process.env.OPENCODE_DATE_NOW_THROTTLE_MS == null)
  process.env.OPENCODE_DATE_NOW_THROTTLE_MS = "0";
process.env.OPENCODE_MINT_FULL_HTML = "1";
process.env.OPENCODE_MINT_EARLY_F = "0";
process.env.OPENCODE_MINT_F_COUNT = "0";
process.env.OPENCODE_MINT_LAYOUT_EMIT = "0";
process.env.OPENCODE_MINT_SURFACE_PRIME = "0";

if (ARM === "late" || ARM === "snap3050") {
  // snap_offset_sweep: single @3050 once fullGate body=24 (best FG body class)
  process.env.OPENCODE_MINT_SNAP_OFFSETS = "3050";
  process.env.BOTGUARD_COLLECT_MS = "4000";
  process.env.OPENCODE_MINT_MULTI = "0";
  process.env.OPENCODE_MINT_ALL_CANDIDATES = "0";
} else if (ARM === "late_multi") {
  process.env.OPENCODE_MINT_SNAP_OFFSETS =
    "3000,3050,3080,3100,3120,3150,3200";
  process.env.BOTGUARD_COLLECT_MS = "4200";
  process.env.OPENCODE_MINT_MULTI = "1";
  process.env.OPENCODE_MINT_ALL_CANDIDATES = "1";
} else if (ARM === "blend") {
  process.env.OPENCODE_MINT_SNAP_OFFSETS =
    "100,120,140,160,180,200,300,500,2500,3050,3100";
  process.env.BOTGUARD_COLLECT_MS = "4000";
  process.env.OPENCODE_MINT_MULTI = "1";
  process.env.OPENCODE_MINT_ALL_CANDIDATES = "1";
} else if (ARM === "chrome140") {
  // single snap ~chrome first asyncSnap; historically fullGate body~18
  process.env.OPENCODE_MINT_SNAP_OFFSETS = "140";
  process.env.BOTGUARD_COLLECT_MS = "600";
  process.env.OPENCODE_MINT_MULTI = "0";
  process.env.OPENCODE_MINT_ALL_CANDIDATES = "0";
} else if (ARM === "s160" || ARM === "product") {
  // LIVE 2026-07-16 product default: single @160 COLLECT_PAD=1 → dual bothFull
  // layout_restore_live n20 fullN=1; dual_s160 n19 bothLayoutMid+bothFull
  process.env.OPENCODE_MINT_SNAP_OFFSETS = "160";
  process.env.BOTGUARD_COLLECT_MS = "800";
  process.env.OPENCODE_MINT_MULTI = "0";
  process.env.OPENCODE_MINT_ALL_CANDIDATES = "0";
  process.env.OPENCODE_MINT_FIRST_SNAP_ONLY = "1";
  process.env.OPENCODE_MINT_COLLECT_PAD = "1";
} else if (ARM === "hist") {
  // hist TL band: early dense multi, MI on mid+body≥17 fs 38–44
  process.env.OPENCODE_MINT_SNAP_OFFSETS =
    "100,120,140,160,180,200,220,250";
  process.env.BOTGUARD_COLLECT_MS = "800";
  process.env.OPENCODE_MINT_MULTI = "1";
  process.env.OPENCODE_MINT_ALL_CANDIDATES = "1";
} else if (ARM === "late_layout") {
  // chrome_body_ops: layout@~2500 host-collect@~3058 body~37
  process.env.OPENCODE_MINT_SNAP_OFFSETS = "3100";
  process.env.BOTGUARD_COLLECT_MS = "4200";
  process.env.OPENCODE_MINT_MULTI = "0";
  process.env.OPENCODE_MINT_ALL_CANDIDATES = "0";
  process.env.OPENCODE_MINT_COLLECT_PAD = "1";
  process.env.OPENCODE_MINT_LAYOUT_EMIT = "late";
  process.env.OPENCODE_MINT_LAYOUT_MS = "2510";
  process.env.OPENCODE_MINT_STREAMZ = "1";
} else if (ARM === "dense_pad") {
  // dense + COLLECT_PAD once (count parity without multi thrash pad)
  process.env.OPENCODE_MINT_SNAP_OFFSETS =
    "90,110,120,130,140,150,160,170,180,200,220,250,300";
  process.env.BOTGUARD_COLLECT_MS = "900";
  process.env.OPENCODE_MINT_MULTI = "1";
  process.env.OPENCODE_MINT_ALL_CANDIDATES = "1";
  process.env.OPENCODE_MINT_COLLECT_PAD = "1";
} else if (ARM === "tight") {
  // fewer snaps around chrome first asyncSnap — less canvas thrash, keep lm rate
  process.env.OPENCODE_MINT_SNAP_OFFSETS = "120,130,140,150,160,170,180,200";
  process.env.BOTGUARD_COLLECT_MS = "700";
  process.env.OPENCODE_MINT_MULTI = "1";
  process.env.OPENCODE_MINT_ALL_CANDIDATES = "1";
  process.env.OPENCODE_MINT_COLLECT_PAD = "0";
} else if (ARM === "late_pad") {
  // late_multi + COLLECT_PAD=1 (count parity on host-collect path)
  process.env.OPENCODE_MINT_SNAP_OFFSETS =
    "3000,3050,3080,3100,3120,3150,3200";
  process.env.BOTGUARD_COLLECT_MS = "4200";
  process.env.OPENCODE_MINT_MULTI = "1";
  process.env.OPENCODE_MINT_ALL_CANDIDATES = "1";
  process.env.OPENCODE_MINT_COLLECT_PAD = "1";
} else if (ARM === "early" || ARM === "early_sparse") {
  // ab_snap_midov early arm / layout_mid_breakthrough path:
  // layout+mid same token at fs=46 mid chrome body=14 (i=8).
  // Fewer snaps than dense 13× → less canvas thrash, mid less likely flip.
  process.env.OPENCODE_MINT_SNAP_OFFSETS =
    "100,120,140,160,180,220,300";
  process.env.BOTGUARD_COLLECT_MS = "800";
  process.env.OPENCODE_MINT_MULTI = "1";
  process.env.OPENCODE_MINT_ALL_CANDIDATES = "1";
  process.env.OPENCODE_MINT_COLLECT_PAD = "0";
} else if (ARM === "early_ultra") {
  // even sparser around chrome first asyncSnap ~138ms
  process.env.OPENCODE_MINT_SNAP_OFFSETS = "100,130,160,200";
  process.env.BOTGUARD_COLLECT_MS = "700";
  process.env.OPENCODE_MINT_MULTI = "1";
  process.env.OPENCODE_MINT_ALL_CANDIDATES = "1";
  process.env.OPENCODE_MINT_COLLECT_PAD = "0";
} else if (ARM === "reverse") {
  // chrome reverse band (protocolLoginZero REVERSE_BAND): two snaps only
  process.env.OPENCODE_MINT_SNAP_OFFSETS = "100,180";
  process.env.BOTGUARD_COLLECT_MS = "600";
  process.env.OPENCODE_MINT_MULTI = "1";
  process.env.OPENCODE_MINT_ALL_CANDIDATES = "1";
  process.env.OPENCODE_MINT_COLLECT_PAD = "0";
  process.env.OPENCODE_MINT_REVERSE_BAND = "1";
} else if (ARM === "early_lock" || ARM === "early_finish") {
  // Early multi-snap BUT early-finish ON (ALL_CANDIDATES=0) so chromeTight
  // mid can lock before later thrash snaps flip mid→0x30.
  // Hist: mid chrome often early snaps; late snaps thrash mid family.
  process.env.OPENCODE_MINT_SNAP_OFFSETS =
    "100,120,140,160,180,220,300";
  process.env.BOTGUARD_COLLECT_MS = "800";
  process.env.OPENCODE_MINT_MULTI = "1";
  process.env.OPENCODE_MINT_ALL_CANDIDATES = "0";
  process.env.OPENCODE_MINT_COLLECT_PAD = "0";
} else if (ARM === "chrome140_lock") {
  // single snap ~140 + early finish; hist fullGate body~18 path
  process.env.OPENCODE_MINT_SNAP_OFFSETS = "140";
  process.env.BOTGUARD_COLLECT_MS = "600";
  process.env.OPENCODE_MINT_MULTI = "0";
  process.env.OPENCODE_MINT_ALL_CANDIDATES = "0";
  process.env.OPENCODE_MINT_COLLECT_PAD = "0";
} else {
  // dense product — historically best fullGate rate
  process.env.OPENCODE_MINT_SNAP_OFFSETS =
    "90,110,120,130,140,150,160,170,180,200,220,250,300";
  process.env.BOTGUARD_COLLECT_MS = "900";
  process.env.OPENCODE_MINT_MULTI = "1";
  process.env.OPENCODE_MINT_ALL_CANDIDATES = "1";
}

applyPureCalcEnvDefaults();
// re-assert arm (defaults only fill nulls)
function reassertArm() {
  if (ARM === "late" || ARM === "snap3050") {
    process.env.OPENCODE_MINT_SNAP_OFFSETS = "3050";
    process.env.BOTGUARD_COLLECT_MS = "4000";
    process.env.OPENCODE_MINT_MULTI = "0";
    process.env.OPENCODE_MINT_ALL_CANDIDATES = "0";
  } else if (ARM === "late_multi") {
    process.env.OPENCODE_MINT_SNAP_OFFSETS =
      "3000,3050,3080,3100,3120,3150,3200";
    process.env.BOTGUARD_COLLECT_MS = "4200";
    process.env.OPENCODE_MINT_MULTI = "1";
    process.env.OPENCODE_MINT_ALL_CANDIDATES = "1";
  } else if (ARM === "blend") {
    process.env.OPENCODE_MINT_SNAP_OFFSETS =
      "100,120,140,160,180,200,300,500,2500,3050,3100";
    process.env.BOTGUARD_COLLECT_MS = "4000";
    process.env.OPENCODE_MINT_MULTI = "1";
    process.env.OPENCODE_MINT_ALL_CANDIDATES = "1";
  } else if (ARM === "chrome140") {
    process.env.OPENCODE_MINT_SNAP_OFFSETS = "140";
    process.env.BOTGUARD_COLLECT_MS = "600";
    process.env.OPENCODE_MINT_MULTI = "0";
    process.env.OPENCODE_MINT_ALL_CANDIDATES = "0";
  } else if (ARM === "s160" || ARM === "product") {
    process.env.OPENCODE_MINT_SNAP_OFFSETS = "160";
    process.env.BOTGUARD_COLLECT_MS = "800";
    process.env.OPENCODE_MINT_MULTI = "0";
    process.env.OPENCODE_MINT_ALL_CANDIDATES = "0";
    process.env.OPENCODE_MINT_FIRST_SNAP_ONLY = "1";
    process.env.OPENCODE_MINT_COLLECT_PAD = "1";
  } else if (ARM === "hist") {
    process.env.OPENCODE_MINT_SNAP_OFFSETS =
      "100,120,140,160,180,200,220,250";
    process.env.BOTGUARD_COLLECT_MS = "800";
    process.env.OPENCODE_MINT_MULTI = "1";
    process.env.OPENCODE_MINT_ALL_CANDIDATES = "1";
  } else if (ARM === "late_layout") {
    process.env.OPENCODE_MINT_SNAP_OFFSETS = "3100";
    process.env.BOTGUARD_COLLECT_MS = "4200";
    process.env.OPENCODE_MINT_MULTI = "0";
    process.env.OPENCODE_MINT_ALL_CANDIDATES = "0";
    process.env.OPENCODE_MINT_COLLECT_PAD = "1";
    process.env.OPENCODE_MINT_LAYOUT_EMIT = "late";
    process.env.OPENCODE_MINT_LAYOUT_MS = "2510";
    process.env.OPENCODE_MINT_STREAMZ = "1";
  } else if (ARM === "dense_pad") {
    process.env.OPENCODE_MINT_SNAP_OFFSETS =
      "90,110,120,130,140,150,160,170,180,200,220,250,300";
    process.env.BOTGUARD_COLLECT_MS = "900";
    process.env.OPENCODE_MINT_MULTI = "1";
    process.env.OPENCODE_MINT_ALL_CANDIDATES = "1";
    process.env.OPENCODE_MINT_COLLECT_PAD = "1";
  } else if (ARM === "tight") {
    process.env.OPENCODE_MINT_SNAP_OFFSETS =
      "120,130,140,150,160,170,180,200";
    process.env.BOTGUARD_COLLECT_MS = "700";
    process.env.OPENCODE_MINT_MULTI = "1";
    process.env.OPENCODE_MINT_ALL_CANDIDATES = "1";
    process.env.OPENCODE_MINT_COLLECT_PAD = "0";
  } else if (ARM === "late_pad") {
    process.env.OPENCODE_MINT_SNAP_OFFSETS =
      "3000,3050,3080,3100,3120,3150,3200";
    process.env.BOTGUARD_COLLECT_MS = "4200";
    process.env.OPENCODE_MINT_MULTI = "1";
    process.env.OPENCODE_MINT_ALL_CANDIDATES = "1";
    process.env.OPENCODE_MINT_COLLECT_PAD = "1";
  } else if (ARM === "early" || ARM === "early_sparse") {
    process.env.OPENCODE_MINT_SNAP_OFFSETS =
      "100,120,140,160,180,220,300";
    process.env.BOTGUARD_COLLECT_MS = "800";
    process.env.OPENCODE_MINT_MULTI = "1";
    process.env.OPENCODE_MINT_ALL_CANDIDATES = "1";
    process.env.OPENCODE_MINT_COLLECT_PAD = "0";
  } else if (ARM === "early_ultra") {
    process.env.OPENCODE_MINT_SNAP_OFFSETS = "100,130,160,200";
    process.env.BOTGUARD_COLLECT_MS = "700";
    process.env.OPENCODE_MINT_MULTI = "1";
    process.env.OPENCODE_MINT_ALL_CANDIDATES = "1";
    process.env.OPENCODE_MINT_COLLECT_PAD = "0";
  } else if (ARM === "reverse") {
    process.env.OPENCODE_MINT_SNAP_OFFSETS = "100,180";
    process.env.BOTGUARD_COLLECT_MS = "600";
    process.env.OPENCODE_MINT_MULTI = "1";
    process.env.OPENCODE_MINT_ALL_CANDIDATES = "1";
    process.env.OPENCODE_MINT_COLLECT_PAD = "0";
    process.env.OPENCODE_MINT_REVERSE_BAND = "1";
  } else if (ARM === "early_lock" || ARM === "early_finish") {
    process.env.OPENCODE_MINT_SNAP_OFFSETS =
      "100,120,140,160,180,220,300";
    process.env.BOTGUARD_COLLECT_MS = "800";
    process.env.OPENCODE_MINT_MULTI = "1";
    process.env.OPENCODE_MINT_ALL_CANDIDATES = "0";
    process.env.OPENCODE_MINT_COLLECT_PAD = "0";
  } else if (ARM === "chrome140_lock") {
    process.env.OPENCODE_MINT_SNAP_OFFSETS = "140";
    process.env.BOTGUARD_COLLECT_MS = "600";
    process.env.OPENCODE_MINT_MULTI = "0";
    process.env.OPENCODE_MINT_ALL_CANDIDATES = "0";
    process.env.OPENCODE_MINT_COLLECT_PAD = "0";
  } else if (ARM === "s160" || ARM === "product") {
    // must reassert — else falls through to dense multi and knobs lie
    process.env.OPENCODE_MINT_SNAP_OFFSETS = "160";
    process.env.BOTGUARD_COLLECT_MS = "800";
    process.env.OPENCODE_MINT_MULTI = "0";
    process.env.OPENCODE_MINT_ALL_CANDIDATES = "0";
    process.env.OPENCODE_MINT_FIRST_SNAP_ONLY = "1";
    process.env.OPENCODE_MINT_COLLECT_PAD = "1";
  } else {
    process.env.OPENCODE_MINT_SNAP_OFFSETS =
      "90,110,120,130,140,150,160,170,180,200,220,250,300";
    process.env.BOTGUARD_COLLECT_MS = "900";
    process.env.OPENCODE_MINT_MULTI = "1";
    process.env.OPENCODE_MINT_ALL_CANDIDATES = "1";
  }
}
reassertArm();

async function open() {
  const jar = new CookieJar();
  const f = (url, opts) => jarFetch(jar, url, { ...opts, retries: 1 });
  const auth =
    OPENAUTH.authorizeBase + "jt" + Math.random().toString(36).slice(2);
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
    wiz: extractWizContext(html, pageUrl),
    pack: extractBotguardPack(html),
  };
}

async function mi(jar, tok, wiz, pageUrl, email) {
  const p = buildMi613eParams({ email, bgToken: tok, wiz });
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
  return assertMiAcceptsToken(await res.text());
}

function isFull(d) {
  return !!(
    d.chromeFieldLayout &&
    d.prevInBand &&
    d.bodyInBand &&
    d.midEqChromePrefix
  );
}
function isLm(d) {
  return !!(d.chromeFieldLayout && d.midEqChromePrefix);
}

const runs = [];
let anyTL = false;
let joint = false;
let fullN = 0;
let lmN = 0;
let layoutN = 0;
let midN = 0;
let layoutMidN = 0;
let layoutBody16N = 0;
let nearN = 0;
let bothSplitN = 0; // layout cand AND mid cand in same mint, different tokens
const fullHits = [];
const jointHits = [];
const tlHits = [];
const lmHits = [];
let maxFs = 0;

for (let i = 0; i < N; i++) {
  reassertArm();
  const email = accs[i % accs.length].email;
  const row = { i, email, arm: ARM };
  try {
    const sess = await open();
    const cookie =
      sess.jar.header(sess.pageUrl) ||
      sess.jar.header("https://accounts.google.com/") ||
      "";
    const mint = await mintPureCalcToken({
      email,
      html: sess.html,
      pageUrl: sess.pageUrl,
      cookie,
      jar: sess.jar,
      program: sess.pack.program,
      interpreter: sess.pack.interpreter,
      invm: false,
      expand: false,
    });
    if (!mint.bang) {
      row.err = "no bang";
      runs.push(row);
      continue;
    }

    const cands = [];
    const seen = new Set();
    for (const t of [mint.token, ...(mint.tokenCandidates || [])]) {
      if (t?.startsWith("!") && !seen.has(t)) {
        seen.add(t);
        cands.push(t);
      }
    }
    // Decode ALL candidates — multi-snap can bury fullGate under thrash
    // if we only look at scoreBgToken rank without fullGate re-sort.
    const decoded = cands.map((token) => {
      const d = decodeBangToken(token);
      return {
        token,
        d,
        full: isFull(d),
        lm: isLm(d),
        score: 0,
      };
    });
    decoded.sort((a, b) => {
      if (a.full !== b.full) return a.full ? -1 : 1;
      if (a.lm !== b.lm) return a.lm ? -1 : 1;
      const ab = a.d.r52?.bodyLen ?? 0;
      const bb = b.d.r52?.bodyLen ?? 0;
      if (a.full && b.full) return Math.abs(ab - 30) - Math.abs(bb - 30);
      if (a.lm && b.lm) {
        // prefer body ≥16 then closer to 30
        const as = ab >= 16 ? 1000 - Math.abs(ab - 30) : ab;
        const bs = bb >= 16 ? 1000 - Math.abs(bb - 30) : bb;
        if (as !== bs) return bs - as;
      }
      const afs = Math.abs((a.d.fieldStart ?? 0) - 48);
      const bfs = Math.abs((b.d.fieldStart ?? 0) - 48);
      if (afs !== bfs) return afs - bfs;
      // mid chrome over mid-broken
      if (!!a.d.midEqChromePrefix !== !!b.d.midEqChromePrefix)
        return a.d.midEqChromePrefix ? -1 : 1;
      return 0;
    });
    const ranked = decoded;

    const d0 = ranked[0].d;
    if (d0.fieldStart != null) maxFs = Math.max(maxFs, d0.fieldStart);
    const anyFullCand = ranked.some((x) => x.full);
    const anyLmCand = ranked.some((x) => x.lm);
    const anyLayoutCand = ranked.some((x) => x.d.chromeFieldLayout);
    const anyMidCand = ranked.some((x) => x.d.midEqChromePrefix);
    const bestLm = ranked.find((x) => x.lm);
    // co-occurrence stats across ALL candidates (not rank-primary only)
    if (anyLayoutCand) layoutN++;
    if (anyMidCand) midN++;
    if (anyLayoutCand && anyMidCand && !anyLmCand) bothSplitN++;
    if (anyLmCand) {
      layoutMidN++;
      const bl = bestLm?.d?.r52?.bodyLen ?? 0;
      if (bl >= 16) layoutBody16N++;
      lmHits.push({
        i,
        fs: bestLm.d.fieldStart,
        prev: bestLm.d.r52?.prev,
        body: bl,
        mid8: bestLm.d.mid5_48?.slice(0, 16),
        full: bestLm.full,
      });
      writeFileSync(
        S + "/layout_mid_hit.json",
        JSON.stringify(
          {
            i,
            email,
            arm: ARM,
            fs: bestLm.d.fieldStart,
            prev: bestLm.d.r52?.prev,
            body: bl,
            mid8: bestLm.d.mid5_48?.slice(0, 16),
            full: bestLm.full,
            token: bestLm.token,
          },
          null,
          2
        )
      );
      console.log(
        "LAYOUT_MID_HIT",
        JSON.stringify({
          i,
          fs: bestLm.d.fieldStart,
          prev: bestLm.d.r52?.prev,
          body: bl,
          full: bestLm.full,
          mid8: bestLm.d.mid5_48?.slice(0, 16),
        })
      );
    }
    const anyNear = ranked.some(
      (x) =>
        x.d.midEqChromePrefix &&
        (x.d.fieldStart ?? 0) >= 44 &&
        (x.d.fieldStart ?? 0) < 46 &&
        (x.d.r52?.bodyLen ?? 0) >= 16
    );
    if (anyNear) nearN++;
    // Best chrome-mid candidate (may not be primary when layout ranks higher)
    const bestMid = ranked.find((x) => x.d.midEqChromePrefix);
    const bestLayout = ranked.find((x) => x.d.chromeFieldLayout);
    row.primary = {
      fs: d0.fieldStart,
      prev: d0.r52?.prev,
      body: d0.r52?.bodyLen,
      mid: d0.midEqChromePrefix,
      layout: d0.chromeFieldLayout,
      full: isFull(d0),
      lm: isLm(d0),
      bodyHead: d0.r52?.bodyHead,
      mid8: d0.mid5_48?.slice(0, 16),
      candN: ranked.length,
      anyFullCand,
      anyLmCand,
      anyLayoutCand,
      anyMidCand,
      anyNear,
      bestLmBody: bestLm?.d?.r52?.bodyLen ?? null,
      bestMid8: bestMid?.d?.mid5_48?.slice(0, 16) ?? null,
      bestMidFs: bestMid?.d?.fieldStart ?? null,
      bestLayoutMid8: bestLayout?.d?.mid5_48?.slice(0, 16) ?? null,
      bestLayoutFs: bestLayout?.d?.fieldStart ?? null,
    };

    // MI: every fullGate cand first (joint), then lm body≥16, then hist band,
    // then top-2 always. Prefer scanning ALL fullGate before thrash top.
    row.mi = [];
    let miTried = 0;
    const miOrder = [];
    for (const c of ranked) {
      if (c.full) miOrder.push(c);
    }
    for (const c of ranked) {
      if (!c.full && c.lm && (c.d.r52?.bodyLen ?? 0) >= 16) miOrder.push(c);
    }
    for (const c of ranked) {
      const bl = c.d.r52?.bodyLen ?? 0;
      const fs = c.d.fieldStart ?? 0;
      const histBand =
        !!c.d.midEqChromePrefix &&
        bl >= 17 &&
        bl <= 48 &&
        fs >= 38 &&
        fs <= 44;
      if (!c.full && !(c.lm && bl >= 16) && histBand) miOrder.push(c);
    }
    // top-2 always for rare TL
    for (let ti = 0; ti < Math.min(2, ranked.length); ti++) {
      if (!miOrder.includes(ranked[ti])) miOrder.push(ranked[ti]);
    }
    for (const c of miOrder) {
      if (miTried >= 8) break;
      const d = c.d;
      miTried++;
      const acc = await mi(sess.jar, c.token, sess.wiz, sess.pageUrl, email);
      const hit = {
        fs: d.fieldStart,
        prev: d.r52?.prev,
        body: d.r52?.bodyLen,
        full: isFull(d),
        lm: isLm(d),
        mid: d.midEqChromePrefix,
        mid8: d.mid5_48?.slice(0, 16),
        bodyHead: d.r52?.bodyHead,
        chromeFieldLayout: d.chromeFieldLayout,
        prevInBand: d.prevInBand,
        bodyInBand: d.bodyInBand,
        overshoot: d.overshoot,
        TL: !!acc?.TL,
        uicd: !!acc?.uicd,
        tlValue: acc?.tlValue || null,
      };
      row.mi.push(hit);

      if (hit.full) {
        fullN++;
        fullHits.push({ i, email, arm: ARM, ...hit, token: c.token });
        writeFileSync(
          S + "/fullGate_hit.json",
          JSON.stringify(
            { i, email, arm: ARM, ...hit, token: c.token, parallel: false },
            null,
            2
          )
        );
      }
      if (hit.lm && !hit.full) lmN++;

      if (hit.TL) {
        anyTL = true;
        tlHits.push({ i, email, arm: ARM, ...hit, token: c.token });
        writeFileSync(
          S + "/joint_or_tl_hit.json",
          JSON.stringify(
            {
              i,
              email,
              arm: ARM,
              ...hit,
              token: c.token,
              parallel: false,
              chromium: false,
            },
            null,
            2
          )
        );
      }

      // JOINT success
      if (hit.full && hit.TL) {
        joint = true;
        jointHits.push({ i, email, arm: ARM, ...hit, token: c.token });
        writeFileSync(
          S + "/joint_fullgate_tl.json",
          JSON.stringify(
            {
              i,
              email,
              arm: ARM,
              ...hit,
              token: c.token,
              parallel: false,
              chromium: false,
              note: "JOINT: fullGate + MI TL same single-session purecalc mint",
            },
            null,
            2
          )
        );
      }
    }

    console.log(
      JSON.stringify({
        i,
        arm: ARM,
        fs: row.primary.fs,
        prev: row.primary.prev,
        body: row.primary.body,
        full: row.primary.full,
        lm: row.primary.lm,
        mid: row.primary.mid,
        anyFullCand: row.primary.anyFullCand,
        anyLmCand: row.primary.anyLmCand,
        anyLayoutCand: row.primary.anyLayoutCand,
        anyMidCand: row.primary.anyMidCand,
        anyNear: row.primary.anyNear,
        bestLmBody: row.primary.bestLmBody,
        bestMid8: row.primary.bestMid8,
        bestLayoutMid8: row.primary.bestLayoutMid8,
        bestLayoutFs: row.primary.bestLayoutFs,
        TL: row.mi.some((x) => x.TL),
        joint: row.mi.some((x) => x.full && x.TL),
        miN: row.mi.length,
        candN: row.primary.candN,
        cumLmN: layoutMidN,
        cumFullN: fullN,
        cumMidN: midN,
      })
    );
  } catch (e) {
    row.err = e.message || String(e);
    console.error("err", i, row.err);
  }
  runs.push(row);
  if (joint) break;
}

const knobs = {
  ARM,
  SNAP: process.env.OPENCODE_MINT_SNAP_OFFSETS,
  COLLECT: process.env.BOTGUARD_COLLECT_MS,
  TIMER_PAD: process.env.OPENCODE_MINT_TIMER_PAD,
  COLLECT_PAD: process.env.OPENCODE_MINT_COLLECT_PAD,
  ST0_RIC: "0",
  PARALLEL: "1",
};

const out = {
  mode: "joint fullGate+TL single-session hunt",
  parallel: false,
  chromium: false,
  knobs,
  n: runs.length,
  ms: Date.now() - t0,
  joint,
  anyTL,
  fullN,
  lmN,
  layoutN,
  midN,
  layoutMidN,
  layoutBody16N,
  nearN,
  bothSplitN,
  maxFs,
  jointHits: jointHits.map(({ token, ...h }) => ({
    ...h,
    tokenHead: token?.slice(0, 40),
  })),
  fullHits: fullHits.map(({ token, ...h }) => ({
    ...h,
    tokenHead: token?.slice(0, 40),
  })),
  tlHits: tlHits.map(({ token, ...h }) => ({
    ...h,
    tokenHead: token?.slice(0, 40),
  })),
  lmHits: lmHits.slice(0, 20),
};
writeFileSync(S + `/joint_hunt_${ARM}.json`, JSON.stringify(out, null, 2));
console.log(
  JSON.stringify({
    DONE: true,
    arm: ARM,
    n: runs.length,
    joint,
    anyTL,
    fullN,
    layoutN,
    midN,
    layoutMidN,
    layoutBody16N,
    nearN,
    bothSplitN,
    maxFs,
    ms: Date.now() - t0,
  })
);

// Merge into purecalc_mint_mi: keep prior TL if this run has no TL
let prior = null;
try {
  prior = JSON.parse(readFileSync(S + "/purecalc_mint_mi.json", "utf8"));
} catch {
  /* ignore */
}

const chrome = JSON.parse(
  readFileSync("research/zero_probe/chrome_tl_r52_struct.json", "utf8")
);

if (joint || fullN > 0 || anyTL) {
  const honest = {
    mode: "single-session purecalc mint→MI",
    parallel: false,
    chromium: false,
    knobs,
    n: runs.length,
    ms: Date.now() - t0,
    anyTL: anyTL || !!(prior?.anyTL),
    anyFullGate: fullN > 0 || !!(prior?.anyFullGate),
    joint,
    fullN: fullN || prior?.fullN || 0,
    lmN,
    maxFs,
    jointHits: jointHits.map((h) => ({
      i: h.i,
      email: h.email,
      fs: h.fs,
      prev: h.prev,
      body: h.body,
      mid8: h.mid8,
      bodyHead: h.bodyHead,
      chromeFieldLayout: true,
      TL: true,
      tlValue: h.tlValue,
      token: h.token,
      note: "JOINT fullGate+TL same token",
    })),
    fullHits: (
      fullHits.length
        ? fullHits
        : prior?.fullHits || []
    ).map((h) => ({
      i: h.i,
      email: h.email,
      fs: h.fs,
      prev: h.prev,
      body: h.body,
      mid8: h.mid8,
      bodyHead: h.bodyHead,
      TL: !!h.TL,
      uicd: h.uicd !== false && !h.TL,
      token: h.token,
    })),
    tlHits: (
      tlHits.length
        ? tlHits
        : prior?.tlHits || []
    ).map((h) => ({
      i: h.i,
      email: h.email,
      fs: h.fs,
      prev: h.prev,
      body: h.body,
      full: !!h.full,
      mid8: h.mid8,
      bodyHead: h.bodyHead,
      chromeFieldLayout: !!h.chromeFieldLayout,
      TL: true,
      tlValue: h.tlValue,
      token: h.token,
    })),
    note: joint
      ? "JOINT SUCCESS: fullGate + MI TL same single-session purecalc mint. parallel=false."
      : "Honest single-session. fullGate and/or TL present; joint still open unless joint=true.",
  };
  writeFileSync(S + "/purecalc_mint_mi.json", JSON.stringify(honest, null, 2));
  writeFileSync(
    S + "/purecalc_mint_mi_honest.json",
    JSON.stringify(honest, null, 2)
  );

  const tl = honest.tlHits[0] || null;
  const fg = honest.fullHits[0] || null;
  const jh = honest.jointHits[0] || null;
  writeFileSync(
    S + "/token_struct_compare.json",
    JSON.stringify(
      {
        chromeTL: {
          fieldStart: chrome.r52at - 4 - chrome.prev,
          prev: chrome.prev,
          bodyLen: (chrome.body || "").length / 2,
          body: chrome.body,
          TL: true,
        },
        purecalcJoint: jh
          ? {
              fs: jh.fs,
              prev: jh.prev,
              body: jh.body,
              mid8: jh.mid8,
              bodyHead: jh.bodyHead,
              chromeFieldLayout: true,
              TL: true,
              parallel: false,
            }
          : null,
        purecalcSingleSessionTL: tl
          ? {
              fs: tl.fs,
              prev: tl.prev,
              body: tl.body,
              mid8: tl.mid8,
              chromeFieldLayout: !!tl.chromeFieldLayout,
              TL: true,
              parallel: false,
            }
          : null,
        purecalcFullGate: fg
          ? {
              fs: fg.fs,
              prev: fg.prev,
              body: fg.body,
              mid8: fg.mid8,
              chromeFieldLayout: true,
              TL: !!fg.TL,
              uicd: !fg.TL,
            }
          : null,
        residualOpen: joint
          ? []
          : [
              "JOINT residual: fullGate + MI TL same token",
              "bodyHex content residual on fullGate class",
            ],
        equal: {
          midPrefix: true,
          bodyHex: false,
          framingFullGate: !!fg,
          fullGateTL: joint,
          singleSessionTL: !!(tl || jh),
          chromeFieldLayoutOnTL: !!(jh || (tl && tl.chromeFieldLayout)),
        },
      },
      null,
      2
    )
  );
}

console.log(
  "DONE",
  JSON.stringify({
    arm: ARM,
    n: runs.length,
    joint,
    anyTL,
    fullN,
    lmN,
    maxFs,
    fullBodies: fullHits.map((h) => h.body),
    ms: Date.now() - t0,
  })
);
process.exit(joint ? 0 : 2);
