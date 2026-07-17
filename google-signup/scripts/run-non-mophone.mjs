/**
 * Single live attempt targeting non-mophone ZNd7Td next.
 * Always uses a fresh CookieJar (via runSignup) + env proxy.
 *
 *   GOOGLE_SIGNUP_LIVE=1 node scripts/run-non-mophone.mjs
 *   GOOGLE_SIGNUP_LIVE=1 GOOGLE_SIGNUP_PROXY=http://… GOOGLE_SIGNUP_RECAPTCHA=0c… node scripts/run-non-mophone.mjs
 *
 * Writes structured capture to GOOGLE_SIGNUP_CAPTURE or stdout.
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import {
  runSignup,
  generateAccountCandidate,
  resolveProxy,
  isLive,
  isNonMophoneNext,
  isNoPhoneNoQrNext,
  classifySignupNext,
  classifyPasswordOutcome,
} from '../src/index.js';

const live = isLive();
const proxy = resolveProxy();
const recaptcha = process.env.GOOGLE_SIGNUP_RECAPTCHA || null;
const capturePath =
  process.env.GOOGLE_SIGNUP_CAPTURE ||
  process.env.GOOGLE_SIGNUP_OUT_FILE ||
  null;

const account = generateAccountCandidate();
const started = new Date().toISOString();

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

const next = result.meta?.passwordSubmit?.next || null;
const errorCodes = result.meta?.passwordSubmit?.errorCodes || null;
const kind = next
  ? classifySignupNext(next).kind
  : errorCodes
    ? 'wrb_error'
    : 'no_next';
const nonMophone = isNonMophoneNext(next);
const noPhoneNoQr = isNoPhoneNoQrNext(next);
const outcome = classifyPasswordOutcome(next, errorCodes);

const capture = {
  goal: 'znd7td_non_mophone',
  started,
  finished: new Date().toISOString(),
  live,
  session: result.meta?.session || null,
  proxy: {
    url: result.meta?.proxy ?? proxy,
    network: result.meta?.network || null,
    residentialHint: result.meta?.session?.residentialHint || false,
    envGOOGLE_SIGNUP_PROXY: process.env.GOOGLE_SIGNUP_PROXY || null,
    envGOOGLE_SIGNUP_RESIDENTIAL:
      process.env.GOOGLE_SIGNUP_RESIDENTIAL || null,
  },
  recaptcha: {
    provided: !!recaptcha,
    head: recaptcha ? String(recaptcha).slice(0, 24) : null,
  },
  hops: result.hops,
  ok: result.ok,
  error: result.error,
  passwordSubmit: result.meta?.passwordSubmit || null,
  browserInfo: result.meta?.browserInfo || null,
  mint: result.meta?.mint
    ? {
        ok: result.meta.mint.ok,
        shape: result.meta.mint.shape,
        len: result.meta.mint.len,
      }
    : null,
  mintPassword: result.meta?.mintPassword || null,
  wiz: result.meta?.wiz || null,
  page: result.meta?.page
    ? {
        status: result.meta.page.status,
        cookies: result.meta.page.cookies,
        chainLen: result.meta.page.chain?.length,
      }
    : null,
  evaluation: {
    reachedPasswordSubmit: (result.hops || []).includes('submit_password'),
    next,
    kind,
    nonMophone,
    noPhoneNoQr,
    outcome,
    errorCodes,
    /** weaker: not QR mophone (SMS phone still counts true) */
    criterion3_nonMophoneNext: nonMophone,
    /** stricter goal: no phone number + no QR */
    criterion_no_phone_no_qr: noPhoneNoQr,
    blockers: [],
  },
};

// Honest blockers (criterion 4)
if (!live) {
  capture.evaluation.blockers.push({
    code: 'not_live',
    detail: 'GOOGLE_SIGNUP_LIVE not set',
  });
}
if (!proxy && process.env.GOOGLE_SIGNUP_NO_PROXY !== '1') {
  capture.evaluation.blockers.push({
    code: 'no_proxy_configured',
    detail: 'resolveProxy() null — set GOOGLE_SIGNUP_PROXY for residential',
  });
}
if (
  proxy &&
  /127\.0\.0\.1|localhost/.test(String(proxy)) &&
  process.env.GOOGLE_SIGNUP_RESIDENTIAL !== '1'
) {
  capture.evaluation.blockers.push({
    code: 'proxy_likely_local_not_residential',
    detail:
      'proxy is loopback (e.g. 7897 clash) — not proven residential; set GOOGLE_SIGNUP_RESIDENTIAL=1 only if exit IP is residential',
  });
}
if (!recaptcha) {
  capture.evaluation.blockers.push({
    code: 'no_recaptcha_token',
    detail:
      'GOOGLE_SIGNUP_RECAPTCHA unset — ZNd7Td often returns wrb [13] without enterprise token',
  });
}
if (errorCodes?.includes?.(13) || errorCodes?.includes?.(13)) {
  capture.evaluation.blockers.push({
    code: 'znd7td_error_13',
    detail: 'ZNd7Td rejected with [13] (captcha/risk/token)',
  });
}
if (next && /mophone/i.test(next)) {
  capture.evaluation.blockers.push({
    code: 'mophone_next',
    detail: 'ZNd7Td next is QR mophone path: ' + next,
  });
}
if (!capture.evaluation.reachedPasswordSubmit && live) {
  capture.evaluation.blockers.push({
    code: 'did_not_reach_password',
    detail: result.error || 'stopped before submit_password',
  });
}

capture.evaluation.goalSuccess =
  capture.evaluation.criterion_no_phone_no_qr === true;
capture.evaluation.claim =
  capture.evaluation.goalSuccess
    ? 'no_phone_no_qr_next'
    : capture.evaluation.blockers.length
      ? 'blocked:' + capture.evaluation.blockers.map((b) => b.code).join(',')
      : 'failed_unknown';

const json = JSON.stringify(capture, null, 2);
if (capturePath) {
  mkdirSync(dirname(capturePath), { recursive: true });
  writeFileSync(capturePath, json);
  console.error('wrote', capturePath);
}
console.log(json);

if (capture.evaluation.goalSuccess) process.exit(0);
if (capture.evaluation.reachedPasswordSubmit) process.exit(2);
process.exit(1);
