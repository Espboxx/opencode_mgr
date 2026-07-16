/**
 * Shipped purecalc CLI entry:
 *   npm run login:purecalc
 *   node scripts/login-purecalc.mjs [email]
 *
 * Calls loginAccountProtocol only (no Chromium, no hunt reimplementation).
 * When OPENCODE_SCRATCH is set, writes purecalc_login_ok.json (or path from
 * OPENCODE_LOGIN_OUT).
 */
import { writeFileSync, readFileSync, mkdirSync } from "node:fs";
import { parseAccounts } from "../src/accountParser.js";
import { loginAccountProtocol } from "../src/protocolLogin.js";
import { decodeBangToken } from "../src/bgTokenCodec.js";

// Correctness defaults if unset (TL multi-try path)
const DEF = {
  OPENCODE_LOGIN_MODE: "purecalc",
  OPENCODE_MINT_ENGINE: "purecalc",
  OPENCODE_PURECALC_INVM: "0",
  OPENCODE_PURECALC_POST_EXPAND: "0",
  OPENCODE_LOGIN_NO_FALLBACK: "1",
  OPENCODE_PROXY_PROBE: "0",
};
for (const [k, v] of Object.entries(DEF)) {
  if (process.env[k] == null) process.env[k] = v;
}

const list = parseAccounts(readFileSync("测试账号.txt", "utf8"));
const emailArg = process.argv[2];
const acc =
  (emailArg && list.find((a) => a.email === emailArg)) || list[0];
if (!acc) {
  console.error("无账号");
  process.exit(1);
}

const S = process.env.OPENCODE_SCRATCH || "";
const outPath =
  process.env.OPENCODE_LOGIN_OUT ||
  (S ? S.replace(/\\/g, "/") + "/purecalc_login_ok.json" : "");

console.log("login", acc.email, "mode purecalc path=loginAccountProtocol pid", process.pid);
const t0 = Date.now();
try {
  const result = await loginAccountProtocol(acc, {
    mode: "purecalc",
    mintTlTries: Number(process.env.OPENCODE_MINT_TL_TRIES || 40),
    onProgress: (p) => {
      if (p.phase === "mi" && (p.TL || p.try === 1 || p.try % 5 === 0)) {
        console.log(
          "  mi",
          p.try + "/" + p.tries,
          p.TL ? "TL" : p.uicd ? "uicd" : "?"
        );
      }
    },
  });
  const { authCookie, expiresAt, meta } = result;
  if (!authCookie || authCookie.length < 8) {
    throw new Error("empty authCookie from loginAccountProtocol");
  }
  console.log(
    "auth",
    authCookie.slice(0, 48) + "…",
    "expires",
    new Date(expiresAt).toISOString(),
    "ms",
    Date.now() - t0,
    "engine",
    meta?.mintEngine || meta?.mode || "purecalc"
  );
  if (outPath) {
    mkdirSync(outPath.replace(/[/\\][^/\\]+$/, ""), { recursive: true });
    const out = {
      ok: true,
      email: acc.email,
      ms: Date.now() - t0,
      authLen: authCookie.length,
      authHead: authCookie.slice(0, 48),
      chromium: false,
      engine: meta?.mintEngine || meta?.mode || "purecalc",
      path: "loginAccountProtocol",
      freshProcess: true,
      pid: process.pid,
      sameSession: false,
      TL: true,
      b4Status: meta?.b4Status ?? null,
      mint: meta?.mint ?? null,
      miN: meta?.miAttempts?.length ?? null,
      metaMs: meta?.ms ?? null,
    };
    writeFileSync(outPath, JSON.stringify(out, null, 2));
    // token struct if we can recover bang from mint meta candidates
    try {
      const tok =
        meta?.mint?.detail?.token ||
        meta?.miAttempts?.find((a) => a.TL)?.token;
      if (tok?.startsWith("!")) {
        writeFileSync(
          outPath.replace(/[^/\\]+$/, "purecalc_token_struct.json"),
          JSON.stringify(decodeBangToken(tok), null, 2)
        );
      }
    } catch {
      /* ignore */
    }
    console.log("wrote", outPath);
  }
  process.exit(0);
} catch (e) {
  console.error("FAIL", e.message?.slice(0, 400));
  if (outPath) {
    try {
      mkdirSync(outPath.replace(/[/\\][^/\\]+$/, ""), { recursive: true });
      writeFileSync(
        outPath,
        JSON.stringify(
          {
            ok: false,
            email: acc.email,
            ms: Date.now() - t0,
            err: String(e.message || e).slice(0, 500),
            path: "loginAccountProtocol",
            freshProcess: true,
            pid: process.pid,
            sameSession: false,
            mint: e.meta?.mint ?? null,
          },
          null,
          2
        )
      );
    } catch {
      /* ignore */
    }
  }
  process.exit(1);
}
