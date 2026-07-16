/**
 * High-volume purecalc MI TL hunt (no Chromium).
 * Tries invm on/off and records first full login success to SCRATCH.
 */
import { writeFileSync, readFileSync, mkdirSync } from "node:fs";
import { parseAccounts } from "../src/accountParser.js";
import { loginAccountProtocol } from "../src/protocolLogin.js";
import { decodeBangToken } from "../src/bgTokenCodec.js";

const S =
  process.env.OPENCODE_SCRATCH ||
  "C:/Users/93715/AppData/Local/Temp/grok-goal-8c921e835a3c/implementer";
mkdirSync(S, { recursive: true });

process.env.OPENCODE_LOGIN_MODE = "purecalc";
process.env.OPENCODE_MINT_ENGINE = "purecalc";
process.env.OPENCODE_LOGIN_NO_FALLBACK = "1";
process.env.OPENCODE_PURECALC_POST_EXPAND = "0";
process.env.OPENCODE_BLOCK_MID_IFRAME = "1";
process.env.OPENCODE_MINT_HOST_PAD = process.env.OPENCODE_MINT_HOST_PAD || "0";
process.env.BOTGUARD_COLLECT_MS = process.env.BOTGUARD_COLLECT_MS || "900";
process.env.OPENCODE_MINT_MULTI = process.env.OPENCODE_MINT_MULTI || "0";
process.env.OPENCODE_MINT_SNAP_AFTER_15_MS =
  process.env.OPENCODE_MINT_SNAP_AFTER_15_MS || "100";
process.env.OPENCODE_MINT_TL_TRIES = process.env.OPENCODE_MINT_TL_TRIES || "25";
process.env.OPENCODE_MI_CANDIDATES = process.env.OPENCODE_MI_CANDIDATES || "2";

const list = parseAccounts(readFileSync("测试账号.txt", "utf8"));
const invmModes = (process.env.OPENCODE_HUNT_INVM || "1,0").split(",");
const maxAccounts = Number(process.env.OPENCODE_HUNT_ACCOUNTS || 3);
const results = [];

for (const invm of invmModes) {
  process.env.OPENCODE_PURECALC_INVM = invm;
  for (const acc of list.slice(0, maxAccounts)) {
    console.log("=== invm=" + invm, acc.email);
    const t0 = Date.now();
    try {
      const r = await loginAccountProtocol(acc, {
        mode: "purecalc",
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
      const out = {
        ok: true,
        invm,
        email: acc.email,
        ms: Date.now() - t0,
        metaMs: r.meta?.ms,
        authHead: r.authCookie?.slice(0, 48),
        authLen: r.authCookie?.length,
        mint: r.meta?.mint,
        miN: r.meta?.miAttempts?.length,
        chromium: false,
      };
      results.push(out);
      writeFileSync(S + "/purecalc_login_ok.json", JSON.stringify(out, null, 2));
      // token struct from last mint if available
      if (r.meta?.mint?.detail?.r52 || r.meta?.miAttempts) {
        writeFileSync(
          S + "/purecalc_login_meta.json",
          JSON.stringify(
            {
              mint: r.meta.mint,
              miAttempts: r.meta.miAttempts?.slice(-5),
              network: r.meta.network,
            },
            null,
            2
          )
        );
      }
      console.log(
        "SUCCESS",
        JSON.stringify({
          ms: out.ms,
          authLen: out.authLen,
          miN: out.miN,
          invm,
        })
      );
      writeFileSync(S + "/login_hunt.json", JSON.stringify(results, null, 2));
      process.exit(0);
    } catch (e) {
      const out = {
        ok: false,
        invm,
        email: acc.email,
        ms: Date.now() - t0,
        message: String(e.message || e).slice(0, 500),
      };
      results.push(out);
      console.log("FAIL", out.ms, out.message.slice(0, 180));
    }
  }
}

writeFileSync(S + "/login_hunt.json", JSON.stringify(results, null, 2));
writeFileSync(
  S + "/purecalc_login_fail.json",
  JSON.stringify(results[results.length - 1] || { ok: false }, null, 2)
);
console.log("no TL in hunt", results.length, "attempts");
process.exit(1);
