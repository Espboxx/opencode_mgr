/**
 * Google signup state machine (skeleton).
 *
 * Dry-run by default. LIVE only fetches the create-account page when
 * GOOGLE_SIGNUP_LIVE=1 — does not complete registration.
 */

import { mkdirSync, appendFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  SIGNUP,
  resolveProxy,
  isLive,
  outDir,
  STAGES,
} from './config.js';
import { SimpleJar, jarFetch, absUrl } from './http.js';
import { generateAccountCandidate, toLineFormat } from './accountGen.js';
import { createPhoneProvider } from './phoneProvider.js';
import { SingleProxyPool } from './proxyPool.js';
import { mintSignupBotguard } from './bgSignupMint.js';

/**
 * @typedef {object} SignupResult
 * @property {boolean} ok
 * @property {string} stage
 * @property {object} account
 * @property {string[]} hops
 * @property {string|null} error
 * @property {object} [meta]
 */

/**
 * @param {{
 *   account?: object,
 *   phone?: import('./phoneProvider.js').PhoneProvider,
 *   proxyPool?: { acquire: Function, release: Function },
 *   live?: boolean,
 *   onStage?: (stage: string, extra?: object) => void,
 * }} [opts]
 * @returns {Promise<SignupResult>}
 */
export async function runSignup(opts = {}) {
  const live = opts.live ?? isLive();
  const account = opts.account || generateAccountCandidate();
  const phone = opts.phone || createPhoneProvider();
  const proxyPool =
    opts.proxyPool || new SingleProxyPool(resolveProxy());
  const hops = [];
  /** @type {string} */
  let stage = 'idle';
  const mark = (s, extra = {}) => {
    stage = s;
    hops.push(s);
    try {
      opts.onStage?.(s, extra);
    } catch {
      /* ignore */
    }
  };

  const jar = new SimpleJar();
  const proxySlot = await proxyPool.acquire();
  const meta = {
    live,
    proxy: proxySlot.url,
    stages: [...STAGES],
  };

  try {
    mark('fetch_signup_page');
    let html = '';
    let pageUrl = SIGNUP.createAccountUrl;

    if (!live) {
      meta.dryRun = true;
      meta.note =
        'dry-run: set GOOGLE_SIGNUP_LIVE=1 to fetch signup HTML; form submit / mint not implemented';
      mark('extract_wiz_bg', { dry: true });
      mark('mint_botguard', { dry: true });
      const mint = await mintSignupBotguard({ html: '', pageUrl });
      meta.mint = mint;
      mark('submit_account_form', { dry: true, account: account.username });
      // Simulate the most common production branch for tooling layout
      mark('challenge_branch');
      mark('phone_required');
      const lease = await phone.leaseNumber();
      if (!lease) {
        mark('failed');
        return {
          ok: false,
          stage,
          account,
          hops,
          error:
            'phone provider returned no number (NullPhoneProvider or stub empty)',
          meta: { ...meta, branch: 'phone_required' },
        };
      }
      meta.phone = { id: lease.id, e164: lease.e164, provider: lease.provider };
      mark('request_phone', { e164: lease.e164 });
      mark('wait_sms');
      const code = await phone.waitForCode(lease, 5_000);
      await phone.release(lease);
      if (!code) {
        mark('failed');
        return {
          ok: false,
          stage,
          account,
          hops,
          error: 'no SMS code (expected in skeleton)',
          meta,
        };
      }
      mark('submit_sms');
      mark('success');
      mark('done');
      return { ok: true, stage, account, hops, error: null, meta };
    }

    // ── LIVE: only page fetch + light extract stubs ─────────────
    let res = await jarFetch(jar, pageUrl, {
      headers: { 'upgrade-insecure-requests': '1' },
    });
    // follow a few redirects manually
    for (let i = 0; i < 8; i++) {
      if (res.status < 300 || res.status >= 400) break;
      const loc = absUrl(pageUrl, res.headers.get('location'));
      if (!loc) break;
      pageUrl = loc;
      res = await jarFetch(jar, pageUrl);
    }
    html = await res.text();
    meta.page = {
      status: res.status,
      url: pageUrl,
      htmlLen: html.length,
      cookies: jar.entries().length,
    };

    mark('extract_wiz_bg');
    const wizHints = {
      hasSNlM0e: /"SNlM0e"/.test(html),
      hasBfkj: /bfkj/.test(html),
      hasCreate: /createaccount|signup|webcreateaccount/i.test(html),
    };
    meta.wizHints = wizHints;

    mark('mint_botguard');
    const mint = await mintSignupBotguard({ html, pageUrl });
    meta.mint = mint;
    if (!mint.ok || !mint.token) {
      mark('failed');
      return {
        ok: false,
        stage,
        account,
        hops,
        error: mint.note || 'signup BotGuard mint not ready',
        meta,
      };
    }

    mark('submit_account_form');
    // TODO: batchexecute / form posts for name, username, password, birthday
    mark('failed');
    return {
      ok: false,
      stage,
      account,
      hops,
      error: 'submit_account_form not implemented',
      meta,
    };
  } catch (e) {
    mark('failed');
    return {
      ok: false,
      stage,
      account,
      hops,
      error: String(e?.message || e),
      meta,
    };
  } finally {
    try {
      await proxyPool.release(proxySlot);
    } catch {
      /* ignore */
    }
  }
}

/**
 * Append successful account line to data/accounts.txt
 * @param {{ email: string, password: string }} account
 * @param {string} [dir]
 */
export function persistAccountLine(account, dir = outDir()) {
  try {
    mkdirSync(dir, { recursive: true });
    appendFileSync(join(dir, 'accounts.txt'), toLineFormat(account) + '\n', 'utf8');
  } catch {
    /* best-effort */
  }
}
