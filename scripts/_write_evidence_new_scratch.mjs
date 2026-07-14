import { readFileSync, writeFileSync, existsSync, statSync, readdirSync } from "fs";

const S = "C:/Users/93715/AppData/Local/Temp/grok-goal-01f64fa3363a/implementer";
const z = readFileSync("src/protocolLoginZero.js", "utf8");
const b = readFileSync("src/botguardMint.js", "utf8");
const t = readFileSync("test/zeroBrowserEntry.test.js", "utf8");
const lines = z.split(/\r?\n/);

writeFileSync(
  S + "/no-browser-entry.txt",
  [
    "ts=" + new Date().toISOString(),
    "src/chromeMint.js exists: " + existsSync("src/chromeMint.js"),
    "resolveZeroMintEngine L35-40:",
    ...lines.slice(34, 40),
    "zero banned:",
    "puppeteer=" + z.includes("puppeteer"),
    "chromeMint=" + z.includes("chromeMint"),
    "loginViaChromeCapture=" + z.includes("loginViaChromeCapture"),
    "child_process=" + z.includes("child_process"),
    "browserURL=" + z.includes("browserURL"),
    "executablePath=" + z.includes("executablePath"),
    "spawn=" + /\bspawn\s*\(/.test(z),
    "L322 is extractTL: " + lines[321],
    "default mode zero FALLBACK opt-in only",
    "test bans spawn=" + t.includes("spawn"),
    "test bans child_process=" + t.includes("child_process"),
    "test bans browserURL=" + t.includes("browserURL"),
    "test bans executablePath=" + t.includes("executablePath"),
  ].join("\n")
);

writeFileSync(
  S + "/env-js-wired.txt",
  [
    "env.js bytes=" + statSync("src/env.js").size,
    "createFingerprintEnv=" + b.includes("createFingerprintEnv"),
    "from env.js=" + b.includes("from './env.js'"),
    "fixtures: " + readdirSync("src/fixtures").join(", "),
  ].join("\n")
);

console.log("wrote evidence", statSync("src/env.js").size);
