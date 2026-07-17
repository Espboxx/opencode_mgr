/**
 * Google signup protocol state machine.
 *
 * LIVE path:
 *   fetch createaccount → lifecycle name step → extract wiz + bfkj
 *   → mint signup BotGuard (angle/bang token) → stop before form RPC
 *     (name submit batchexecute not yet reverse-complete)
 *
 * Dry-run: walks the same stage names without network.
 */

import { mkdirSync, appendFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  SIGNUP,
  resolveProxy,
  isLive,
  outDir,
  STAGES,
} from './config.js';
import {
  CookieJar,
  jarFetch,
  absUrl,
  ensureNetwork,
  createDispatcher,
  installProxy,
  hasParentHttp,
} from './http.js';
import { generateAccountCandidate, toLineFormat } from './accountGen.js';
import { createPhoneProvider } from './phoneProvider.js';
import { SingleProxyPool } from './proxyPool.js';
import { mintSignupBotguard } from './bgSignupMint.js';
import {
  extractSignupWiz,
  extractSignupBgPack,
  detectNameStep,
} from './extract.js';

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
 * Follow redirects until HTML 200.
 */
async function fetchSignupLanding(jar, dispatcher, startUrl) {
  let pageUrl = startUrl;
  let res = await jarFetch(jar, pageUrl, {
    dispatcher,
    retries: 2,
  });
  const chain = [{ status: res.status, url: pageUrl.slice(0, 160) }];
  for (let i = 0; i < 12; i++) {
    if (res.status < 300 || res.status >= 400) break;
    const loc = absUrl(pageUrl, res.headers.get('location'));
    if (!loc) break;
    pageUrl = loc;
    res = await jarFetch(jar, pageUrl, { dispatcher, retries: 2 });
    chain.push({ status: res.status, url: pageUrl.slice(0, 160) });
  }
  const html = await res.text();
  return { res, html, pageUrl, chain };
}

/**
 * @param {{
 *   account?: object,
 *   phone?: import('./phoneProvider.js').PhoneProvider,
 *   proxyPool?: { acquire: Function, release: Function },
 *   live?: boolean,
 *   persistArtifacts?: boolean,
 *   onStage?: (stage: string, extra?: object) => void,
 * }} [opts]
 * @returns {Promise<SignupResult>}
 */
export async function runSignup(opts = {}) {
  const live = opts.live ?? isLive();
  const account = opts.account || generateAccountCandidate();
  const phone = opts.phone || createPhoneProvider();
  const proxyUrl = resolveProxy();
  const proxyPool =
    opts.proxyPool || new SingleProxyPool(proxyUrl);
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

  const jar = CookieJar();
  const proxySlot = await proxyPool.acquire();
  const meta = {
    live,
    proxy: proxySlot.url,
    hasParentHttp,
    stages: [...STAGES],
  };

  try {
    mark('fetch_signup_page');

    if (!live) {
      meta.dryRun = true;
      meta.note =
        'dry-run: set GOOGLE_SIGNUP_LIVE=1 for real fetch+mint; name RPC still TODO';
      mark('extract_wiz_bg', { dry: true });
      mark('mint_botguard', { dry: true });
      const mint = await mintSignupBotguard({});
      meta.mint = mint;
      mark('submit_account_form', { dry: true, account: account.username });
      mark('challenge_branch');
      mark('phone_required');
      const lease = await phone.leaseNumber();
      if (!lease) {
        mark('failed');
        return fail(
          stage,
          account,
          hops,
          'phone provider returned no number (NullPhoneProvider)',
          { ...meta, branch: 'phone_required' }
        );
      }
      meta.phone = {
        id: lease.id,
        e164: lease.e164,
        provider: lease.provider,
      };
      mark('request_phone', { e164: lease.e164 });
      mark('wait_sms');
      const code = await phone.waitForCode(lease, 5_000);
      await phone.release(lease);
      if (!code) {
        mark('failed');
        return fail(
          stage,
          account,
          hops,
          'no SMS code (expected without real phone provider)',
          meta
        );
      }
      mark('submit_sms');
      mark('success');
      mark('done');
      return { ok: true, stage, account, hops, error: null, meta };
    }

    // ── LIVE ──────────────────────────────────────────────────
    const net = await ensureNetwork(proxySlot.url);
    installProxy(net.proxy);
    const dispatcher = createDispatcher(net.proxy);
    meta.network = { mode: net.mode, proxy: net.proxy };

    const landing = await fetchSignupLanding(
      jar,
      dispatcher,
      SIGNUP.createAccountUrl
    );
    const { html, pageUrl, chain } = landing;
    meta.page = {
      status: landing.res.status,
      url: pageUrl.slice(0, 200),
      htmlLen: html.length,
      cookies: jar.entries?.()?.length ?? 0,
      chain,
    };

    if (landing.res.status !== 200 || html.length < 10_000) {
      mark('failed');
      return fail(
        stage,
        account,
        hops,
        'signup page fetch failed status=' + landing.res.status,
        meta
      );
    }

    if (opts.persistArtifacts !== false) {
      try {
        const dir = outDir();
        mkdirSync(dir, { recursive: true });
        writeFileSync(join(dir, 'last_signup.html'), html.slice(0, 2_000_000));
      } catch {
        /* ignore */
      }
    }

    mark('extract_wiz_bg');
    const wiz = extractSignupWiz(html, pageUrl);
    const nameStep = detectNameStep(html);
    const bg = await extractSignupBgPack(html);
    meta.wiz = {
      hasAt: !!wiz.at,
      hasFsid: !!wiz.fSid,
      bl: wiz.bl,
      dsh: wiz.dsh?.slice?.(0, 40),
      TL: wiz.TL?.slice?.(0, 40),
      apiBase: wiz.apiBase,
      module: wiz.module,
    };
    meta.nameStep = nameStep;
    meta.bgPack = bg.ok
      ? {
          ok: true,
          view: bg.view,
          globalName: bg.globalName,
          progLen: bg.program?.length,
          interpLen: bg.interpreter?.length,
          via: bg.via,
        }
      : { ok: false, err: bg.err, parentErr: bg.parentErr };

    if (!wiz.at || !wiz.fSid || !wiz.bl) {
      mark('failed');
      return fail(stage, account, hops, 'missing WIZ at/fSid/bl on signup page', meta);
    }
    if (!bg.ok) {
      mark('failed');
      return fail(
        stage,
        account,
        hops,
        'bfkj pack missing: ' + (bg.err || 'unknown'),
        meta
      );
    }

    mark('mint_botguard', {
      view: bg.view,
      globalName: bg.globalName,
    });
    const mint = await mintSignupBotguard({
      html,
      pageUrl,
      program: bg.program,
      interpreter: bg.interpreter,
      globalName: bg.globalName,
      view: bg.view,
      jar,
      cookie: jar.header?.(pageUrl) || '',
      email: account.email,
    });
    meta.mint = {
      ok: mint.ok,
      engine: mint.engine,
      shape: mint.shape,
      len: mint.token?.length,
      head: mint.token?.slice?.(0, 32),
      note: mint.note,
      detail: mint.detail,
    };

    if (!mint.ok || !mint.token) {
      mark('failed');
      return fail(
        stage,
        account,
        hops,
        mint.note || 'signup BotGuard mint failed',
        meta
      );
    }

    // ── name form submit (not fully reversed) ─────────────────
    mark('submit_account_form', {
      firstName: account.firstName,
      lastName: account.lastName,
      hasFields: nameStep.hasFirstName && nameStep.hasLastName,
    });
    meta.formPlan = {
      step: 'name',
      fields: {
        firstName: account.firstName,
        lastName: account.lastName,
      },
      next: 'username → password → birthday → phone',
      residual:
        'AccountLifecyclePlatformSignupUi name RPC (batchexecute-like) not yet mapped from obfuscated boq bundle; mint gate is proven',
    };

    // Honest stop: mint gate done, form RPC residual
    mark('failed');
    return fail(
      stage,
      account,
      hops,
      'name-step RPC not implemented (mint ok shape=' +
        mint.shape +
        ' len=' +
        mint.token.length +
        ')',
      meta
    );
  } catch (e) {
    mark('failed');
    return fail(stage, account, hops, String(e?.message || e), meta);
  } finally {
    try {
      await proxyPool.release(proxySlot);
    } catch {
      /* ignore */
    }
  }
}

function fail(stage, account, hops, error, meta) {
  return {
    ok: false,
    stage,
    account,
    hops,
    error,
    meta,
  };
}

/**
 * @param {{ email: string, password: string }} account
 * @param {string} [dir]
 */
export function persistAccountLine(account, dir = outDir()) {
  try {
    mkdirSync(dir, { recursive: true });
    appendFileSync(
      join(dir, 'accounts.txt'),
      toLineFormat(account) + '\n',
      'utf8'
    );
  } catch {
    /* best-effort */
  }
}
