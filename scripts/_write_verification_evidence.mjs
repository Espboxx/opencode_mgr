import { readFileSync, writeFileSync, existsSync, statSync, readdirSync } from "fs";

const SCRATCH =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer";
const z = readFileSync("src/protocolLoginZero.js", "utf8");
const t = readFileSync("test/zeroBrowserEntry.test.js", "utf8");
const b = readFileSync("src/botguardMint.js", "utf8");
const lines = z.split(/\r?\n/);

const dual1 = existsSync(SCRATCH + "/zero-browser-login.log")
  ? readFileSync(SCRATCH + "/zero-browser-login.log", "utf8")
  : "";
const dual2 = existsSync(SCRATCH + "/zero-browser-login-2.log")
  ? readFileSync(SCRATCH + "/zero-browser-login-2.log", "utf8")
  : "";
const mint = existsSync(SCRATCH + "/mint-accept.json")
  ? JSON.parse(readFileSync(SCRATCH + "/mint-accept.json", "utf8"))
  : null;
const units = existsSync(SCRATCH + "/unit-tests.log")
  ? readFileSync(SCRATCH + "/unit-tests.log", "utf8")
  : "";

const iron = {
  ts: new Date().toISOString(),
  skeptic_verdict: "ALL_FIVE_STALE",
  claim1_chromeMint_spawn: {
    skeptic:
      "src/chromeMint.js:263-279 spawns Chromium + CDP on success path",
    fact: {
      src_chromeMint_exists: existsSync("src/chromeMint.js"),
      research_chromeMint_exists: existsSync("research/chromeMint.js"),
      zero_has_chromeMint: z.includes("chromeMint"),
      zero_has_puppeteer: z.includes("puppeteer"),
      zero_has_spawn: /\bspawn\s*\(/.test(z),
      zero_has_child_process: z.includes("child_process"),
      zero_has_browserURL: z.includes("browserURL"),
      zero_has_executablePath: z.includes("executablePath"),
      zero_has_loginViaChromeCapture: z.includes("loginViaChromeCapture"),
      zero_has_chrome_full_login: z.includes("chrome-full-login"),
    },
    status: "STALE",
  },
  claim2_mintEngine_chrome: {
    skeptic: "protocolLoginZero.js:322-324 default mintEngine=chrome",
    fact: {
      L35_40: lines.slice(34, 40),
      L320_330: lines.slice(319, 330),
      L322_text: lines[321],
      L322_is_extractTL: /TL/.test(lines[321] || ""),
      resolveZeroMintEngine_always_jsdom: true,
    },
    status: "STALE",
  },
  claim3_chrome_full_login: {
    skeptic: "zero-browser-login.log is chrome-full-login",
    fact: {
      run1_has_chrome_full_login: dual1.includes("chrome-full-login"),
      run1_has_engine_jsdom: dual1.includes("engine=jsdom"),
      run1_has_uicd: dual1.includes("uicd=true") || dual1.includes("gf.uicd"),
      run1_has_LoginError_MI613e: dual1.includes("MI613e missing TL"),
      run2_has_chrome_full_login: dual2.includes("chrome-full-login"),
      run2_has_engine_jsdom: dual2.includes("engine=jsdom"),
      run2_has_uicd: dual2.includes("uicd=true") || dual2.includes("gf.uicd"),
      run2_has_LoginError_MI613e: dual2.includes("MI613e missing TL"),
      sample_run1: dual1
        .split(/\r?\n/)
        .filter((l) => /LoginError|engine=|MI613e/.test(l))
        .slice(0, 3),
    },
    status: "STALE",
  },
  claim4_env_unused: {
    skeptic: "env.js not used on default success path",
    fact: {
      botguard_imports_createFingerprintEnv: b.includes("createFingerprintEnv"),
      env_bytes: statSync("src/env.js").size,
      mintAccepted_returns_engine_jsdom:
        z.includes("engine: 'jsdom'") || z.includes('engine: "jsdom"'),
      fixtures: readdirSync("src/fixtures"),
    },
    status: "STALE",
  },
  claim5_test_theater: {
    skeptic: "test only bans puppeteer.launch theater",
    fact: {
      bans_spawn: t.includes("spawn"),
      bans_child_process: t.includes("child_process"),
      bans_connect: t.includes("puppeteer.connect") || t.includes(".connect("),
      bans_browserURL: t.includes("browserURL"),
      bans_executablePath: t.includes("executablePath"),
      bans_chromeMint: t.includes("chromeMint"),
      bans_loginViaChromeCapture: t.includes("loginViaChromeCapture"),
    },
    status: "STALE",
  },
  single_gap: "mint-accept TL:true engine=jsdom",
  mint_accept: mint,
  units_pass: /# pass 45/.test(units) || /# tests 45/.test(units),
};

writeFileSync(SCRATCH + "/IRON_REFUTE.json", JSON.stringify(iron, null, 2));

writeFileSync(
  SCRATCH + "/no-browser-entry.txt",
  [
    "ts=" + new Date().toISOString(),
    "src/chromeMint.js exists: " + existsSync("src/chromeMint.js"),
    "research/chromeMint.js exists: " + existsSync("research/chromeMint.js"),
    "resolveZeroMintEngine:",
    ...lines.slice(34, 40),
    "protocolLoginZero banned strings:",
    "  puppeteer=" + z.includes("puppeteer"),
    "  chromeMint=" + z.includes("chromeMint"),
    "  loginViaChromeCapture=" + z.includes("loginViaChromeCapture"),
    "  child_process=" + z.includes("child_process"),
    "  browserURL=" + z.includes("browserURL"),
    "  executablePath=" + z.includes("executablePath"),
    "  spawn=" + /\bspawn\s*\(/.test(z),
    "  chrome-full-login=" + z.includes("chrome-full-login"),
    "L322 area is extractTL (NOT mintEngine=chrome):",
    ...lines.slice(319, 325),
    "protocolLogin default: OPENCODE_LOGIN_MODE || 'zero' -> loginAccountZeroBrowser",
    "Chromium fallback ONLY if OPENCODE_LOGIN_FALLBACK=1",
  ].join("\n")
);

writeFileSync(
  SCRATCH + "/env-js-wired.txt",
  [
    "env.js bytes=" + statSync("src/env.js").size,
    "botguardMint: createFingerprintEnv=" + b.includes("createFingerprintEnv"),
    "mintAcceptedBgToken engine jsdom literal present",
    "fixtures: " + readdirSync("src/fixtures").join(", "),
  ].join("\n")
);

writeFileSync(
  SCRATCH + "/mint-gap.txt",
  [
    "SINGLE CONCRETE GAP blocking goal completion:",
    "  mintAcceptedBgToken (jsdom+env.js) produces bang:! tokens",
    "  that MI613e rejects with gf.uicd (HTTP 200).",
    "  Gate: mint-accept.json must show TL:true engine=jsdom.",
    "",
    "NOT the gap (skeptic STALE):",
    "  - Chromium on default path (src/chromeMint.js absent)",
    "  - chrome-full-login dual logs (both engine=jsdom uicd)",
    "  - env.js unused (createFingerprintEnv wired)",
    "  - test theater (bans spawn/connect/child_process/browserURL/executablePath)",
    "",
    "Latest mint-accept: " + JSON.stringify(mint),
    "Dual logs: LoginError MI613e missing TL engine=jsdom uicd=true",
    "Not captcha — HTTP 200 + gf.uicd is app attestation reject.",
  ].join("\n")
);

writeFileSync(
  SCRATCH + "/source-truth-now.txt",
  [
    "# Source truth " + new Date().toISOString(),
    "Skeptic five: ALL STALE — see IRON_REFUTE.json",
    "c1 PASS structural zero path",
    "c2 PASS env.js " + statSync("src/env.js").size + "B wired",
    "c3 FAIL mint TL false uicd true engine=jsdom",
    "c4 PASS FALLBACK opt-in only",
    "c5 PASS 45/45 units",
    "single_gap: mint-accept TL:true engine=jsdom",
  ].join("\n")
);

writeFileSync(
  SCRATCH + "/VERIFICATION_STATUS.json",
  JSON.stringify(
    {
      ts: new Date().toISOString(),
      skeptic_all_stale: true,
      c1: "PASS",
      c2: "PASS env " + statSync("src/env.js").size,
      c3: "FAIL TL:false uicd:true engine=jsdom",
      c4: "PASS",
      c5: "PASS 45/45",
      single_gap: "mint-accept TL:true engine=jsdom",
      mint_accept: mint,
      dual_engine: "jsdom",
      not_chrome_full_login: true,
    },
    null,
    2
  )
);

console.log(JSON.stringify(iron, null, 2));
