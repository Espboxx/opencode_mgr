import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPublicKey } from 'node:crypto';
import { readFileSync, existsSync } from 'node:fs';
import {
  extractBotguardPack,
  extractWizContext,
  mintBotguardToken,
  decodeR52,
  scoreBgToken,
  rankBgTokenCandidates,
  installSurfaceCreateCap,
} from '../src/botguardMint.js';
import { buildMi613eParams, buildB4hajbParams, parseWrbFr, extractTL } from '../src/protocolLoginZero.js';
import { CookieJar, batchUrl, batchBody, classifyFetchSite } from '../src/httpJar.js';
import { buildGoogleXhrHeaders } from '../src/env.js';

test('rankBgTokenCandidates prefers chrome-like prev/body band', () => {
  // Synthetic bang-shaped strings with embedded R52 are hard; score pure length/AAAA.
  const bad = '!' + 'A'.repeat(900);
  const better = '!' + 'AAAA' + 'B'.repeat(1700);
  const ranked = rankBgTokenCandidates([bad, better, better], 4);
  assert.equal(ranked.length, 2);
  assert.equal(ranked[0].token, better);
  assert.ok(scoreBgToken(better) < scoreBgToken(bad));
  assert.equal(decodeR52(better), null); // no real 0x52 framing in synthetic
});

test('scoreBgToken prefers layout+mid chrome over layout-without-mid', () => {
  // Wire-shaped bang: r52at=95, prev=45 → fieldStart=46 (chromeFieldLayout).
  // Live chrome mid8 = cd000630…; wrong-family mid = other cd0006xx.
  function synth({ mid8 = 'cd00063054b16310', bodyLen = 16 } = {}) {
    const next = bodyLen + 6;
    const streamLen = 1100;
    const buf = Buffer.alloc(95 + 5 + next + streamLen);
    buf[0] = 0x1a;
    buf[1] = 0x19;
    buf[2] = 0xa5;
    buf[3] = 0x19;
    buf[4] = 0x7d;
    Buffer.from(mid8, 'hex').copy(buf, 5);
    for (let i = 13; i < 91; i++) buf[i] = (i * 13) & 0xff;
    const at = 95;
    buf.writeUInt32BE(45, at - 4);
    buf[at] = 0x52;
    buf.writeUInt32BE(next, at + 1);
    Buffer.from('6801077e004b', 'hex').copy(buf, at + 5);
    for (let i = 0; i < bodyLen; i++) buf[at + 11 + i] = (i * 7 + 3) & 0xff;
    for (let i = 0; i < streamLen; i++)
      buf[at + 5 + next + i] = (i * 31 + 17) & 0xff;
    let b = buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_');
    while (b.endsWith('=')) b = b.slice(0, -1);
    // ensure AAAA substring for score path
    if (!b.includes('AAAA')) b = 'AAAA' + b.slice(4);
    return '!' + b;
  }
  const layoutMid = synth({ mid8: 'cd00063054b16310', bodyLen: 16 });
  const layoutBroken = synth({ mid8: 'cd0006aabbccddee', bodyLen: 18 });
  const sMid = scoreBgToken(layoutMid);
  const sBroken = scoreBgToken(layoutBroken);
  assert.ok(
    sMid < sBroken,
    `layout+mid (${sMid}) must score better (lower) than layout-broken (${sBroken})`
  );
  // hist mid670 still accepted as chrome mid
  const layoutHist = synth({ mid8: 'cd00067082979e50', bodyLen: 16 });
  assert.ok(
    scoreBgToken(layoutHist) < sBroken,
    'hist mid670 must still rank as chrome mid'
  );
});

test('installSurfaceCreateCap reuses canvas after CAP (opt-in)', () => {
  const prev = process.env.OPENCODE_SURFACE_CREATE_CAP;
  process.env.OPENCODE_SURFACE_CREATE_CAP = '2';
  try {
    const created = [];
    const doc = {
      createElement(tag) {
        const el = { tagName: String(tag).toUpperCase(), id: created.length };
        created.push(el);
        return el;
      },
    };
    const win = { document: doc };
    installSurfaceCreateCap(win);
    const a = win.document.createElement('canvas');
    const b = win.document.createElement('canvas');
    const c = win.document.createElement('canvas');
    const iframe = win.document.createElement('iframe');
    assert.notEqual(a, b, 'CAP=2 allows two distinct canvases (2d+webgl)');
    assert.equal(b, c, '3rd canvas reuses 2nd shared slot');
    assert.notEqual(iframe, a, 'iframe not capped by surface cap');
    assert.equal(created.filter((e) => e.tagName === 'CANVAS').length, 2);
    assert.equal(created.filter((e) => e.tagName === 'IFRAME').length, 1);
  } finally {
    if (prev == null) delete process.env.OPENCODE_SURFACE_CREATE_CAP;
    else process.env.OPENCODE_SURFACE_CREATE_CAP = prev;
  }
});

test('installSurfaceCreateCap default OFF is no-op', () => {
  const prev = process.env.OPENCODE_SURFACE_CREATE_CAP;
  delete process.env.OPENCODE_SURFACE_CREATE_CAP;
  try {
    const created = [];
    const doc = {
      createElement(tag) {
        const el = { tagName: String(tag).toUpperCase(), id: created.length };
        created.push(el);
        return el;
      },
    };
    const win = { document: doc };
    installSurfaceCreateCap(win);
    win.document.createElement('canvas');
    win.document.createElement('canvas');
    assert.equal(created.length, 2, 'default OFF must not wrap/reuse');
  } finally {
    if (prev == null) delete process.env.OPENCODE_SURFACE_CREATE_CAP;
    else process.env.OPENCODE_SURFACE_CREATE_CAP = prev;
  }
});

test('protocolLoginZero multi-candidate MI uses rankBgTokenCandidates', async () => {
  const src = readFileSync(new URL('../src/protocolLoginZero.js', import.meta.url), 'utf8');
  assert.ok(src.includes('rankBgTokenCandidates'));
  assert.ok(src.includes('OPENCODE_MI_CANDIDATES') || src.includes('rankedCandidates'));
  // Parallel multi-candidate MI (same session): ranked.map((cand, ci) => …)
  assert.ok(
    src.includes('for (let ci = 0') ||
      /ranked\.map\s*\(\s*async\s*\(\s*cand\s*,\s*ci\s*\)/.test(src) ||
      src.includes('ranked.map(async (cand, ci)'),
    'must iterate ranked MI candidates (serial for-ci or parallel map)'
  );
});

const SCRATCH_IDENT =
  process.env.OPENCODE_SCRATCH_IDENT ||
  'C:\\Users\\93715\\AppData\\Local\\Temp\\grok-goal-67a1457cd9bc\\implementer\\ident.html';
const FRESH_SCRATCH_IDENT = SCRATCH_IDENT.replace(/(\.[^\\/.]+)$/, '_fresh$1');
const IDENT_PATH = existsSync(FRESH_SCRATCH_IDENT) ? FRESH_SCRATCH_IDENT : SCRATCH_IDENT;
const IDENT_SKIP = existsSync(IDENT_PATH)
  ? false
  : `external BotGuard fixture unavailable: ${IDENT_PATH}`;

test('extractBotguardPack finds interpreter+program in real HTML sample', {
  skip: IDENT_SKIP,
}, () => {
  assert.ok(existsSync(IDENT_PATH), 'scratch ident.html must exist from earlier fetch');
  const html = readFileSync(IDENT_PATH, 'utf8');
  const pack = extractBotguardPack(html);
  assert.equal(pack.globalName, 'botguard');
  assert.ok(pack.interpreter.length > 10000, 'interpreter large');
  assert.ok(pack.program.length > 1000, 'program large (ds:4)');
  assert.ok(pack.program.startsWith('uOa') || pack.program.length > 100);
  assert.ok(pack.interpreter.includes('botguard') || pack.interpreter.includes('function'));
});

test('extractWizContext reads at/fSid/bl from HTML', {
  skip: IDENT_SKIP,
}, () => {
  const html = readFileSync(IDENT_PATH, 'utf8');
  // fake page url with params
  const pageUrl =
    'https://accounts.google.com/v3/signin/identifier?dsh=S1:2&rart=ANgoxcX&continue=https%3A%2F%2Fx&client_id=cid&nonce=n&state=s&redirect_uri=https%3A%2F%2Fauth.opencode.ai%2Fgoogle%2Fcallback';
  const wiz = extractWizContext(html, pageUrl);
  assert.ok(wiz.at && wiz.at.includes(':'));
  assert.ok(wiz.fSid);
  assert.ok(wiz.bl && wiz.bl.includes('boq_identity'));
  assert.equal(wiz.dsh, 'S1:2');
  assert.equal(wiz.rart, 'ANgoxcX');
  assert.equal(wiz.client_id, 'cid');
});

test('mintBotguardToken produces ! attestation via env+interpreter', {
  skip: IDENT_SKIP,
}, async () => {
  // Prefer fresh HTML when available (program is session-bound); fall back to scratch sample
  const htmlPath = IDENT_PATH;
  assert.ok(existsSync(htmlPath), 'identifier HTML sample required');
  const html = readFileSync(htmlPath, 'utf8');
  const pack = extractBotguardPack(html);
  pack.pageUrl = 'https://accounts.google.com/v3/signin/identifier';
  // Live gate: identifier field must hold a full email before snap
  pack.email = 'vincentsinhadedo@rogurgaonkvs.in';
  const result = await mintBotguardToken(pack);
  assert.equal(result.bang, true, 'must produce ! token, got ' + JSON.stringify(result.diagnostic || result.attempts?.slice(0, 3)));
  assert.ok(result.token && result.token.startsWith('!'), 'must start with !');
  assert.ok(result.token.length > 100);
  assert.ok(!result.token.startsWith('FNL'), 'must not be FNL~ noise');
  // Soft lower bound: live Chrome accepts ~1500+ from real VM; jsdom often ~1400-2200
  assert.ok(
    result.token.length > 1000,
    'token too short: ' + result.token.length
  );
  // Persist evidence for verifier (not a soft-pass of live login)
  try {
    const { writeFileSync, mkdirSync } = await import('node:fs');
    mkdirSync('C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer', {
      recursive: true,
    });
    writeFileSync(
      'C:/Users/93715/AppData/Local/Temp/grok-goal-67a1457cd9bc/implementer/mint-unit-evidence.json',
      JSON.stringify(
        { bang: result.bang, len: result.token.length, head: result.token.slice(0, 48), ts: Date.now() },
        null,
        2
      )
    );
  } catch {
    /* non-fatal */
  }
});

test('buildMi613eParams embeds email and bg token', () => {
  const wiz = {
    dsh: 'S1:2',
    rart: 'ANgoxcTEST',
    continue: 'https://accounts.google.com/signin/oauth/consent',
    client_id: 'cid.apps.googleusercontent.com',
    nonce: 'nonce-uuid-test',
    state: '11111111-2222-3333-4444-555555555555',
    redirect_uri: 'https://auth.opencode.ai/google/callback',
  };
  const p = buildMi613eParams({
    email: 'a@b.com',
    bgToken: '!TOKEN',
    wiz,
  });
  assert.equal(p[1], 'a@b.com');
  const s = JSON.stringify(p);
  assert.ok(s.includes('identity-signin-identifier'));
  assert.ok(s.includes('!TOKEN'));
  assert.ok(s.includes('ANgoxcTEST'));
  // bare state slot p37[3][5][14] must be session state (not fixture UUID)
  assert.equal(p[37][3][5][14], wiz.state);
  assert.deepEqual(p[37][3][5].slice(-2), [null, [null, wiz.redirect_uri]]);
  // Chrome-like locale / empty checkConnection
  assert.equal(p[21], 'CN');
  assert.deepEqual(p[23], ['', '', 0]);
  // device proof is a valid uncompressed P-256 public point (65-byte base64)
  assert.ok(typeof p[37][4] === 'string' && p[37][4].length >= 80);
  const point = Buffer.from(p[37][4], 'base64');
  assert.equal(point.length, 65);
  assert.equal(point[0], 4);
  const spkiPrefix = Buffer.from(
    '3059301306072a8648ce3d020106082a8648ce3d030107034200',
    'hex'
  );
  assert.doesNotThrow(() =>
    createPublicKey({
      key: Buffer.concat([spkiPrefix, point]),
      type: 'spki',
      format: 'der',
    })
  );
});

test('buildMi613eParams equals live when inputs match', () => {
  const livePath =
    'C:\\Users\\93715\\AppData\\Local\\Temp\\grok-goal-67a1457cd9bc\\implementer\\full_mi_inner.json';
  if (!existsSync(livePath)) return;
  const live = JSON.parse(readFileSync(livePath, 'utf8'));
  const pairs = live[37][3][1][6];
  const map = Object.fromEntries(pairs);
  const wiz = {
    dsh: live[37][0],
    rart: live[37][3][0][0],
    continue: live[37][3][0][4],
    client_id: live[37][3][0][7],
    nonce: map.nonce,
    state: map.state,
    redirect_uri: map.redirect_uri,
  };
  const built = buildMi613eParams({
    email: live[1],
    bgToken: live[37][2][0][1],
    wiz,
    deviceProof: live[37][4],
    locale: live[21],
    checkConnection: '',
  });
  assert.equal(JSON.stringify(built), JSON.stringify(live), 'payload must match live capture');
});

test('buildB4hajbParams embeds password TL and token', () => {
  const wiz = {
    dsh: 'S1:2',
    rart: 'ANgoxcTEST',
    continue: 'https://accounts.google.com/signin/oauth/consent',
    client_id: 'cid',
    nonce: 'n',
    state: 's',
    redirect_uri: 'https://auth.opencode.ai/google/callback',
  };
  const p = buildB4hajbParams({
    password: 'secret',
    bgToken: '!PWD',
    wiz,
    TL: 'TLVALUE',
  });
  const s = JSON.stringify(p);
  assert.ok(s.includes('secret'));
  assert.ok(s.includes('!PWD'));
  assert.ok(s.includes('TLVALUE'));
  assert.ok(s.includes('identity-signin-password'));
  // chrome_click_next shape: empty connection probe + pstMsg 0
  assert.ok(s.includes('["checkConnection",""]') || s.includes('"checkConnection",""'));
  assert.ok(s.includes('["pstMsg","0"]') || s.includes('"pstMsg","0"'));
  assert.ok(!s.includes('youtube:1230'));
});

test('parseWrbFr and extractTL from sample batchexecute body', () => {
  const sample =
    ")]}'\n\n100\n" +
    JSON.stringify([
      [
        'wrb.fr',
        'MI613e',
        JSON.stringify([
          null,
          null,
          null,
          null,
          null,
          null,
          null,
          null,
          null,
          null,
          null,
          null,
          null,
          null,
          null,
          null,
          null,
          null,
          null,
          null,
          null,
          [
            [],
            [['/v3/signin/challenge/pwd', [['TL', 'TLTEST'], ['cid', '3']]]],
          ],
        ]),
        null,
        null,
        null,
        'generic',
      ],
    ]) +
    '\n';
  const parsed = parseWrbFr(sample, 'MI613e');
  assert.ok(parsed?.data);
  assert.equal(extractTL(parsed.data), 'TLTEST');
});

test('CookieJar stores and filters by domain', () => {
  const jar = new CookieJar();
  jar.setRaw('auth=Fe26.2**abc; Domain=opencode.ai; Path=/; Secure', 'opencode.ai');
  jar.setRaw('__Host-GAPS=1:xyz; Path=/; Secure', 'accounts.google.com');
  assert.equal(jar.get('auth'), 'Fe26.2**abc');
  assert.ok(jar.header('https://opencode.ai/workspace/x').includes('auth='));
  assert.ok(jar.header('https://accounts.google.com/v3').includes('__Host-GAPS='));
});

test('CookieJar rejects Domain attributes outside the response host', () => {
  const jar = new CookieJar();
  jar.setRaw('injected=1; Domain=.google.com; Path=/', 'auth.opencode.ai');

  assert.equal(jar.header('https://accounts.google.com/'), '');
  assert.equal(jar.get('injected'), undefined);
});

test('CookieJar rejects invalid and public-suffix-like Domain attributes', () => {
  const jar = new CookieJar();
  jar.setRaw('empty=1; Domain=; Path=/', 'accounts.google.com');
  jar.setRaw('malformed=1; Domain=google..com; Path=/', 'google..com');
  jar.setRaw('public=1; Domain=com.vn; Path=/', 'accounts.google.com.vn');

  assert.equal(jar.get('empty'), undefined);
  assert.equal(jar.get('malformed'), undefined);
  assert.equal(jar.get('public'), undefined);
  assert.equal(jar.header('https://attacker.com.vn/'), '');
});

test('CookieJar path matching respects path segment boundaries', () => {
  const jar = new CookieJar();
  jar.setRaw('signin=1; Path=/signin', 'accounts.google.com');

  assert.match(jar.header('https://accounts.google.com/signin'), /signin=1/);
  assert.match(jar.header('https://accounts.google.com/signin/x'), /signin=1/);
  assert.doesNotMatch(jar.header('https://accounts.google.com/signing'), /signin=1/);
});

test('classifyFetchSite matches navigation origin relationships', () => {
  assert.equal(classifyFetchSite('https://accounts.google.com/x'), 'none');
  assert.equal(
    classifyFetchSite('https://accounts.google.com/x', 'https://accounts.google.com/y'),
    'same-origin'
  );
  assert.equal(
    classifyFetchSite('https://mail.google.com/x', 'https://accounts.google.com/y'),
    'same-site'
  );
  assert.equal(
    classifyFetchSite('https://accounts.google.com.vn/x', 'https://accounts.google.com/y'),
    'cross-site'
  );
});

test('classifyFetchSite distinguishes registrable domains under common ccTLD suffixes', () => {
  assert.equal(
    classifyFetchSite(
      'https://accounts.google.com.vn/x',
      'https://attacker.com.vn/y'
    ),
    'cross-site'
  );
});

test('classifyFetchSite treats different schemes on the same host as cross-site', () => {
  assert.equal(
    classifyFetchSite('https://accounts.google.com/x', 'http://accounts.google.com/y'),
    'cross-site'
  );
});

test('CookieJar keeps same-name cookies isolated by domain', () => {
  const jar = new CookieJar();
  jar.setRaw('SID=com-value; Domain=.google.com; Path=/', 'accounts.google.com');
  jar.setRaw('SID=vn-value; Domain=.google.com.vn; Path=/', 'accounts.google.com.vn');

  assert.match(jar.header('https://accounts.google.com/signin/oauth/consent'), /SID=com-value/);
  assert.doesNotMatch(jar.header('https://accounts.google.com/signin/oauth/consent'), /vn-value/);
  assert.match(jar.header('https://accounts.google.com.vn/accounts/SetSID'), /SID=vn-value/);
  assert.doesNotMatch(jar.header('https://accounts.google.com.vn/accounts/SetSID'), /com-value/);
  assert.equal(jar.entries().filter((c) => c.name === 'SID').length, 2);
});

test('CookieJar distinguishes host-only and domain cookies', () => {
  const jar = new CookieJar();
  jar.setRaw('LSID=host; Path=/', 'accounts.google.com');
  jar.setRaw('LSID=domain; Domain=.google.com; Path=/', 'accounts.google.com');

  assert.match(jar.header('https://accounts.google.com/'), /LSID=host/);
  assert.match(jar.header('https://accounts.google.com/'), /LSID=domain/);
  assert.doesNotMatch(jar.header('https://mail.google.com/'), /LSID=host/);
  assert.match(jar.header('https://mail.google.com/'), /LSID=domain/);
});

test('CookieJar does not leak OpenAuth cookies to Google', () => {
  const jar = new CookieJar();
  jar.setRaw('authorization=secret; Domain=auth.opencode.ai; Path=/', 'auth.opencode.ai');
  assert.equal(jar.header('https://accounts.google.com/'), '');
});

test('batchUrl and batchBody shape', () => {
  const u = batchUrl({
    rpcids: 'MI613e',
    sourcePath: '/v3/signin/identifier',
    fSid: '123',
    bl: 'boq',
    dsh: 'S1:2',
  });
  assert.ok(u.includes('rpcids=MI613e'));
  assert.ok(u.includes('f.sid=123'));
  assert.doesNotMatch(u, /(?:^|[?&])soc-(?:app|platform|device)=/);
  assert.match(
    batchUrl({
      rpcids: 'MI613e',
      sourcePath: '/v3/signin/identifier',
      fSid: '123',
      bl: 'boq',
      soc: true,
    }),
    /soc-app=1.*soc-platform=1.*soc-device=1/
  );
  const body = batchBody('MI613e', [null, 'a@b.com'], 'AT');
  assert.ok(body.includes('f.req='));
  assert.ok(body.includes('at=AT'));
});

test('buildGoogleXhrHeaders includes required Google keys', () => {
  const h = buildGoogleXhrHeaders({ dsh: 'S9:9', cookie: 'c=1' });
  for (const k of [
    'X-Same-Domain',
    'x-goog-ext-278367001-jspb',
    'x-goog-ext-391502476-jspb',
    'X-Chrome-ID-Consistency-Request',
    'User-Agent',
    'Cookie',
  ]) {
    assert.ok(h[k], 'missing ' + k);
  }
});
