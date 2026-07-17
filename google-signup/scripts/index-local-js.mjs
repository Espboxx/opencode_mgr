/**
 * Index protocol symbols in downloaded BOQ / recaptcha JS under data/js/named.
 */
import { readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const named = join(__dirname, '..', 'data', 'js', 'named');
const outDir = join(__dirname, '..', 'data', 'js', 'protocol_index');
mkdirSync(outDir, { recursive: true });

const pats = [
  'ZNd7Td',
  'eOY7Bb',
  'E815hb',
  'NHJMOd',
  'dOJftd',
  'xdYwpe',
  'ink9M',
  'MjyMj',
  'QimWOc',
  'gREeLd',
  'mophone',
  'Mophone',
  'browserinfo',
  'batchexecute',
  'watchbell',
  'botguard',
  'gaia-consolidated',
  '6Lf-_ekq',
  'steps/signup/password',
  'steps/signup/mophone',
  'recaptcha',
  'enterprise',
  'Passwd',
  'createpassword',
  'AccountLifecyclePlatformSignupUi',
];

const files = readdirSync(named).filter((f) => f.endsWith('.js'));
const report = {};
const allPaths = new Set();
const allRpcIds = new Set();

for (const f of files) {
  const t = readFileSync(join(named, f), 'utf8');
  const hits = {};
  for (const p of pats) {
    let i = 0;
    let c = 0;
    const samples = [];
    while ((i = t.indexOf(p, i)) !== -1) {
      c++;
      if (samples.length < 3) {
        const a = Math.max(0, i - 50);
        const b = Math.min(t.length, i + p.length + 100);
        samples.push({ at: i, ctx: t.slice(a, b).replace(/\s+/g, ' ') });
      }
      i += p.length;
    }
    if (c) hits[p] = { count: c, samples };
  }
  // step paths
  for (const m of t.matchAll(/steps\/signup\/[a-z0-9_/]+/gi)) {
    allPaths.add(m[0]);
  }
  // rpcid-like quoted tokens near batchexecute or wrb patterns: 5-7 alnum
  for (const m of t.matchAll(/rpcids[=:]["']?([A-Za-z0-9]{5,8})/g)) {
    allRpcIds.add(m[1]);
  }
  for (const m of t.matchAll(/["']([A-Za-z][A-Za-z0-9]{4,6})["']\s*,\s*["']\[/g)) {
    // common batchexecute param start: "RPCID","[...
    allRpcIds.add(m[1]);
  }
  report[f] = {
    size: t.length,
    hitKeys: Object.keys(hits),
    hits,
  };
  console.log(
    f,
    'size',
    t.length,
    'keys',
    Object.keys(hits).length,
    Object.keys(hits).join(',')
  );
}

const summary = {
  files: Object.fromEntries(
    Object.entries(report).map(([k, v]) => [
      k,
      { size: v.size, hitKeys: v.hitKeys },
    ])
  ),
  stepPaths: [...allPaths].sort(),
  rpcIdCandidates: [...allRpcIds].sort(),
  critical: {
    passwordRpcs: {
      ZNd7Td: !!report['boq_m_passwordview.js']?.hits?.ZNd7Td,
      dOJftd: !!report['boq_m_passwordview.js']?.hits?.dOJftd,
    },
    birthdayRpcs: {
      eOY7Bb: !!report['boq_m_birthdaygenderview.js']?.hits?.eOY7Bb,
      ink9M: !!report['boq_m_birthdaygenderview.js']?.hits?.ink9M,
    },
    recaptchaSitekeyInUi:
      !!report['boq_m_passwordview.js']?.hits?.['6Lf-_ekq'] ||
      !!report['boq_m_birthdaygenderview.js']?.hits?.['6Lf-_ekq'] ||
      !!report['boq_signup_ui_main.js']?.hits?.['6Lf-_ekq'],
  },
};

writeFileSync(join(outDir, 'symbol_hits.json'), JSON.stringify(report, null, 2));
writeFileSync(join(outDir, 'summary.json'), JSON.stringify(summary, null, 2));
console.log('\n=== step paths ===');
console.log(summary.stepPaths.join('\n'));
console.log('\n=== critical ===');
console.log(JSON.stringify(summary.critical, null, 2));
console.log('wrote', outDir);
