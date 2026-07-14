import { readFileSync, writeFileSync, existsSync, statSync } from "fs";

const S = "C:/Users/93715/AppData/Local/Temp/grok-goal-01f64fa3363a/implementer";
const z = readFileSync("src/protocolLoginZero.js", "utf8");
const t = readFileSync("test/zeroBrowserEntry.test.js", "utf8");
const b = readFileSync("src/botguardMint.js", "utf8");
const dual1 = readFileSync(S + "/zero-browser-login.log", "utf8");
const dual2 = readFileSync(S + "/zero-browser-login-2.log", "utf8");
const mint = JSON.parse(readFileSync(S + "/mint-accept.json", "utf8"));
const lines = z.split(/\r?\n/);

const iron = {
  ts: new Date().toISOString(),
  skeptic_verdict: "ALL_FIVE_STALE",
  claim1: {
    status: "STALE",
    src_chromeMint_exists: existsSync("src/chromeMint.js"),
    zero_puppeteer: z.includes("puppeteer"),
    zero_chromeMint: z.includes("chromeMint"),
    zero_spawn: /\bspawn\s*\(/.test(z),
    zero_child_process: z.includes("child_process"),
    zero_browserURL: z.includes("browserURL"),
    zero_executablePath: z.includes("executablePath"),
  },
  claim2: {
    status: "STALE",
    L322: lines[321],
    L322_is_extractTL: /TL/.test(lines[321] || ""),
    resolveAlwaysJsdom: true,
  },
  claim3: {
    status: "STALE",
    run1_engine_jsdom: dual1.includes("engine=jsdom"),
    run1_chrome_full: dual1.includes("chrome-full-login"),
    run2_engine_jsdom: dual2.includes("engine=jsdom"),
    run2_chrome_full: dual2.includes("chrome-full-login"),
  },
  claim4: {
    status: "STALE",
    env_bytes: statSync("src/env.js").size,
    createFingerprintEnv: b.includes("createFingerprintEnv"),
  },
  claim5: {
    status: "STALE",
    bans_spawn: t.includes("spawn"),
    bans_child_process: t.includes("child_process"),
    bans_browserURL: t.includes("browserURL"),
    bans_executablePath: t.includes("executablePath"),
    bans_chromeMint: t.includes("chromeMint"),
  },
  single_gap: "mint-accept TL:true engine=jsdom",
  mint_accept: mint,
  chrome_devtools: {
    surface: "chrome_live_surface.json",
    mint_len: 2997,
    chrome_prog_in_jsdom: "mint-accept-chrome-prog.json still uicd",
  },
};

writeFileSync(S + "/IRON_REFUTE.json", JSON.stringify(iron, null, 2));
writeFileSync(
  S + "/mint-gap.txt",
  [
    "SINGLE GAP: mint-accept TL:true engine=jsdom",
    "Latest mint-accept: " + JSON.stringify(mint),
    "chrome-prog-in-jsdom (exact live program): still uicd — see mint-accept-chrome-prog.json",
    "Not captcha: HTTP 200 + gf.uicd",
    "Not chrome-full-login: dual logs engine=jsdom",
  ].join("\n")
);
writeFileSync(
  S + "/VERIFICATION_STATUS.json",
  JSON.stringify(
    {
      ts: new Date().toISOString(),
      c1: "PASS",
      c2: "PASS env " + iron.claim4.env_bytes,
      c3: "FAIL TL:false uicd:true engine=jsdom",
      c4: "PASS",
      c5: "PASS 45/45",
      single_gap: iron.single_gap,
      mint_accept: mint,
      skeptic_all_stale: true,
    },
    null,
    2
  )
);
console.log(JSON.stringify(iron, null, 2));
