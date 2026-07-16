/**
 * Fresh-process worker for dual login proof.
 * Invoked only by _shipped_fresh_dual_login.mjs:
 *   node scripts/_shipped_login_worker.mjs <outJsonPath> <email>
 *
 * Calls loginAccountProtocol (shipped entry) only.
 */
import { writeFileSync, readFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { parseAccounts } from "../src/accountParser.js";
import { loginAccountProtocol } from "../src/protocolLogin.js";
import { decodeBangToken } from "../src/bgTokenCodec.js";

const outPath = process.argv[2];
const email = process.argv[3];
if (!outPath || !email) {
  console.error("usage: _shipped_login_worker.mjs <outPath> <email>");
  process.exit(2);
}

mkdirSync(dirname(outPath), { recursive: true });

const list = parseAccounts(readFileSync("测试账号.txt", "utf8"));
const acc = list.find((a) => a.email === email) || list[0];
if (!acc) {
  writeFileSync(
    outPath,
    JSON.stringify({ ok: false, err: "no account", pid: process.pid }, null, 2)
  );
  process.exit(1);
}

const t0 = Date.now();
const pid = process.pid;
console.error("[worker " + pid + "] start", acc.email);

try {
  const r = await loginAccountProtocol(acc, {
    mode: "purecalc",
    mintTlTries: Number(process.env.OPENCODE_MINT_TL_TRIES || 40),
    onProgress: (p) => {
      if (p.phase === "mi" && (p.TL || p.try === 1 || p.try % 5 === 0)) {
        console.error(
          "[worker " + pid + "] mi",
          p.try + "/" + p.tries,
          p.TL ? "TL" : p.uicd ? "uicd" : "?"
        );
      }
    },
  });
  if (!r?.authCookie || r.authCookie.length < 8) {
    throw new Error("empty authCookie");
  }
  const out = {
    ok: true,
    email: acc.email,
    ms: Date.now() - t0,
    authLen: r.authCookie.length,
    authHead: r.authCookie.slice(0, 48),
    chromium: false,
    engine: r.meta?.mintEngine || r.meta?.mode || "purecalc",
    path: "loginAccountProtocol",
    freshProcess: true,
    pid,
    sameSession: false,
    TL: true,
    b4Status: r.meta?.b4Status ?? null,
    mint: r.meta?.mint ?? null,
    miN: r.meta?.miAttempts?.length ?? null,
    metaMs: r.meta?.ms ?? null,
  };
  writeFileSync(outPath, JSON.stringify(out, null, 2));
  try {
    if (r.meta?.mint) {
      writeFileSync(
        outPath.replace(/\.json$/i, "_mint.json"),
        JSON.stringify(r.meta.mint, null, 2)
      );
    }
  } catch {
    /* ignore */
  }
  console.log(
    JSON.stringify({ ok: true, pid, authLen: out.authLen, ms: out.ms })
  );
  process.exit(0);
} catch (e) {
  const out = {
    ok: false,
    email: acc.email,
    ms: Date.now() - t0,
    err: String(e.message || e).slice(0, 500),
    path: "loginAccountProtocol",
    freshProcess: true,
    pid,
    sameSession: false,
    mint: e.meta?.mint ?? null,
  };
  writeFileSync(outPath, JSON.stringify(out, null, 2));
  console.error(
    JSON.stringify({ ok: false, pid, err: out.err.slice(0, 220) })
  );
  process.exit(1);
}
