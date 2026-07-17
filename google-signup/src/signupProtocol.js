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
import {
  RPC,
  lifecycleBatch,
  parseLifecycleWrb,
  buildSubmitNameParams,
} from './lifecycleRpc.js';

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

    // Mint is best-effort: Chrome name submit (E815hb) does NOT send BG token.
    // Still mint for later steps / residual research.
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
      requiredForName: false,
    };

    // ── name submit (Chrome capture 2026-07-17) ───────────────
    // POST rpcids=E815hb  params=["First","Last",null,null,null,[],null,1]
    mark('submit_account_form', {
      rpc: RPC.submitName,
      firstName: account.firstName,
      lastName: account.lastName,
    });
    const namePack = await lifecycleBatch(jar, {
      wiz,
      rpcid: RPC.submitName,
      params: buildSubmitNameParams(account.firstName, account.lastName),
      sourcePath: '/lifecycle/steps/signup/name',
      dispatcher,
      referer: pageUrl,
    });
    const nameParsed = parseLifecycleWrb(namePack.text, RPC.submitName);
    meta.nameSubmit = {
      status: namePack.status,
      next: nameParsed.next || null,
      bodyHead: namePack.text?.slice?.(0, 240),
      empty: !!nameParsed.empty,
    };

    if (namePack.status !== 200 || !nameParsed.next) {
      mark('failed');
      return fail(
        stage,
        account,
        hops,
        'E815hb name submit failed status=' +
          namePack.status +
          ' next=' +
          (nameParsed.next || 'null') +
          ' body=' +
          (namePack.text || '').slice(0, 120).replace(/\n/g, ' '),
        meta
      );
    }

    // Advance session to next step URL (same TL/dsh)
    const nextPath = nameParsed.next; // e.g. steps/signup/birthdaygender
    const nextUrl =
      'https://accounts.google.com/lifecycle/' +
      nextPath +
      '?' +
      new URLSearchParams({
        TL: wiz.TL || '',
        dsh: wiz.dsh || '',
        flowEntry: 'SignUp',
        flowName: 'GlifWebSignIn',
        hl: 'en',
      }).toString();
    mark('challenge_branch', { next: nextPath });
    meta.nextStep = { path: nextPath, url: nextUrl.slice(0, 200) };

    // Fetch birthday page to keep cookies / confirm advance
    let bdayHtml = '';
    let bdayUrl = nextUrl;
    try {
      const br = await jarFetch(jar, nextUrl, { dispatcher, retries: 2 });
      let u = nextUrl;
      let res = br;
      for (let i = 0; i < 6; i++) {
        if (res.status < 300 || res.status >= 400) break;
        const loc = absUrl(u, res.headers.get('location'));
        if (!loc) break;
        u = loc;
        res = await jarFetch(jar, u, { dispatcher, retries: 2 });
      }
      bdayHtml = await res.text();
      bdayUrl = u;
      meta.birthdayPage = {
        status: res.status,
        url: bdayUrl.slice(0, 200),
        htmlLen: bdayHtml.length,
        title: (bdayHtml.match(/<title[^>]*>([^<]+)/i) || [])[1] || null,
      };
    } catch (e) {
      meta.birthdayPage = { err: String(e.message || e).slice(0, 160) };
    }

    // Residual: birthday/gender submit not yet captured as standalone action
    mark('failed');
    return fail(
      stage,
      account,
      hops,
      'name submit OK → ' +
        nextPath +
        '; birthday/gender RPC residual (chrome next)',
      {
        ...meta,
        progress: {
          nameOk: true,
          next: nextPath,
          mintOptional: meta.mint,
        },
      }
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
