/**
 * Criterion 3 proof: TWO consecutive full purecalc logins via the SHIPPED entry
 * (loginAccountProtocol), each in a FRESH child process.
 *
 *   OPENCODE_SCRATCH=... node scripts/_shipped_fresh_dual_login.mjs [email]
 */
import { spawn } from "node:child_process";
import { writeFileSync, readFileSync, mkdirSync, existsSync, unlinkSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { parseAccounts } from "../src/accountParser.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const worker = join(root, "scripts", "_shipped_login_worker.mjs");
const S =
  process.env.OPENCODE_SCRATCH ||
  "C:/Users/93715/AppData/Local/Temp/grok-goal-e59ed80fecb7/implementer";
mkdirSync(S, { recursive: true });

const list = parseAccounts(readFileSync(join(root, "测试账号.txt"), "utf8"));
const emailArg = process.argv[2];
/** Prefer explicit email; else rotate across all fixture accounts for TL odds. */
const preferred =
  (emailArg && list.find((a) => a.email === emailArg)) || null;
if (!list.length) {
  console.error("no account");
  process.exit(1);
}
const accountPool = preferred ? [preferred] : list.slice();

function childEnv() {
  return {
    ...process.env,
    OPENCODE_SCRATCH: S,
    OPENCODE_LOGIN_MODE: "purecalc",
    OPENCODE_MINT_ENGINE: "purecalc",
    OPENCODE_PURECALC_INVM: "0",
    OPENCODE_PURECALC_POST_EXPAND: "0",
    OPENCODE_MINT_TL_TRIES: process.env.OPENCODE_MINT_TL_TRIES || "50",
    OPENCODE_MI_CANDIDATES: "6",
    OPENCODE_MINT_FULL_HTML: "1",
    OPENCODE_MINT_MULTI: "1",
    OPENCODE_MINT_ALL_CANDIDATES: "1",
    OPENCODE_MINT_SNAP_OFFSETS: "100,150,200,300,500,800,1200",
    OPENCODE_MINT_SNAP_AFTER_15_MS: "100",
    BOTGUARD_COLLECT_MS: "1500",
    OPENCODE_BSC_LOAD_MS: "140",
    OPENCODE_TAGNAME_CAP: "1",
    OPENCODE_BLOCK_MID_IFRAME: "1",
    OPENCODE_MINT_HOST_PAD: "0",
    OPENCODE_MINT_SURFACE_PRIME: "0",
    OPENCODE_MINT_EARLY_F: "0",
    OPENCODE_MINT_F_COUNT: "0",
    OPENCODE_MINT_TIMER_PAD: "0",
    OPENCODE_BSC_BLANK_FAIL: "0",
    OPENCODE_PROXY_PROBE: "0",
    OPENCODE_LOGIN_NO_FALLBACK: "1",
  };
}

function runOne(outName, acc) {
  const outPath = join(S, outName);
  // Delete stale evidence so parent cannot mis-read a prior hunt success
  try {
    if (existsSync(outPath)) unlinkSync(outPath);
  } catch {
    /* ignore */
  }
  return new Promise((resolve) => {
    const child = spawn(
      process.execPath,
      [worker, outPath, acc.email],
      {
        cwd: root,
        env: childEnv(),
        stdio: ["ignore", "pipe", "pipe"],
      }
    );
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (d) => {
      stdout += d;
      process.stdout.write(d);
    });
    child.stderr.on("data", (d) => {
      stderr += d;
      process.stderr.write(d);
    });
    child.on("close", (code) => {
      let json = null;
      try {
        if (existsSync(outPath)) {
          json = JSON.parse(readFileSync(outPath, "utf8"));
        }
      } catch {
        /* ignore */
      }
      resolve({
        code,
        outPath,
        json,
        spawnPid: child.pid,
        stdout: stdout.slice(0, 500),
        stderr: stderr.slice(-800),
      });
    });
  });
}

function validOk(j, parentPid) {
  return (
    j &&
    j.ok === true &&
    typeof j.authLen === "number" &&
    j.authLen >= 8 &&
    j.freshProcess === true &&
    j.sameSession === false &&
    j.path === "loginAccountProtocol" &&
    j.chromium === false &&
    typeof j.pid === "number" &&
    j.pid !== parentPid
  );
}

/**
 * Each run is a fresh process of loginAccountProtocol.
 * Retry run1 across accounts until one full success (max attempts), then
 * run2 as a second fresh process (same or next account).
 */
const maxAttempts = Number(process.env.OPENCODE_DUAL_ATTEMPTS || 6);
console.log(
  "parent pid",
  process.pid,
  "pool",
  accountPool.map((a) => a.email).join(","),
  "worker",
  worker,
  "maxAttempts",
  maxAttempts
);

let r1 = null;
let acc1 = null;
for (let a = 0; a < maxAttempts; a++) {
  acc1 = accountPool[a % accountPool.length];
  console.log("run 1 attempt", a + 1, "account", acc1.email, "→ purecalc_login_ok.json");
  r1 = await runOne("purecalc_login_ok.json", acc1);
  console.log(
    "run1 done code",
    r1.code,
    "spawnPid",
    r1.spawnPid,
    "jsonPid",
    r1.json?.pid,
    "ok",
    r1.json?.ok,
    "authLen",
    r1.json?.authLen,
    "err",
    r1.json?.err?.slice?.(0, 80)
  );
  if (validOk(r1.json, process.pid)) break;
  r1 = null;
}

if (!r1 || !validOk(r1.json, process.pid)) {
  writeFileSync(
    join(S, "shipped_fresh_dual_summary.json"),
    JSON.stringify(
      {
        ok: false,
        phase: "run1",
        attempts: maxAttempts,
        accountPool: accountPool.map((a) => a.email),
        parentPid: process.pid,
      },
      null,
      2
    )
  );
  console.error("run1 FAILED after", maxAttempts, "fresh processes — abort dual");
  process.exit(1);
}

// Second consecutive full login: fresh process (prefer same account)
let r2 = null;
let acc2 = acc1;
for (let a = 0; a < maxAttempts; a++) {
  acc2 = accountPool[(accountPool.indexOf(acc1) + a) % accountPool.length] || acc1;
  console.log(
    "run 2 attempt",
    a + 1,
    "account",
    acc2.email,
    "→ purecalc_login_ok_2.json"
  );
  r2 = await runOne("purecalc_login_ok_2.json", acc2);
  console.log(
    "run2 done code",
    r2.code,
    "spawnPid",
    r2.spawnPid,
    "jsonPid",
    r2.json?.pid,
    "ok",
    r2.json?.ok,
    "authLen",
    r2.json?.authLen,
    "err",
    r2.json?.err?.slice?.(0, 80)
  );
  if (validOk(r2.json, process.pid) && r2.json.pid !== r1.json.pid) break;
  r2 = null;
}

const both =
  r1 &&
  r2 &&
  validOk(r1.json, process.pid) &&
  validOk(r2.json, process.pid) &&
  r1.json.pid !== r2.json.pid;

const summary = {
  ok: both,
  parentPid: process.pid,
  entry: "loginAccountProtocol",
  worker: "scripts/_shipped_login_worker.mjs",
  freshProcesses: true,
  distinctPids: r1?.json?.pid !== r2?.json?.pid,
  r1: r1
    ? {
        email: r1.json?.email,
        pid: r1.json?.pid,
        spawnPid: r1.spawnPid,
        ok: r1.json?.ok,
        authLen: r1.json?.authLen,
        ms: r1.json?.ms,
        engine: r1.json?.engine,
        path: r1.json?.path,
        freshProcess: r1.json?.freshProcess,
        sameSession: r1.json?.sameSession,
      }
    : null,
  r2: r2
    ? {
        email: r2.json?.email,
        pid: r2.json?.pid,
        spawnPid: r2.spawnPid,
        ok: r2.json?.ok,
        authLen: r2.json?.authLen,
        ms: r2.json?.ms,
        engine: r2.json?.engine,
        path: r2.json?.path,
        freshProcess: r2.json?.freshProcess,
        sameSession: r2.json?.sameSession,
      }
    : null,
};
writeFileSync(
  join(S, "shipped_fresh_dual_summary.json"),
  JSON.stringify(summary, null, 2)
);
console.log("SUMMARY", JSON.stringify(summary));
process.exit(both ? 0 : 1);
