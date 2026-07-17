/**
 * Batch signup worker pool (skeleton).
 */

import { runSignup } from './signupProtocol.js';
import { generateAccountCandidate } from './accountGen.js';

/**
 * @param {number} n
 * @param {{ concurrency?: number, live?: boolean, onItem?: Function }} [opts]
 */
export async function runBatch(n, opts = {}) {
  const concurrency = Math.max(1, Number(opts.concurrency || 1));
  const total = Math.max(0, Number(n) || 0);
  const results = [];
  let next = 0;

  async function worker() {
    while (true) {
      const i = next++;
      if (i >= total) return;
      const account = generateAccountCandidate();
      const r = await runSignup({
        account,
        live: opts.live,
        onStage: (stage, extra) => opts.onItem?.({ i, stage, extra, account }),
      });
      results[i] = r;
    }
  }

  const workers = Array.from({ length: Math.min(concurrency, total) }, () =>
    worker()
  );
  await Promise.all(workers);
  return results;
}
