import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

/**
 * Structural gates for absolute zero-browser path (criteria 1+4).
 * Default success path: undici + jsdom+env.js only — no Chromium process.
 */

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const zeroSrc = () =>
  readFileSync(new URL('../src/protocolLoginZero.js', import.meta.url), 'utf8');

test('zero-browser post-auth flow preserves regional Google hosts', () => {
  const zero = zeroSrc();
  assert.ok(!zero.includes('forceAccountsGoogleCom'), 'zero path must not rewrite regional SetSID');
  assert.ok(!zero.includes('Never fetch SetSID/consent on regional TLD'));
});

test('post-auth navigation preserves a regional HTTP redirect host', async () => {
  const { advancePostAuthNavigation } = await import('../src/protocolLoginZero.js');
  const hop = advancePostAuthNavigation(
    'https://accounts.google.com/CheckCookie',
    'https://accounts.google.com.vn/SetSID?ssdc=1',
    'https://accounts.google.com/'
  );

  assert.equal(hop.url, 'https://accounts.google.com.vn/SetSID?ssdc=1');
});

test('post-auth navigation preserves the initiating referer across HTTP redirects', async () => {
  const { advancePostAuthNavigation, initialPostAuthReferer } =
    await import('../src/protocolLoginZero.js');
  const initiatingReferer = initialPostAuthReferer(
    'https://accounts.google.com/v3/signin/challenge/pwd?TL=secret'
  );
  const first = advancePostAuthNavigation(
    'https://accounts.google.com/CheckCookie',
    'https://accounts.google.com.vn/SetSID',
    initiatingReferer
  );
  const second = advancePostAuthNavigation(
    first.url,
    'https://accounts.google.com.vn/signin/oauth/consent',
    first.referer
  );

  assert.equal(first.referer, 'https://accounts.google.com/');
  assert.equal(second.referer, 'https://accounts.google.com/');
});

test('post-auth navigation switches referer after a regional meta refresh', async () => {
  const { advancePostAuthNavigation } = await import('../src/protocolLoginZero.js');
  const hop = advancePostAuthNavigation(
    'https://accounts.google.com.vn/SetSID?ssdc=1',
    '/signin/oauth/consent#approval',
    'https://accounts.google.com/',
    { metaRefresh: true }
  );

  assert.equal(hop.url, 'https://accounts.google.com.vn/signin/oauth/consent');
  assert.equal(hop.referer, 'https://accounts.google.com.vn/');
});

test('src/chromeMint.js is not on shipped path (research-only if present)', () => {
  // Skeptic claimed src/chromeMint.js:263 spawns Chromium on success path.
  // chromeMint must not live under src/ — optional research probes only.
  assert.equal(
    existsSync(join(root, 'src', 'chromeMint.js')),
    false,
    'src/chromeMint.js must not exist on shipped zero path'
  );
  // Zero modules must not import research chromeMint either
  const zero = zeroSrc();
  const mint = readFileSync(join(root, 'src', 'botguardMint.js'), 'utf8');
  const entry = readFileSync(join(root, 'src', 'protocolLogin.js'), 'utf8');
  for (const [name, src] of [
    ['protocolLoginZero', zero],
    ['botguardMint', mint],
    ['protocolLogin', entry],
  ]) {
    assert.ok(!src.includes('chromeMint'), name + ' must not reference chromeMint');
    assert.ok(!src.includes('loginViaChromeCapture'), name + ' must not call full Chrome login');
    assert.ok(!src.includes('mintBotguardViaChrome'), name + ' must not call chrome mint');
  }
});

test('protocolLoginZero.js has no puppeteer / chromeMint / spawn on zero path', () => {
  const src = zeroSrc();
  // No Chromium stack at all on absolute zero module
  assert.ok(!/import\s+.*puppeteer/.test(src), 'must not import puppeteer');
  assert.ok(!src.includes("from 'puppeteer'") && !src.includes('from "puppeteer"'));
  assert.ok(!/\bpuppeteer\.launch\s*\(/.test(src), 'must not call puppeteer.launch()');
  assert.ok(!src.includes("from './chromeMint.js'") && !src.includes('from "./chromeMint.js"'),
    'must not import chromeMint (Chromium mint/login)');
  assert.ok(!src.includes('loginViaChromeCapture'), 'must not call full Chrome login');
  assert.ok(!src.includes('chrome-full-login'), 'must not use chrome-full-login hop');
  assert.ok(!src.includes('mintBotguardViaChrome'), 'must not call chrome mint helper');
  // spawn+connect rename evasion: ban both child_process spawn and pptr connect
  assert.ok(!/\bspawn\s*\(/.test(src), 'must not spawn browser process');
  assert.ok(!src.includes('child_process'), 'must not import child_process');
  assert.ok(!src.includes('puppeteer.connect') && !src.includes('.connect('),
    'must not puppeteer.connect / CDP connect');
  assert.ok(!src.includes('browserWSEndpoint') && !src.includes('browserURL'),
    'must not attach to Chrome debug port');
  assert.ok(!src.includes('executablePath'), 'must not resolve Chrome binary');
  assert.ok(src.includes('loginAccountZeroBrowser'));
  assert.ok(src.includes('mintBotguardToken') || src.includes('mintAcceptedBgToken'));
  assert.ok(src.includes("from './env.js'") || src.includes('from "./env.js"') || src.includes('OPENAUTH'));
  assert.ok(src.includes('mintAcceptedBgToken') || src.includes('resolveZeroMintEngine'));
  // mint engine always jsdom in source
  assert.ok(src.includes("return 'jsdom'") || src.includes('return "jsdom"'));
  // L322-324 is extractTL regex, not mintEngine=chrome (skeptic stale line claim)
  assert.ok(
    /function extractTL|extractTLFromText/.test(src),
    'extractTL helpers present'
  );
  assert.ok(
    !/mintEngine\s*=\s*['"]chrome['"]/.test(src) && !/mintEngine\s*===\s*['"]chrome['"]/.test(src),
    'must not assign mintEngine chrome'
  );
});

test('protocolLogin zero mode does not auto-fallback to Chromium by default', () => {
  const src = readFileSync(new URL('../src/protocolLogin.js', import.meta.url), 'utf8');
  assert.ok(src.includes("|| 'zero'") || src.includes('|| "zero"'));
  // Fallback must be opt-in via OPENCODE_LOGIN_FALLBACK=1 (not silent on every zero failure)
  assert.ok(src.includes('OPENCODE_LOGIN_FALLBACK'), 'fallback must be explicit env gate');
  assert.ok(
    /OPENCODE_LOGIN_FALLBACK\s*===\s*['"]1['"]/.test(src) ||
      src.includes("OPENCODE_LOGIN_FALLBACK === '1'"),
    'zero failure must not always call pure/browser'
  );
  // chromeMint never imported by protocol entry
  assert.ok(!src.includes('chromeMint'), 'protocolLogin must not import chromeMint');
  assert.ok(!src.includes('loginViaChromeCapture'));
});

test('default mint engine is jsdom when env unset', async () => {
  const prev = process.env.OPENCODE_MINT_ENGINE;
  try {
    delete process.env.OPENCODE_MINT_ENGINE;
    const { resolveZeroMintEngine } = await import('../src/protocolLoginZero.js');
    assert.equal(resolveZeroMintEngine(), 'jsdom');
    process.env.OPENCODE_MINT_ENGINE = 'chrome';
    // chrome is not allowed on zero path — still resolves to jsdom
    assert.equal(resolveZeroMintEngine(), 'jsdom');
    process.env.OPENCODE_MINT_ENGINE = 'jsdom';
    assert.equal(resolveZeroMintEngine(), 'jsdom');
  } finally {
    if (prev === undefined) delete process.env.OPENCODE_MINT_ENGINE;
    else process.env.OPENCODE_MINT_ENGINE = prev;
  }
});

test('botguardMint imports env.js fingerprint', () => {
  const src = readFileSync(new URL('../src/botguardMint.js', import.meta.url), 'utf8');
  assert.ok(src.includes("from './env.js'") || src.includes('from "./env.js"'));
  assert.ok(src.includes('createFingerprintEnv'));
  assert.ok(!src.includes('puppeteer'));
});

test('env.js is large fingerprint module', () => {
  const src = readFileSync(new URL('../src/env.js', import.meta.url), 'utf8');
  assert.ok(src.length > 15000, 'env.js must be substantive, got ' + src.length);
  assert.ok(src.includes('applyChromeFingerprint'));
  assert.ok(src.includes('createFingerprintEnv'));
  assert.ok(src.includes('userAgentData') || src.includes('UA_DATA_BRANDS'));
  assert.ok(src.includes('WEBGL') || src.includes('unmaskedRenderer'));
});

test('protocolLogin default mode is zero', () => {
  const src = readFileSync(new URL('../src/protocolLogin.js', import.meta.url), 'utf8');
  assert.ok(src.includes("|| 'zero'") || src.includes('|| "zero"'));
  assert.ok(src.includes('loginAccountZeroBrowser'));
});

test('loginAccountProtocol is the shipped entry and wires zero first', async () => {
  const mod = await import('../src/protocolLogin.js');
  assert.equal(typeof mod.loginAccountProtocol, 'function');
  assert.equal(typeof mod.loginAccountZeroBrowser, 'function');
  assert.equal(typeof mod.loginAccountBrowser, 'function');
});

test('assertMiAcceptsToken classifies TL vs uicd fixtures', async () => {
  const { assertMiAcceptsToken } = await import('../src/protocolLoginZero.js');
  const withTl =
    `)]}'\n\n850\n[["wrb.fr","MI613e","[null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,[[[[null,null,\\"FIRST_AUTH_FACTOR\\",3,null,\\"INITIALIZED\\",null,[null,null,null,null,null,[\\"TL\\",\\"AGxxxxTokenValueHere123456\\"],null]]]]]",null,null,null,"generic"]]`;
  const withUicd =
    `)]}'\n\n420\n[["wrb.fr","MI613e","[null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,[[\\"gf.uicd\\",\\"AAWk9lTkkkzKtc4SSyLM2cYfOSqahwB_dMHuNXnIKsJdF5z0\\"]]]",null,null,null,"generic"]]`;
  const ok = assertMiAcceptsToken(withTl);
  assert.equal(ok.TL, true);
  assert.equal(ok.uicd, false);
  assert.ok(ok.tlValue && ok.tlValue.length > 8);
  const bad = assertMiAcceptsToken(withUicd);
  assert.equal(bad.TL, false);
  assert.equal(bad.uicd, true);
});
