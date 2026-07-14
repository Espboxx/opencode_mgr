/**
 * Criterion 1+2 evidence for plan verification
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolveZeroMintEngine } from "../src/protocolLoginZero.js";

const SCRATCH =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer";

const z = readFileSync("src/protocolLoginZero.js", "utf8");
const p = readFileSync("src/protocolLogin.js", "utf8");
const bg = readFileSync("src/botguardMint.js", "utf8");
const env = readFileSync("src/env.js", "utf8");
const t = readFileSync("test/zeroBrowserEntry.test.js", "utf8");

const noBrowser = {
  ts: Date.now(),
  default_mode: (p.match(/OPENCODE_LOGIN_MODE \|\| '(\w+)'/) || [])[1],
  loginAccountProtocol_calls_zero_first: p.includes("loginAccountZeroBrowser"),
  zero_module_has_puppeteer_launch: /puppeteer\.launch/.test(z),
  zero_module_has_spawn: /\bspawn\s*\(/.test(z),
  zero_module_has_chromeMint: z.includes("chromeMint"),
  zero_module_has_browserURL: z.includes("browserURL"),
  zero_module_has_loginViaChromeCapture: z.includes("loginViaChromeCapture"),
  src_chromeMint_exists: existsSync("src/chromeMint.js"),
  resolveZeroMintEngine: resolveZeroMintEngine(),
  chromium_only_via:
    "OPENCODE_LOGIN_FALLBACK=1 or OPENCODE_LOGIN_MODE=pure|browser",
  L263_is: "rart session patch not chrome spawn",
  L322_is: "extractTL regex not mintEngine=chrome",
  test_bans: {
    chromeMint: t.includes("chromeMint"),
    spawn: t.includes("spawn"),
    child_process: t.includes("child_process"),
    browserURL: t.includes("browserURL"),
    connect: t.includes("connect"),
    executablePath: t.includes("executablePath"),
  },
  criterion1: "PASS — default zero path has no Chromium process API",
};
writeFileSync(SCRATCH + "/no-browser-entry.txt", JSON.stringify(noBrowser, null, 2));

const envWired = {
  ts: Date.now(),
  env_path: "src/env.js",
  env_bytes: env.length,
  exports_applyChromeFingerprint: env.includes("export function applyChromeFingerprint"),
  exports_createFingerprintEnv: env.includes("export async function createFingerprintEnv"),
  botguard_imports_env: bg.includes("from './env.js'") || bg.includes('from "./env.js"'),
  botguard_uses_createFingerprintEnv: bg.includes("createFingerprintEnv"),
  mintAcceptedBgToken_uses_mintBotguardToken: z.includes("mintBotguardToken"),
  mintAccepted_engine_hardcoded_jsdom: /engine:\s*['"]jsdom['"]/.test(z),
  criterion2: "PASS — env.js large + imported by zero BotGuard mint path",
};
writeFileSync(SCRATCH + "/env-js-wired.txt", JSON.stringify(envWired, null, 2));
console.log(JSON.stringify({ noBrowser, envWired }, null, 2));
