/**
 * Hunt purecalc prev overshoot: find knobs that push fieldStart into [46,56].
 * Writes {SCRATCH}/prev_overshoot_hunt.json
 */
import { writeFileSync, readFileSync, mkdirSync } from "node:fs";
import {
  CookieJar,
  resolveProxy,
  installProxy,
  jarFetch,
  absUrl,
  ensureNetworkDispatcher,
} from "../src/httpJar.js";
import { extractBotguardPack } from "../src/botguardMint.js";
import { mintPureCalcToken } from "../src/bgPureCalcMint.js";
import { decodeBangToken } from "../src/bgTokenCodec.js";
import { OPENAUTH } from "../src/env.js";
import { parseAccounts } from "../src/accountParser.js";

const S =
  process.env.OPENCODE_SCRATCH ||
  "C:/Users/93715/AppData/Local/Temp/grok-goal-b9b0100aac1e/implementer";
mkdirSync(S, { recursive: true });
const accs = parseAccounts(readFileSync("测试账号.txt", "utf8"));
installProxy(resolveProxy());
await ensureNetworkDispatcher();

const ARMS = [
  {
    name: "snap140_pad0_t1",
    env: {
      OPENCODE_MINT_SNAP_OFFSETS: "140",
      BOTGUARD_COLLECT_MS: "800",
      OPENCODE_MINT_MULTI: "0",
      OPENCODE_MINT_ALL_CANDIDATES: "0",
      OPENCODE_MINT_COLLECT_PAD: "0",
      OPENCODE_MINT_TIMER_PAD: "1",
      OPENCODE_ST0_RIC: "0",
      OPENCODE_MINT_FIRST_SNAP_ONLY: "1",
    },
  },
  {
    name: "snap200_pad0_t1",
    env: {
      OPENCODE_MINT_SNAP_OFFSETS: "200",
      BOTGUARD_COLLECT_MS: "900",
      OPENCODE_MINT_MULTI: "0",
      OPENCODE_MINT_ALL_CANDIDATES: "0",
      OPENCODE_MINT_COLLECT_PAD: "0",
      OPENCODE_MINT_TIMER_PAD: "1",
      OPENCODE_ST0_RIC: "0",
      OPENCODE_MINT_FIRST_SNAP_ONLY: "1",
    },
  },
  {
    name: "snap140_pad1_t1",
    env: {
      OPENCODE_MINT_SNAP_OFFSETS: "140",
      BOTGUARD_COLLECT_MS: "800",
      OPENCODE_MINT_MULTI: "0",
      OPENCODE_MINT_ALL_CANDIDATES: "0",
      OPENCODE_MINT_COLLECT_PAD: "1",
      OPENCODE_MINT_COLLECT_PAD_FULL: "0",
      OPENCODE_MINT_TIMER_PAD: "1",
      OPENCODE_ST0_RIC: "0",
      OPENCODE_MINT_FIRST_SNAP_ONLY: "1",
    },
  },
  {
    name: "snap140_pad1_st0ric",
    env: {
      OPENCODE_MINT_SNAP_OFFSETS: "140",
      BOTGUARD_COLLECT_MS: "800",
      OPENCODE_MINT_MULTI: "0",
      OPENCODE_MINT_ALL_CANDIDATES: "0",
      OPENCODE_MINT_COLLECT_PAD: "1",
      OPENCODE_MINT_TIMER_PAD: "1",
      OPENCODE_ST0_RIC: "1",
      OPENCODE_MINT_FIRST_SNAP_ONLY: "1",
    },
  },
  {
    name: "snap120_180_pad1",
    env: {
      OPENCODE_MINT_SNAP_OFFSETS: "120,180",
      BOTGUARD_COLLECT_MS: "700",
      OPENCODE_MINT_MULTI: "1",
      OPENCODE_MINT_ALL_CANDIDATES: "1",
      OPENCODE_MINT_COLLECT_PAD: "1",
      OPENCODE_MINT_TIMER_PAD: "1",
      OPENCODE_ST0_RIC: "0",
      OPENCODE_MINT_FIRST_SNAP_ONLY: "0",
    },
  },
  {
    name: "joint8_pad1_firstsnap",
    env: {
      OPENCODE_MINT_SNAP_OFFSETS: "100,120,140,160,180,200,220,250",
      BOTGUARD_COLLECT_MS: "800",
      OPENCODE_MINT_MULTI: "1",
      OPENCODE_MINT_ALL_CANDIDATES: "1",
      OPENCODE_MINT_COLLECT_PAD: "1",
      OPENCODE_MINT_TIMER_PAD: "1",
      OPENCODE_ST0_RIC: "0",
      OPENCODE_MINT_FIRST_SNAP_ONLY: "1",
    },
  },
  {
    name: "joint8_pad1_cap2_firstsnap",
    env: {
      OPENCODE_MINT_SNAP_OFFSETS: "100,120,140,160,180,200,220,250",
      BOTGUARD_COLLECT_MS: "800",
      OPENCODE_MINT_MULTI: "1",
      OPENCODE_MINT_ALL_CANDIDATES: "1",
      OPENCODE_MINT_COLLECT_PAD: "1",
      OPENCODE_MINT_TIMER_PAD: "1",
      OPENCODE_ST0_RIC: "0",
      OPENCODE_MINT_FIRST_SNAP_ONLY: "1",
      OPENCODE_SURFACE_CREATE_CAP: "2",
    },
  },
  {
    name: "snap300_pad1",
    env: {
      OPENCODE_MINT_SNAP_OFFSETS: "300",
      BOTGUARD_COLLECT_MS: "1000",
      OPENCODE_MINT_MULTI: "0",
      OPENCODE_MINT_ALL_CANDIDATES: "0",
      OPENCODE_MINT_COLLECT_PAD: "1",
      OPENCODE_MINT_TIMER_PAD: "1",
      OPENCODE_ST0_RIC: "0",
      OPENCODE_MINT_FIRST_SNAP_ONLY: "1",
    },
  },
];

const N = Number(process.env.OPENCODE_MINT_N || 6);
const base = {
  OPENCODE_MINT_HOST_PAD: "0",
  OPENCODE_HOST_READ_CAP: "0",
  OPENCODE_HOST_COLLECT_ONCE: "0",
  OPENCODE_TAGNAME_CAP: "0",
  OPENCODE_BLOCK_MID_IFRAME: "1",
  OPENCODE_DATE_NOW_CAP: "12",
  OPENCODE_DATE_NOW_THROTTLE_MS: "0",
  OPENCODE_DATE_FORCE_NEW: "0",
  OPENCODE_MINT_FULL_HTML: "1",
  OPENCODE_MINT_LAYOUT_EMIT: "0",
  OPENCODE_ENV_VECTOR: "1",
  OPENCODE_MINT_PARALLEL: "1",
};

async function open() {
  const jar = new CookieJar();
  const f = (url, opts) => jarFetch(jar, url, { ...opts, retries: 1 });
  const auth =
    OPENAUTH.authorizeBase + "ph" + Math.random().toString(36).slice(2);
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
  };
}

function applyEnv(map) {
  for (const [k, v] of Object.entries({ ...base, ...map })) {
    if (v == null) delete process.env[k];
    else process.env[k] = String(v);
  }
}

const results = [];
for (const arm of ARMS) {
  applyEnv(arm.env);
  const rows = [];
  let maxFs = -1;
  let minPrev = 999;
  let lmN = 0;
  let bangN = 0;
  for (let i = 0; i < N; i++) {
    const email = accs[i % accs.length].email;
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
        rows.push({ i, err: "no bang", meta: mint.meta?.err });
        continue;
      }
      bangN++;
      const cands = [mint.token, ...(mint.tokenCandidates || [])].filter((t) =>
        t?.startsWith("!")
      );
      let best = null;
      for (const t of cands) {
        const d = decodeBangToken(t);
        const row = {
          fs: d.fieldStart,
          prev: d.r52?.prev,
          body: d.r52?.bodyLen,
          ov: d.r52?.overshoot,
          layout: !!d.chromeFieldLayout,
          mid: !!d.midEqChromePrefix,
        };
        if (!best || (row.fs ?? -99) > (best.fs ?? -99)) best = row;
      }
      if (best) {
        rows.push({ i, ...best });
        if ((best.fs ?? -1) > maxFs) maxFs = best.fs;
        if (best.prev != null && best.prev < minPrev) minPrev = best.prev;
        if (best.layout && best.mid) lmN++;
      }
      console.log(
        JSON.stringify({ arm: arm.name, i, ...best, nCands: cands.length })
      );
    } catch (e) {
      rows.push({ i, err: e.message });
      console.log(JSON.stringify({ arm: arm.name, i, err: e.message }));
    }
  }
  const summary = {
    arm: arm.name,
    n: N,
    bangN,
    maxFs,
    minPrev: minPrev === 999 ? null : minPrev,
    lmN,
    env: arm.env,
    rows,
  };
  results.push(summary);
  console.log(
    "ARM_DONE",
    JSON.stringify({
      arm: arm.name,
      maxFs,
      minPrev: summary.minPrev,
      lmN,
      bangN,
    })
  );
}

const bestArm = [...results].sort(
  (a, b) => (b.maxFs ?? -1) - (a.maxFs ?? -1) || b.lmN - a.lmN
)[0];
const out = {
  mode: "prev overshoot hunt",
  nPerArm: N,
  bestArm: bestArm?.arm,
  bestMaxFs: bestArm?.maxFs,
  bestLmN: bestArm?.lmN,
  results: results.map((r) => ({
    arm: r.arm,
    maxFs: r.maxFs,
    minPrev: r.minPrev,
    lmN: r.lmN,
    bangN: r.bangN,
  })),
  full: results,
  ts: Date.now(),
};
writeFileSync(S + "/prev_overshoot_hunt.json", JSON.stringify(out, null, 2));
console.log("DONE", JSON.stringify(out.results));
console.log("BEST", bestArm?.arm, "maxFs", bestArm?.maxFs, "lmN", bestArm?.lmN);
