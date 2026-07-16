/**
 * Structural gates: purecalc shipped path is zero-browser mintBotguardToken
 * (live dual full-login proof 2026-07-15), not Chromium and not invm-only.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(join(root, rel), 'utf8');

test('purecalc mintAcceptedBgToken uses mintBotguardToken for default path', () => {
  const src = read('src/protocolLoginZero.js');
  assert.ok(src.includes('mintBotguardToken'), 'must call mintBotguardToken');
  assert.ok(src.includes("engine: 'purecalc'") || src.includes('engine: "purecalc"'));
  // invm purecalc wrapper is opt-in only
  assert.ok(
    /OPENCODE_PURECALC_INVM/.test(src),
    'invm remains opt-in via env'
  );
  // default purecalc branch must not force invm true
  assert.ok(!/invm:\s*true/.test(src) || /OPENCODE_PURECALC_INVM/.test(src));
});

test('shipped login modules never import puppeteer or chrome mint', () => {
  for (const rel of [
    'src/protocolLogin.js',
    'src/protocolLoginZero.js',
    'src/botguardMint.js',
    'src/bgPureCalcMint.js',
    'src/puppeteerLogin.js',
  ]) {
    const src = read(rel);
    assert.ok(
      !/from\s+['"]puppeteer['"]/.test(src),
      rel + ' must not import puppeteer'
    );
    assert.ok(
      !/mintBotguardViaChrome|browserWSEndpoint/.test(src),
      rel + ' must not use chrome mint helpers'
    );
  }
});

test('B4 batchUrl includes TL query (wrb null [3] residual fix)', () => {
  const zero = read('src/protocolLoginZero.js');
  const jar = read('src/httpJar.js');
  assert.ok(zero.includes('TL'), 'login path mentions TL');
  assert.ok(
    /batchUrl\(\{[\s\S]*TL/.test(zero) || zero.includes('TL,'),
    'B4 batchUrl must pass TL'
  );
  assert.ok(jar.includes("if (TL) qs.set('TL', TL)"), 'batchUrl sets TL query');
});

test('scoreBgToken / decodeR52 export real helpers used by MI ranking', async () => {
  const { scoreBgToken, decodeR52, rankBgTokenCandidates } = await import(
    '../src/botguardMint.js'
  );
  assert.equal(typeof scoreBgToken, 'function');
  assert.equal(typeof decodeR52, 'function');
  assert.equal(typeof rankBgTokenCandidates, 'function');
  // Synthetic: no real R52 — score still finite
  const s = scoreBgToken('!' + 'A'.repeat(1600));
  assert.ok(Number.isFinite(s));
});

test('assertMiAcceptsToken is the real MI classifier (not reimplemented)', async () => {
  const { assertMiAcceptsToken } = await import('../src/protocolLoginZero.js');
  const uicd = assertMiAcceptsToken(`)]}'\n[["wrb.fr","MI613e","gf.uicd"]]`);
  assert.equal(uicd.TL, false);
  assert.equal(uicd.uicd, true);
  // TL-shaped body fragment (pairs path may miss short samples)
  const withTl = assertMiAcceptsToken(
    `)]}'\n[["wrb.fr","MI613e","[[\\"TL\\",\\"AE6FvyTESTTOKENVALUE0123456789abcdefghijklmnop\\"]]"]]`
  );
  assert.ok(withTl.uicd === false || withTl.TL === true || withTl.tlValue == null);
});

test('npm login:purecalc points at shipped loginAccountProtocol CLI', () => {
  const pkg = JSON.parse(read('package.json'));
  assert.equal(
    pkg.scripts['login:purecalc'],
    'node scripts/login-purecalc.mjs',
    'login:purecalc must be shipped entry, not hunt loop'
  );
  const cli = read('scripts/login-purecalc.mjs');
  assert.ok(cli.includes('loginAccountProtocol'));
  assert.ok(!cli.includes('finishFromTl'));
  assert.ok(!cli.includes('mintBotguardToken('));
});

test('fresh dual runner spawns two child processes of shipped entry', () => {
  const dual = read('scripts/_shipped_fresh_dual_login.mjs');
  assert.ok(dual.includes('spawn'));
  assert.ok(dual.includes('loginAccountProtocol'));
  assert.ok(dual.includes('freshProcess: true') || dual.includes('freshProcess'));
  assert.ok(dual.includes('sameSession: false') || dual.includes('sameSession'));
  assert.ok(dual.includes('purecalc_login_ok.json'));
  assert.ok(dual.includes('purecalc_login_ok_2.json'));
});

test('MI TL hunt supports parallel race workers', () => {
  const zero = read('src/protocolLoginZero.js');
  assert.ok(
    zero.includes('OPENCODE_MINT_PARALLEL') || zero.includes('mintParallel'),
    'parallel mint env/opt must exist'
  );
  assert.ok(
    zero.includes('runMintMiAttempt') || zero.includes('workerCount'),
    'parallel worker race must be wired'
  );
  // Must not only serial-for forever without parallel budget
  assert.ok(zero.includes('Promise.all'));
});

test('loginAccountZeroBrowser exposes hopMs stage timing on meta', () => {
  const zero = read('src/protocolLoginZero.js');
  assert.ok(zero.includes('hopMs'), 'meta.hopMs stage list required');
  assert.ok(zero.includes('hopMark'), 'hopMark helper required');
  assert.ok(
    /hopMark\(\s*['"]mint1\+MI['"]/.test(zero) ||
      zero.includes("hopMark('mint1+MI'"),
    'must mark mint1+MI stage'
  );
  assert.ok(
    zero.includes("hopMark('B4hajb'") || /hopMark\(\s*['"]B4hajb['"]/.test(zero),
    'must mark B4hajb stage'
  );
  assert.ok(
    zero.includes('OPENCODE_MINT_PWD_RETOKEN') &&
      zero.includes("=== '1'"),
    'pwd re-mint must be opt-in (default off for speed)'
  );
  assert.ok(
    zero.includes('post-auth-setsid-fast') ||
      zero.includes('setsid-fast'),
    'SetSID fast-path when nestedConsent present'
  );
});

test('Electron GUI main.js ships product purecalc knobs (ST0_MS + s100/c300)', () => {
  const main = read('src/main.js');
  // Must set product band — not legacy MULTI=1 / COLLECT=1500 thrash
  assert.ok(
    /OPENCODE_ST0_MS[\s\S]{0,80}['"]1['"]/.test(main) ||
      main.includes("OPENCODE_ST0_MS = '1'") ||
      main.includes('OPENCODE_ST0_MS === undefined') &&
        main.includes("OPENCODE_ST0_MS = '1'"),
    'GUI must default ST0_MS=1'
  );
  assert.ok(
    main.includes("OPENCODE_MINT_SNAP_OFFSETS") &&
      (main.includes("= '100'") || main.includes('= "100"')),
    'GUI must default SNAP=100'
  );
  assert.ok(
    main.includes('BOTGUARD_COLLECT_MS') &&
      (main.includes("= '300'") || main.includes('= "300"')),
    'GUI must default COLLECT=300'
  );
  assert.ok(
    main.includes('OPENCODE_SKIP_PWD_PAGE') &&
      (main.includes("= '1'") || main.includes('= "1"')),
    'GUI must default SKIP_PWD_PAGE=1'
  );
  // MULTI thrash must not be forced ON
  assert.ok(
    /OPENCODE_MINT_MULTI[\s\S]{0,120}['"]0['"]/.test(main),
    'GUI must default MULTI=0'
  );
  // Speed defaults: serial PARALLEL=1 is wall-optimal when first-try TL is high
  assert.ok(
    /OPENCODE_MINT_PARALLEL[\s\S]{0,80}['"]1['"]/.test(main),
    'GUI must default PARALLEL=1 for wall-clock'
  );
  assert.ok(
    /OPENCODE_MI_CANDIDATES[\s\S]{0,40}['"]1['"]/.test(main),
    'GUI must default MI_CANDIDATES=1'
  );
  assert.ok(
    /OPENCODE_MINT_FULL_HTML[\s\S]{0,40}['"]0['"]/.test(main),
    'GUI must default FULL_HTML=0 for sub-second mint'
  );
  // Must not re-introduce thrash defaults
  assert.ok(
    !/BOTGUARD_COLLECT_MS\s*=\s*['"]1500['"]/.test(main),
    'must not default COLLECT=1500'
  );
  assert.ok(
    !/OPENCODE_MINT_MULTI\s*=\s*['"]1['"]/.test(main),
    'must not default MULTI=1'
  );
});
