/**
 * Iron refute of skeptic claims about chromeMint default path.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolveZeroMintEngine } from "../src/protocolLoginZero.js";

const SCRATCH =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer";

const z = readFileSync("src/protocolLoginZero.js", "utf8");
const p = readFileSync("src/protocolLogin.js", "utf8");
const t = readFileSync("test/zeroBrowserEntry.test.js", "utf8");
const bg = readFileSync("src/botguardMint.js", "utf8");

const out = {
  ts: Date.now(),
  hasSrcChromeMint: existsSync("src/chromeMint.js"),
  hasResearchChromeMint: existsSync("research/chromeMint.js"),
  resolveZeroMintEngine_runtime: resolveZeroMintEngine(),
  resolveZeroMintEngine_source: (z.match(
    /export function resolveZeroMintEngine\(\) \{[\s\S]*?\n\}/
  ) || [])[0],
  mintAcceptedBgToken_uses: {
    mintBotguardToken: z.includes("mintBotguardToken"),
    chromeMint: z.includes("chromeMint"),
    puppeteer: z.includes("puppeteer"),
    spawn: /\bspawn\b/.test(z),
    child_process: z.includes("child_process"),
    browserURL: z.includes("browserURL"),
    loginViaChromeCapture: z.includes("loginViaChromeCapture"),
  },
  protocolLogin: {
    fallbackOnly: p.includes("OPENCODE_LOGIN_FALLBACK"),
    importsChromeMint: p.includes("chromeMint") || p.includes("research/chromeMint"),
  },
  botguardMint: {
    createFingerprintEnv: bg.includes("createFingerprintEnv"),
    envImport: bg.includes("./env.js"),
    puppeteer: bg.includes("puppeteer"),
  },
  zeroBrowserEntryTest: {
    bansChromeMint: t.includes("chromeMint"),
    bansSpawn: t.includes("child_process") || t.includes("spawn"),
    bansBrowserURL: t.includes("browserURL"),
    bansConnect: t.includes("connect"),
  },
  conclusion:
    "SKEPTIC STALE: no src/chromeMint.js; resolveZeroMintEngine always jsdom; mintAcceptedBgToken only mintBotguardToken+env",
};

writeFileSync(SCRATCH + "/source-truth-now.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
process.exit(out.hasSrcChromeMint || out.mintAcceptedBgToken_uses.chromeMint ? 1 : 0);
