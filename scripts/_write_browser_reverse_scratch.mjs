import { writeFileSync } from "node:fs";

const S =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-9fa9d0f211cd/implementer";

const chromeLive = {
  source: "chrome-devtools evaluate_script clean mint",
  programHead: "oOaDyqrPhVQluoH041dKLARJNTxgw6VACi34oR8U",
  programLen: 37115,
  bang: true,
  tokLen: 1665,
  hasAAAA: true,
  r52: { at: 95, next: 0, prev: 40, headHex: "d3d0a5d0b4cd0006" },
  hits: {
    createElement: 7,
    Math_random: 6,
    Date_now: 3,
    getElementById: 3,
    devicePixelRatio: 1,
    "getContext:webgl": 1,
    "getContext:experimental-webgl": 1,
    "perf.getEntriesByType:navigation": 1,
    outerWidth: 1,
    outerHeight: 1,
    innerWidth: 1,
    innerHeight: 1,
    "performance.now": 0,
    "crypto.getRandomValues": 0,
  },
  createTags: {
    iframe: 2,
    canvas: 1,
    span: 1,
    a: 1,
    audio: 1,
    video: 1,
  },
  outer: [1540, 1054, 1525, 904],
  screen: [2560, 1440, 2560, 1392],
  webdriver: true,
  navigationEntry: {
    type: "reload",
    duration: 18407.5,
    transferSize: 177321,
    decodedBodySize: 1252071,
    nextHopProtocol: "h2",
    redirectCount: 0,
  },
};

const jsdom = {
  source: "scripts/_browser_reverse_hits_ab.mjs",
  TL: false,
  uicd: true,
  hits: {
    createElement: 9,
    Math_random: 9,
    Date_now: 8,
    getElementById: 3,
    devicePixelRatio: 1,
    "getContext:webgl": 1,
    "getContext:experimental-webgl": 1,
    "perf.getEntriesByType": 1,
    outerWidth: 1,
    outerHeight: 1,
    innerWidth: 1,
    innerHeight: 1,
    "performance.now": 1,
    "crypto.getRandomValues": 0,
  },
  createTags: {
    iframe: 3,
    img: 1,
    canvas: 1,
    span: 1,
    a: 1,
    audio: 1,
    video: 1,
  },
};

const pathC = {
  source: "path_c_token_bin.json",
  chrome: {
    TL: true,
    dateNow: 8,
    perfNow: 0,
    grv: 0,
    bytes: 1218,
    r52: { prev: 28, next: 35 },
    head: "4744a54420",
    bodyPrefix: "6801077e004c",
  },
  jsdom: {
    TL: false,
    uicd: true,
    dateNow: 8,
    perfNow: 1,
    grv: 0,
    bytes: 1229,
    r52: { prev: 87, next: 238 },
    head: "4340a54024",
    bodyPrefix: "6801077e004c",
  },
  sharedMid: true,
  bodyDiffFirst: 6,
  headXor: "0404000404",
  tokenByteDelta: 11,
};

const causal = {
  surface_closed: [
    "midHex shared (program identity)",
    "GL getParameter UNMASKED_RENDERER match",
    "grv=0 both (Math.random host, not GRV)",
    "getElementById 3=3",
    "dimension reads 1 each",
    "webgl dual context path match",
  ],
  open_deltas_from_live_reverse: [
    {
      name: "createElement tags",
      chrome_live: "iframe×2 no img",
      jsdom: "iframe×3 + img×1 (generate_204)",
      note: "jsdom emits extra iframe + img beacon during mint",
    },
    {
      name: "Date.now count",
      chrome_live_clean: 3,
      path_c_chrome_puppeteer: 8,
      jsdom: 8,
      note: "path_c chrome matches jsdom at 8 and still TL vs uicd — count alone not decisive",
    },
    {
      name: "Math.random count",
      chrome_live: 6,
      jsdom: 9,
      note: "jsdom burns more PRNG draws — possible host trap or extra code path",
    },
    {
      name: "performance.now",
      chrome: 0,
      jsdom: 1,
      note: "single extra perf.now on jsdom",
    },
    {
      name: "0x52 body after shared 6801077e004c",
      chrome: "digest A",
      jsdom: "digest B",
      note: "bodyDiff.first=6; residual host attestation payload",
    },
    {
      name: "token head size-like bytes",
      chrome: "4744a54420",
      jsdom: "4340a54024",
      xor: "0404000404",
      note: "structured 4-byte-ish offset pattern, not pure noise",
    },
    {
      name: "r52 length fields",
      chrome_path_c: "prev=28 next=35",
      jsdom_path_c: "prev=87 next=238",
      note: "jsdom 0x52 block larger / different branch payload",
    },
  ],
  no_blind_patch: true,
  next_reverse: [
    "chrome-devtools: hook createElement tag list + img src during cold mint with same outer as path_c",
    "compare getEntriesByType(navigation) payload chrome vs jsdom",
    "isolate whether Math.random×3 extra correlates with img/iframe branch",
    "only ship env patch with causal hit→body linkage",
  ],
};

const out = {
  chromeLive,
  jsdom,
  pathC,
  causal,
  ts: new Date().toISOString(),
};
writeFileSync(S + "/BROWSER_REVERSE_SESSION.json", JSON.stringify(out, null, 2));

const residual = `# RESIDUAL_BLINK — browser reverse session

## Method (user correction applied)
NO blind env.js patches. chrome-devtools live mint instrumentation + path_c_token_bin + jsdom hit mirror.

## Path-C still decisive
same undici program+jar: chrome cold MI TL; jsdom uicd
midHex SHARED; bodyHex DIVERGES after 6801077e004c (bodyDiff.first=6)
token bytes chrome 1218 / jsdom 1229 (Δ11)
head xor 0404000404 (structured, not pure RNG)
r52 prev/next: chrome 28/35 vs jsdom 87/238

## Live chrome-devtools clean mint hits
createElement 7 (iframe×2 canvas span a audio video) — NO img
Math.random 6 / Date.now 3 / perf.now 0 / grv 0
getEntriesByType(navigation) 1
outer 1540×1054

## jsdom mirror hits (same style instrument)
createElement 9 (iframe×3 + img×1) — EXTRA iframe + generate_204 img
Math.random 9 / Date.now 8 / perf.now 1 / grv 0
still uicd

## Causal ranking (evidence-only)
1. body residual after shared mid — host digest / branch payload
2. createElement tag set (extra iframe+img on jsdom)
3. Math.random draw count (6 vs 9)
4. performance.now (0 vs 1)
5. Date.now count NOT decisive alone (path_c chrome=8=jsdom still TL vs uicd)

## Do NOT
blind-patch env surfaces without hit→body linkage
claim TL without mint-accept.jsdom evidence

## Next
hook chrome createElement+img during path_c-shaped cold mint; dump navigation entry; link extra Math.random to branch
`;
writeFileSync(S + "/RESIDUAL_BLINK.txt", residual);
console.log("wrote BROWSER_REVERSE_SESSION.json + RESIDUAL_BLINK.txt");
console.log(
  JSON.stringify(
    causal.open_deltas_from_live_reverse.map((x) => x.name),
    null,
    2
  )
);
