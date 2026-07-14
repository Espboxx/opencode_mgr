import { readFileSync, writeFileSync } from "fs";
import { loginAccountProtocol } from "../src/protocolLogin.js";
import { parseAccounts } from "../src/accountParser.js";

const S = process.env.OPENCODE_SCRATCH;
const a = parseAccounts(readFileSync("测试账号.txt", "utf8"))[1];
console.log("login", a.email);
const t0 = Date.now();
try {
  const res = await loginAccountProtocol(a, { mode: "zero", mintTlTries: 100 });
  const row = {
    ok: !!(res && res.authCookie),
    authHead: res?.authCookie ? String(res.authCookie).slice(0, 80) : null,
    mintTry: res?.meta?.mint?.try,
    tlLen: res?.meta?.miPairs?.tlLen,
    b4ExtractOk: res?.meta?.b4ExtractOk,
    hops: res?.meta?.hops?.map((h) => ({
      step: h.step,
      status: h.status,
      u: h.u,
      ref: h.ref,
      cookiesN: h.cookiesN,
    })),
    ms: Date.now() - t0,
  };
  writeFileSync(S + "/single-login-fiyaz.json", JSON.stringify(row, null, 2));
  writeFileSync(S + "/zero-browser-login.log", JSON.stringify(row, null, 2));
  console.log(JSON.stringify(row, null, 2));
  process.exit(row.ok ? 0 : 1);
} catch (e) {
  const row = {
    ok: false,
    error: String(e.message || e).slice(0, 1600),
    ms: Date.now() - t0,
  };
  writeFileSync(S + "/single-login-fiyaz.json", JSON.stringify(row, null, 2));
  console.log(JSON.stringify(row));
  process.exit(1);
}
