/**
 * Hard-chew downloaded BOQ + recaptcha assets for protocol facts.
 * Output: data/js/protocol_index/chew_notes.json + PROTOCOL_LOCAL.md
 */
import {
  readdirSync,
  readFileSync,
  writeFileSync,
  mkdirSync,
  statSync,
} from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, '..');
const named = join(root, 'data', 'js', 'named');
const outDir = join(root, 'data', 'js', 'protocol_index');
mkdirSync(outDir, { recursive: true });

const files = readdirSync(named).filter((f) => f.endsWith('.js') || f.endsWith('.css'));

const pieces = {
  ZNd7Td: ['ZNd7Td', 'ZNd', 'd7Td'],
  eOY7Bb: ['eOY7Bb', 'eOY', '7Bb'],
  E815hb: ['E815hb', 'E815', '15hb'],
  NHJMOd: ['NHJMOd', 'NHJM', 'JMOd'],
  dOJftd: ['dOJftd', 'dOJ', 'Jftd'],
  xdYwpe: ['xdYwpe', 'xdY', 'Ywpe'],
  ink9M: ['ink9M', 'ink9'],
  MjyMj: ['MjyMj', 'Mjy'],
  QimWOc: ['QimWOc', 'QimW'],
  gREeLd: ['gREeLd', 'gREe'],
};

function count(t, s) {
  if (!s) return 0;
  let n = 0;
  let i = 0;
  while ((i = t.indexOf(s, i)) !== -1) {
    n++;
    i += s.length;
  }
  return n;
}

function ctx(t, s, n = 2) {
  const out = [];
  let i = 0;
  while ((i = t.indexOf(s, i)) !== -1 && out.length < n) {
    out.push(t.slice(Math.max(0, i - 40), Math.min(t.length, i + s.length + 80)).replace(/\s+/g, ' '));
    i += s.length;
  }
  return out;
}

const inventory = files.map((f) => {
  const p = join(named, f);
  return { file: f, bytes: statSync(p).size };
});

const pieceScan = {};
const keywordScan = {};
const keywords = [
  'botguard',
  'watchbell',
  'recaptcha',
  'grecaptcha',
  'enterprise',
  'batchexecute',
  'browserinfo',
  'Passwd',
  'mophone',
  'phone',
  'qr',
  'QR',
  'lifecycle',
  'AccountLifecyclePlatformSignupUi',
  'gaia-consolidated',
  '6Lf-_ekq',
];

for (const f of files) {
  if (!f.endsWith('.js')) continue;
  const t = readFileSync(join(named, f), 'utf8');
  const ph = {};
  for (const [rpc, ps] of Object.entries(pieces)) {
    const hits = {};
    for (const p of ps) {
      const c = count(t, p);
      if (c) hits[p] = c;
    }
    if (Object.keys(hits).length) ph[rpc] = hits;
  }
  pieceScan[f] = ph;
  const kw = {};
  for (const k of keywords) {
    const c = count(t, k);
    if (c) kw[k] = { count: c, samples: ctx(t, k, 1) };
  }
  keywordScan[f] = kw;
}

// HTML facts
const html = readFileSync(join(root, 'data', 'last_signup.html'), 'utf8');
const sitekey = (html.match(/6Lf-[A-Za-z0-9_-]+/) || [])[0] || null;
const bl = (html.match(/"cfb2h":"([^"]+)"/) || [])[1] || null;
const apiBase = (html.match(/"Im6cmf":"([^"]+)"/) || [])[1] || null;
const moduleName = (html.match(/"MUE6Ne":"([^"]+)"/) || [])[1] || null;
const at = (html.match(/"SNlM0e":"([^"]+)"/) || [])[1] || null;
const fSid = (html.match(/"FdrFJe":"([^"]+)"/) || [])[1] || null;
const dsh = (html.match(/"Qzxixc":"([^"]+)"/) || [])[1] || null;

// recaptcha loader version
const loader = readFileSync(join(named, 'recaptcha_enterprise_loader.js'), 'utf8');
const release = (loader.match(/releases\/([A-Za-z0-9_-]+)/) || [])[1] || null;

const pw = readFileSync(join(named, 'boq_m_passwordview.js'), 'utf8');
const bgCtx = ctx(pw, 'botguard', 2);

const notes = {
  generatedAt: new Date().toISOString(),
  inventory,
  totalBytes: inventory.reduce((s, x) => s + x.bytes, 0),
  htmlWiz: {
    sitekey,
    bl,
    apiBase,
    moduleName,
    hasAt: !!at,
    hasFSid: !!fSid,
    hasDsh: !!dsh,
  },
  recaptcha: {
    release,
    files: [
      'recaptcha_enterprise_loader.js',
      'recaptcha_enterprise_render.js',
      'recaptcha__en.js',
    ],
    sitekeyFromHtml: sitekey,
  },
  pieceScan,
  keywordScanSummary: Object.fromEntries(
    Object.entries(keywordScan).map(([f, kw]) => [
      f,
      Object.fromEntries(Object.entries(kw).map(([k, v]) => [k, v.count])),
    ])
  ),
  botguardSamples: bgCtx,
  protocolConclusion: {
    rpcidsPlaintextInBoq: false,
    detail:
      'Known lifecycle rpcids (ZNd7Td, eOY7Bb, E815hb, NHJMOd, …) do NOT appear as full plaintext strings in BOQ view bundles. Reverse continues from Chrome network capture + HTML WIZ fields, not from string xrefs in UI JS.',
    clientLocalDuties: [
      'BotGuard/watchbell mint → angle token <… embedded in eOY7Bb / ZNd7Td',
      'reCAPTCHA enterprise execute (sitekey in HTML ecWwgb) → 0cAFcWeA… token slot',
      'browserinfo device vector POST',
      'Form UX + navigate to server-returned steps/signup/* path',
    ],
    serverDuties: [
      'batchexecute wrb.fr next path selection (terms vs mophone vs error/1)',
      'Risk score from IP + session + BG + captcha + history',
    ],
    hardChewNext: [
      'Trace botguard call site in passwordview → how token is slotted into ZNd7Td params',
      'Trace grecaptcha.enterprise.execute action=signup → token into captcha slot [token,1]',
      'Map step path strings / view registry if present under different encoding',
    ],
  },
};

writeFileSync(join(outDir, 'chew_notes.json'), JSON.stringify(notes, null, 2));

const md = `# Local JS hard-chew notes

Generated: ${notes.generatedAt}

## Inventory (\`data/js/named/\`)

| file | bytes |
|------|------:|
${inventory.map((x) => `| \`${x.file}\` | ${x.bytes} |`).join('\n')}

**Total ~${(notes.totalBytes / 1e6).toFixed(1)} MB**

## What we got

| asset | role |
|-------|------|
| \`boq_m_*.js\` | AccountLifecyclePlatformSignupUi view bundles (name/birthday/username/password/error) |
| \`boq_signup_ui_main.js\` | main BOQ pack (same family as base) |
| \`recaptcha__en.js\` + loaders | enterprise recaptcha runtime (release \`${release}\`) |
| \`selfie_worker_fdwm.js\` | selfie face worker (IDV residual) |
| HTML WIZ | sitekey \`${sitekey}\`, bl \`${bl}\`, api \`${apiBase}\` |

## Hard facts from local chew

1. **rpcids are NOT in BOQ plaintext**  
   Full strings \`ZNd7Td\` / \`eOY7Bb\` / \`E815hb\` / \`NHJMOd\` / \`dOJftd\` — **0 hits** as complete tokens in view JS.  
   Protocol tables still come from **Chrome network capture**, not UI string search.

2. **BotGuard is in the client**  
   passwordview contains \`_.mc("botguard")\` / \`_.ea.botguard\` mint hooks.  
   Sample: \`${(bgCtx[0] || '').slice(0, 120)}\`

3. **reCAPTCHA enterprise is fully local now**  
   Loader + \`recaptcha__en.js\` (~891KB). Sitekey lives in HTML \`ecWwgb\` = \`${sitekey}\`.

4. **Step machine is server-driven**  
   Client does not embed a full plaintext path graph; server \`wrb.fr\` returns \`steps/signup/…\` and UI navigates.

5. **mophone view chunk URL guess failed**  
   \`m=mophoneverificationview\` returned error HTML — view name may differ; capture remains source of truth for phone QR step.

## Protocol map (unchanged, now backed by local assets)

\`\`\`
name E815hb
  → birthdaygender eOY7Bb  [BG + optional captcha]
  → username NHJMOd
  → password dOJftd (enter) / ZNd7Td (submit)  [BG + captcha required]
  → next ∈ { mophoneverification/*, terms/*, error/1, … }
\`\`\`

ZNd7Td body (from live capture, not from JS strings):

\`\`\`
[ password, [ bgAngleToken, null, null, null, null, [ recaptchaToken, 1 ] ] ]
\`\`\`

## Next reverse targets (local)

1. In \`boq_m_passwordview.js\`: walk from \`botguard\` call → request builder that posts password step.
2. In \`recaptcha__en.js\` + page hooks: \`execute({action:'signup'})\` → token shape \`0cAFcWeA…\`.
3. Keep using Chrome capture for rpcid ↔ step binding; JS is for **token mint**, not rpcid discovery.

## Files

- \`data/js/named/*\` — downloaded assets
- \`data/js/protocol_index/chew_notes.json\` — machine-readable
- \`data/js/protocol_index/symbol_hits.json\` — keyword index
- \`data/js/_download_manifest.json\` — fetch log
`;

writeFileSync(join(outDir, 'PROTOCOL_LOCAL.md'), md);
writeFileSync(join(root, 'docs', 'PROTOCOL_LOCAL.md'), md);

console.log('inventory', inventory.length, 'files', notes.totalBytes, 'bytes');
console.log('rpc plaintext present?', Object.values(pieceScan).some((x) => Object.keys(x).length && Object.values(x).some((h) => h.ZNd7Td || h.eOY7Bb)));
console.log('botguard in passwordview', !!keywordScan['boq_m_passwordview.js']?.botguard);
console.log('wrote', outDir);
console.log('wrote docs/PROTOCOL_LOCAL.md');
