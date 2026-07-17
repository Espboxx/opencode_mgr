/**
 * Single signup skeleton run (dry-run default).
 *
 *   node scripts/run-once.mjs
 *   GOOGLE_SIGNUP_LIVE=1 node scripts/run-once.mjs
 */
import { runSignup, generateAccountCandidate, STAGES } from '../src/index.js';

const live =
  process.env.GOOGLE_SIGNUP_LIVE === '1' ||
  process.env.GOOGLE_SIGNUP_LIVE === 'true';

console.log(
  JSON.stringify(
    {
      mode: live ? 'live-fetch' : 'dry-run',
      stagesPlan: STAGES,
    },
    null,
    2
  )
);

const account = generateAccountCandidate();
const result = await runSignup({
  account,
  live,
  onStage: (stage, extra) => {
    const bit = extra && Object.keys(extra).length ? ' ' + JSON.stringify(extra) : '';
    console.error(`[stage] ${stage}${bit}`);
  },
});

console.log(JSON.stringify(result, null, 2));
process.exit(result.ok ? 0 : 2);
