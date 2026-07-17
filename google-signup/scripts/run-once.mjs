/**
 * Single signup protocol run.
 *
 *   node scripts/run-once.mjs
 *   GOOGLE_SIGNUP_LIVE=1 node scripts/run-once.mjs
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  runSignup,
  generateAccountCandidate,
  STAGES,
  outDir,
  isLive,
} from '../src/index.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const live = isLive();

console.error(
  JSON.stringify(
    { mode: live ? 'live' : 'dry-run', stagesPlan: STAGES },
    null,
    2
  )
);

const account = generateAccountCandidate();
const result = await runSignup({
  account,
  live,
  persistArtifacts: true,
  onStage: (stage, extra) => {
    const bit =
      extra && Object.keys(extra).length
        ? ' ' + JSON.stringify(extra)
        : '';
    console.error(`[stage] ${stage}${bit}`);
  },
});

const dir = outDir();
mkdirSync(dir, { recursive: true });
const outPath = join(dir, 'last_run.json');
writeFileSync(outPath, JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
console.error('wrote', outPath);

// exit 0 only on full success; 2 = expected residual; 1 = hard fail
if (result.ok) process.exit(0);
if (result.meta?.mint?.ok) process.exit(2);
process.exit(1);
