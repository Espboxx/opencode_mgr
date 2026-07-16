/**
 * Single-shot purecalc login wall-clock bench (fast defaults).
 *   node scripts/_bench_login_ms.mjs
 */
process.env.OPENCODE_LOGIN_MODE = 'purecalc';
process.env.OPENCODE_MINT_ENGINE = 'purecalc';
process.env.OPENCODE_MINT_TL_TRIES = process.env.OPENCODE_MINT_TL_TRIES || '1';
process.env.OPENCODE_MI_CANDIDATES = process.env.OPENCODE_MI_CANDIDATES || '1';
process.env.BOTGUARD_COLLECT_MS = process.env.BOTGUARD_COLLECT_MS || '100';
process.env.OPENCODE_MINT_MULTI = '0';
process.env.OPENCODE_MINT_ALL_CANDIDATES = '0';
process.env.OPENCODE_MINT_SNAP_AFTER_15_MS =
  process.env.OPENCODE_MINT_SNAP_AFTER_15_MS || '40';
process.env.OPENCODE_MINT_TIMER_PAD = '0';
process.env.OPENCODE_PURECALC_INVM = '0';
process.env.OPENCODE_MINT_HARD_MS = process.env.OPENCODE_MINT_HARD_MS || '350';
process.env.OPENCODE_MINT_FULL_HTML = '0';
process.env.OPENCODE_BSC_LOAD_MS = '20';
process.env.OPENCODE_MINT_HOST_PAD = '0';
process.env.OPENCODE_MINT_SURFACE_PRIME = '0';
process.env.OPENCODE_MINT_EARLY_F = '0';
process.env.OPENCODE_MINT_F_COUNT = '0';
// skip proxy HEAD probe
process.env.OPENCODE_PROXY_PROBE = process.env.OPENCODE_PROXY_PROBE || '0';

import { readFileSync } from 'node:fs';
import { parseAccounts } from '../src/accountParser.js';
import { loginAccountProtocol } from '../src/protocolLogin.js';

const acc = parseAccounts(readFileSync('测试账号.txt', 'utf8'))[0];
if (!acc) {
  console.error('no account');
  process.exit(1);
}

// Warm jsdom / undici once so cold-start is not counted
const { createFingerprintEnv } = await import('../src/env.js');
await createFingerprintEnv({
  html: '<!doctype html><html><body></body></html>',
});

const t0 = Date.now();
try {
  const r = await loginAccountProtocol(acc, {
    mode: 'purecalc',
    mintTlTries: 1,
  });
  console.log(
    JSON.stringify(
      {
        ok: true,
        ms: Date.now() - t0,
        metaMs: r.meta?.ms,
        auth: !!r.authCookie,
        mint: r.meta?.mint,
        mi: r.meta?.miStatus,
      },
      null,
      2
    )
  );
} catch (e) {
  console.log(
    JSON.stringify(
      {
        ok: false,
        ms: Date.now() - t0,
        metaMs: e.meta?.ms,
        err: String(e.message || e).slice(0, 220),
        mint: e.meta?.mint,
        hops: e.meta?.hops,
      },
      null,
      2
    )
  );
}
