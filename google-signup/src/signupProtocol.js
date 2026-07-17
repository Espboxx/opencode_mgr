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
  GENDER,
  lifecycleBatch,
  parseLifecycleWrb,
  buildSubmitNameParams,
  buildSubmitBirthdayParams,
  buildSubmitUsernameParams,
  buildSubmitPasswordParams,
  lifecycleStepUrl,
  classifySignupNext,
  isNonMophoneNext,
  isNoPhoneNoQrNext,
  classifyPasswordOutcome,
  postBrowserInfo,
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

  // Always a brand-new jar — never reuse prior GAPS/TL cookies across attempts.
  const jar = CookieJar();
  const proxySlot = await proxyPool.acquire();
  const meta = {
    live,
    proxy: proxySlot.url,
    hasParentHttp,
    stages: [...STAGES],
    session: {
      freshJar: true,
      note: 'new CookieJar per runSignup; no prior __Host-GAPS / TL reuse',
      proxyUrl: proxySlot.url,
      proxyId: proxySlot.id,
      residentialHint:
        process.env.GOOGLE_SIGNUP_RESIDENTIAL === '1' ||
        /resid|residential|sticky/i.test(String(proxySlot.url || '')),
    },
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

    // Advance to birthdaygender page
    const bdayPath = nameParsed.next; // steps/signup/birthdaygender
    const bdayUrl = lifecycleStepUrl(bdayPath, {
      TL: wiz.TL,
      dsh: wiz.dsh,
    });
    mark('challenge_branch', { next: bdayPath });
    meta.nextStep = { path: bdayPath, url: bdayUrl.slice(0, 200) };

    try {
      const br = await jarFetch(jar, bdayUrl, { dispatcher, retries: 2 });
      const bdayHtml = await br.text();
      meta.birthdayPage = {
        status: br.status,
        url: bdayUrl.slice(0, 200),
        htmlLen: bdayHtml.length,
        title: (bdayHtml.match(/<title[^>]*>([^<]+)/i) || [])[1] || null,
      };
    } catch (e) {
      meta.birthdayPage = { err: String(e.message || e).slice(0, 160) };
    }

    // Device signal Chrome posts on step enter (lowers “empty device” score).
    try {
      meta.browserInfo = meta.browserInfo || [];
      const bi1 = await postBrowserInfo(jar, {
        wiz,
        dispatcher,
        referer: bdayUrl,
      });
      meta.browserInfo.push({ at: 'birthdaygender', status: bi1.status });
    } catch (e) {
      meta.browserInfo = [
        ...(meta.browserInfo || []),
        { at: 'birthdaygender', err: String(e.message || e).slice(0, 120) },
      ];
    }

    // ── birthday + gender submit (Chrome 2026-07-17 eOY7Bb) ──
    // Requires BG angle-token; reCAPTCHA enterprise token also present in chrome
    // (optional slot — try without first; residual if Google rejects).
    if (!mint.ok || !mint.token) {
      mark('failed');
      return fail(
        stage,
        account,
        hops,
        'birthday submit needs BG mint token (chrome embeds <… token)',
        meta
      );
    }

    const bd = account.birthday || { year: 1998, month: 6, day: 15 };
    const genderCode =
      account.gender === 'female'
        ? GENDER.female
        : account.gender === 'ratherNotSay' || account.gender === 'prefer_not'
          ? GENDER.ratherNotSay
          : GENDER.male;

    mark('submit_birthday', {
      rpc: RPC.submitBirthdayGender,
      year: bd.year,
      month: bd.month,
      day: bd.day,
      gender: genderCode,
    });

    const bdayPack = await lifecycleBatch(jar, {
      wiz,
      rpcid: RPC.submitBirthdayGender,
      params: buildSubmitBirthdayParams({
        year: bd.year,
        month: bd.month,
        day: bd.day,
        gender: genderCode,
        bgToken: mint.token,
        recaptchaToken: process.env.GOOGLE_SIGNUP_RECAPTCHA || null,
        continueUrl: 'https://accounts.google.com/ManageAccount?nc=1',
      }),
      sourcePath: '/lifecycle/steps/signup/birthdaygender',
      dispatcher,
      referer: bdayUrl,
    });
    const bdayParsed = parseLifecycleWrb(
      bdayPack.text,
      RPC.submitBirthdayGender
    );
    meta.birthdaySubmit = {
      status: bdayPack.status,
      next: bdayParsed.next || null,
      bodyHead: bdayPack.text?.slice?.(0, 280),
      empty: !!bdayParsed.empty,
      hadRecaptcha: !!process.env.GOOGLE_SIGNUP_RECAPTCHA,
    };

    if (bdayPack.status !== 200 || !bdayParsed.next) {
      mark('failed');
      return fail(
        stage,
        account,
        hops,
        'eOY7Bb birthday submit failed status=' +
          bdayPack.status +
          ' next=' +
          (bdayParsed.next || 'null') +
          ' (likely needs reCAPTCHA enterprise token) body=' +
          (bdayPack.text || '').slice(0, 140).replace(/\n/g, ' '),
        {
          ...meta,
          progress: { nameOk: true, birthdayOk: false },
        }
      );
    }

    const userPath = bdayParsed.next; // steps/signup/username
    const userUrl = lifecycleStepUrl(userPath, {
      TL: wiz.TL,
      dsh: wiz.dsh,
    });
    meta.usernameStep = { path: userPath, url: userUrl.slice(0, 200) };

    try {
      const ur = await jarFetch(jar, userUrl, { dispatcher, retries: 2 });
      const uhtml = await ur.text();
      meta.usernamePage = {
        status: ur.status,
        htmlLen: uhtml.length,
        title: (uhtml.match(/<title[^>]*>([^<]+)/i) || [])[1] || null,
        hasUsername: /id=["']username["']|Username/i.test(uhtml),
      };
    } catch (e) {
      meta.usernamePage = { err: String(e.message || e).slice(0, 120) };
    }

    // ── username submit NHJMOd ────────────────────────────────
    const uname = (account.username || '').replace(/@gmail\.com$/i, '');
    mark('submit_username', { rpc: RPC.submitUsername, username: uname });
    const userPack = await lifecycleBatch(jar, {
      wiz,
      rpcid: RPC.submitUsername,
      params: buildSubmitUsernameParams(uname),
      sourcePath: '/lifecycle/steps/signup/username',
      dispatcher,
      referer: userUrl,
    });
    const userParsed = parseLifecycleWrb(userPack.text, RPC.submitUsername);
    meta.usernameSubmit = {
      status: userPack.status,
      next: userParsed.next || null,
      bodyHead: userPack.text?.slice?.(0, 240),
    };

    if (userPack.status !== 200 || !userParsed.next) {
      mark('failed');
      return fail(
        stage,
        account,
        hops,
        'NHJMOd username failed status=' +
          userPack.status +
          ' next=' +
          (userParsed.next || 'null') +
          ' body=' +
          (userPack.text || '').slice(0, 140).replace(/\n/g, ' '),
        {
          ...meta,
          progress: { nameOk: true, birthdayOk: true, usernameOk: false },
        }
      );
    }

    const passPath = userParsed.next; // steps/signup/password
    const passUrl = lifecycleStepUrl(passPath, {
      TL: wiz.TL,
      dsh: wiz.dsh,
    });
    meta.passwordStep = { path: passPath, url: passUrl.slice(0, 200) };
    try {
      const pr = await jarFetch(jar, passUrl, { dispatcher, retries: 2 });
      const phtml = await pr.text();
      meta.passwordPage = {
        status: pr.status,
        htmlLen: phtml.length,
        title: (phtml.match(/<title[^>]*>([^<]+)/i) || [])[1] || null,
        hasPassword: /password|Passwd/i.test(phtml),
      };
    } catch (e) {
      meta.passwordPage = { err: String(e.message || e).slice(0, 120) };
    }

    try {
      meta.browserInfo = meta.browserInfo || [];
      const bi2 = await postBrowserInfo(jar, {
        wiz,
        dispatcher,
        referer: passUrl,
      });
      meta.browserInfo.push({ at: 'password', status: bi2.status });
    } catch (e) {
      meta.browserInfo = [
        ...(meta.browserInfo || []),
        { at: 'password', err: String(e.message || e).slice(0, 120) },
      ];
    }

    // Optional: re-mint for password step (chrome used a fresh angle token)
    let passBg = mint.token;
    try {
      const mint2 = await mintSignupBotguard({
        html,
        pageUrl,
        program: bg.program,
        interpreter: bg.interpreter,
        globalName: bg.globalName,
        view: bg.view,
        jar,
        cookie: jar.header?.(passUrl) || jar.header?.(pageUrl) || '',
        email: account.email,
      });
      if (mint2.ok && mint2.token) {
        passBg = mint2.token;
        meta.mintPassword = {
          ok: true,
          len: mint2.token.length,
          shape: mint2.shape,
        };
      }
    } catch (e) {
      meta.mintPassword = { err: String(e.message || e).slice(0, 120) };
    }

    mark('submit_password', { rpc: RPC.submitPassword });
    const passPack = await lifecycleBatch(jar, {
      wiz,
      rpcid: RPC.submitPassword,
      params: buildSubmitPasswordParams({
        password: account.password,
        bgToken: passBg,
        recaptchaToken: process.env.GOOGLE_SIGNUP_RECAPTCHA || null,
      }),
      sourcePath: '/lifecycle/steps/signup/password',
      dispatcher,
      referer: passUrl,
    });
    const passParsed = parseLifecycleWrb(passPack.text, RPC.submitPassword);
    const passClass = classifySignupNext(passParsed.next);
    const passOutcome = classifyPasswordOutcome(
      passParsed.next,
      passParsed.errorCodes
    );
    meta.passwordSubmit = {
      status: passPack.status,
      next: passParsed.next || null,
      kind: passClass.kind,
      subtype: passClass.subtype || null,
      errorCodes: passParsed.errorCodes || null,
      bodyHead: passPack.text?.slice?.(0, 280),
      hadRecaptcha: !!process.env.GOOGLE_SIGNUP_RECAPTCHA,
      nonMophone: isNonMophoneNext(passParsed.next),
      noPhoneNoQr: isNoPhoneNoQrNext(passParsed.next),
      outcome: passOutcome,
    };

    // wrb null + [13] etc. = rejected (often captcha / risk / bad BG)
    if (passParsed.errorCodes?.length && !passParsed.next) {
      mark('failed');
      return fail(
        stage,
        account,
        hops,
        'ZNd7Td rejected errorCodes=' +
          JSON.stringify(passParsed.errorCodes) +
          ' (chrome embeds reCAPTCHA enterprise; set GOOGLE_SIGNUP_RECAPTCHA or lower risk)',
        {
          ...meta,
          progress: {
            nameOk: true,
            birthdayOk: true,
            usernameOk: true,
            passwordOk: false,
          },
          challengeBypass: {
            captcha: 'likely_required_on_password',
            sitekey: '6Lf-_ekqAAAAAO4AXrJISaHw4_bW76NcfwhLN7Is',
            env: 'GOOGLE_SIGNUP_RECAPTCHA',
            phone: 'not_reached',
            notes: [
              'Birthday sometimes works without captcha; password more often needs enterprise token',
              'No free skip — need solver token or browser-minted recaptcha',
              'Fresh proxy + mint quality still reduces rate of [13]',
            ],
          },
        }
      );
    }

    if (passClass.kind === 'error') {
      mark('failed');
      return fail(
        stage,
        account,
        hops,
        'password submit → ' +
          passParsed.next +
          ' (session risk / captcha / stale TL — chrome long sessions hit error/1)',
        {
          ...meta,
          progress: {
            nameOk: true,
            birthdayOk: true,
            usernameOk: true,
            passwordOk: false,
          },
          challengeBypass: {
            phone: 'not_reached',
            captcha:
              'password/birthday may embed reCAPTCHA enterprise; pure path often works without until risk rises',
            notes: [
              'Fresh TL session (do not reuse multi-hour chrome tab)',
              'Quality proxy / residential IP reduces phone+captcha rate',
              'Strong BG mint before birthday+password',
              'Avoid repeating same username/password fingerprints',
            ],
          },
        }
      );
    }

    if (passClass.kind === 'phone') {
      mark('phone_required', { path: passParsed.next });
      meta.challenge = { kind: 'phone', path: passParsed.next };
      // Attempt soft-skip: some flows offer skip — not present in chrome error path
      mark('failed');
      return fail(
        stage,
        account,
        hops,
        'phone verification required at ' +
          passParsed.next +
          ' — no protocol skip known; need PhoneProvider or lower-risk session',
        {
          ...meta,
          progress: {
            nameOk: true,
            birthdayOk: true,
            usernameOk: true,
            passwordOk: true,
          },
          challengeBypass: {
            phone: 'hard_gate',
            strategy: [
              'Residential / clean proxy per attempt',
              'Do not thrash same ASN',
              'PhoneProvider SMS (costly, not a free bypass)',
              'There is no reliable free phone-skip API in lifecycle signup',
            ],
          },
        }
      );
    }

    if (passClass.kind === 'captcha') {
      mark('captcha', { path: passParsed.next });
      mark('failed');
      return fail(
        stage,
        account,
        hops,
        'captcha challenge at ' + passParsed.next,
        {
          ...meta,
          challengeBypass: {
            captcha: 'hard_gate_without_token',
            sitekey: '6Lf-_ekqAAAAAO4AXrJISaHw4_bW76NcfwhLN7Is',
            note: 'Set GOOGLE_SIGNUP_RECAPTCHA if you have a solver token; no free bypass',
          },
        }
      );
    }

    if (!passParsed.next) {
      mark('failed');
      return fail(
        stage,
        account,
        hops,
        'ZNd7Td password failed status=' +
          passPack.status +
          ' body=' +
          (passPack.text || '').slice(0, 140).replace(/\n/g, ' '),
        meta
      );
    }

    // Unknown success-ish or further step
    meta.afterPassword = passClass;
    if (passClass.kind === 'successish') {
      mark('success');
      persistAccountLine({
        email: `${(account.username || '').replace(/@gmail\.com$/i, '')}@gmail.com`,
        password: account.password,
      });
      mark('done');
      return {
        ok: true,
        stage,
        account: {
          ...account,
          email: `${(account.username || '').replace(/@gmail\.com$/i, '')}@gmail.com`,
        },
        hops,
        error: null,
        meta,
      };
    }

    mark('failed');
    return fail(
      stage,
      account,
      hops,
      'password OK → ' +
        passParsed.next +
        ' (kind=' +
        passClass.kind +
        '); continue reverse',
      {
        ...meta,
        progress: {
          nameOk: true,
          birthdayOk: true,
          usernameOk: true,
          passwordOk: true,
          next: passParsed.next,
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
