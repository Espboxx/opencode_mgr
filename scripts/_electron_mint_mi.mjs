/**
 * Mint BotGuard via Electron (bundled Chromium) — NOT puppeteer.launch —
 * then undici MI613e.
 */
import { spawn } from "node:child_process";
import { writeFileSync, readFileSync, unlinkSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import {
  CookieJar,
  resolveProxy,
  installProxy,
  batchUrl,
  batchBody,
  googleBatch,
} from "../src/httpJar.js";
import {
  buildMi613eParams,
  parseWrbFr,
  extractTL,
  extractTLFromText,
} from "../src/protocolLoginZero.js";
import { OPENAUTH, RPC, CHROME_UA } from "../src/env.js";
import { parseAccounts } from "../src/accountParser.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, "..");
const SCRATCH =
  "C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer";
const acc = parseAccounts(readFileSync(join(ROOT, "测试账号.txt"), "utf8"))[0];
const require = createRequire(import.meta.url);
const electronPath = require("electron");

const outFile = join(SCRATCH, "electron_mint_out.json");
const workerPath = join(SCRATCH, "electron_mint_worker.cjs");

if (existsSync(outFile)) {
  try {
    unlinkSync(outFile);
  } catch {
    /* ignore */
  }
}

const authUrl = OPENAUTH.authorizeBase + "el" + Math.random().toString(36).slice(2);
console.log("spawning electron", electronPath);

const child = spawn(electronPath, [workerPath], {
  env: {
    ...process.env,
    ELECTRON_MINT_OUT: outFile,
    ELECTRON_MINT_EMAIL: acc.email,
    ELECTRON_MINT_AUTH: authUrl,
    ELECTRON_MINT_UA: CHROME_UA,
    ELECTRON_MINT_PROXY: "http://127.0.0.1:7897",
  },
  stdio: ["ignore", "pipe", "pipe"],
});

let stderr = "";
let stdout = "";
child.stderr.on("data", (d) => {
  stderr += d.toString();
});
child.stdout.on("data", (d) => {
  stdout += d.toString();
});

const code = await new Promise((resolve) => {
  child.on("close", resolve);
  setTimeout(() => {
    try {
      child.kill();
    } catch {
      /* ignore */
    }
    resolve(-1);
  }, 100000);
});
console.log("electron exit", code);
if (stderr) console.log("stderr", stderr.slice(0, 500));
if (stdout) console.log("stdout", stdout.slice(0, 300));

if (!existsSync(outFile)) {
  console.error("no out file");
  process.exit(2);
}
const data = JSON.parse(readFileSync(outFile, "utf8"));
console.log(
  "mint",
  data.ok,
  data.token?.slice(0, 40),
  data.token?.length,
  data.err
);

if (!data.ok || !data.token?.startsWith("!")) {
  writeFileSync(SCRATCH + "/electron_mint_mi.json", JSON.stringify(data, null, 2));
  process.exit(2);
}

installProxy(resolveProxy());
const jar = new CookieJar();
for (const c of data.cookies || []) {
  const domain = (c.domain || "accounts.google.com").replace(/^\./, "");
  jar.setRaw(
    `${c.name}=${c.value}; Domain=${c.domain || domain}; Path=${c.path || "/"}`,
    domain
  );
}
const wiz = data.wiz;
const miParams = buildMi613eParams({
  email: acc.email,
  bgToken: data.token,
  wiz,
});
const miUrl = batchUrl({
  rpcids: RPC.email,
  sourcePath: RPC.sourceIdentifier,
  fSid: wiz.fSid,
  bl: wiz.bl,
  dsh: wiz.dsh,
  hl: "zh-CN",
});
const miBody = batchBody(RPC.email, miParams, wiz.at);
const miRes = await googleBatch(jar, {
  url: miUrl,
  dsh: wiz.dsh,
  body: miBody,
  referer: data.pageUrl,
});
const miText = await miRes.text();
const TL = extractTL(parseWrbFr(miText, RPC.email)?.data) || extractTLFromText(miText);
const out = {
  engine: "electron",
  TL: !!TL,
  uicd: miText.includes("gf.uicd"),
  firstAuth: miText.includes("firstAuth"),
  pwd: /challenge\/pwd/.test(miText),
  len: data.token.length,
  head: miText.slice(0, 160).replace(/\n/g, "|"),
};
console.log(JSON.stringify(out, null, 2));
writeFileSync(SCRATCH + "/electron_mint_mi.json", JSON.stringify(out, null, 2));
process.exit(TL ? 0 : 1);
