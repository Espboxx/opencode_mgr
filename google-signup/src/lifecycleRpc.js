/**
 * AccountLifecyclePlatformSignupUi batchexecute helpers.
 * Captured Chrome 2026-07-17 name-step Next click.
 */

import { jarFetch } from './http.js';

/** Known rpcids from chrome capture */
export const RPC = {
  /** Pre-name probe (optional) */
  nameProbe: 'MjyMj',
  /** Submit first+last name → next step birthdaygender */
  submitName: 'E815hb',
  /** Enter birthdaygender step (empty params) */
  enterBirthdayGender: 'ink9M',
  /** Submit birthday+gender (+ BG + optional recaptcha) → username */
  submitBirthdayGender: 'eOY7Bb',
  /** Enter username step */
  enterUsername: 'xdYwpe',
  /** Submit gmail local-part → password */
  submitUsername: 'NHJMOd',
  /** Enter password step (page load) */
  enterPassword: 'dOJftd',
  /** Submit password (+ BG + recaptcha) */
  submitPassword: 'ZNd7Td',
};

/** Gender codes observed in chrome eOY7Bb (Male=1). */
export const GENDER = {
  female: 2,
  male: 1,
  ratherNotSay: 3,
  custom: 4,
  preferNot: 3,
};

/**
 * @param {object} opts
 * @param {string} opts.rpcid
 * @param {string} opts.fSid
 * @param {string} opts.bl
 * @param {string} [opts.dsh]
 * @param {string} [opts.TL]
 * @param {string} [opts.hl]
 * @param {string} [opts.sourcePath]
 * @param {number} [opts.reqid]
 */
export function lifecycleBatchUrl(opts) {
  const qs = new URLSearchParams({
    rpcids: opts.rpcid,
    'source-path': opts.sourcePath || '/lifecycle/steps/signup/name',
    'f.sid': String(opts.fSid),
    bl: opts.bl,
    hl: opts.hl || 'en',
    rt: 'c',
  });
  if (opts.TL) qs.set('TL', opts.TL);
  if (opts.dsh) qs.set('dsh', opts.dsh);
  qs.set(
    '_reqid',
    String(opts.reqid ?? 100000 + Math.floor(Math.random() * 900000))
  );
  return (
    'https://accounts.google.com/lifecycle/_/AccountLifecyclePlatformSignupUi/data/batchexecute?' +
    qs.toString()
  );
}

/**
 * @param {string} rpcid
 * @param {unknown} params  JSON-serializable inner params
 * @param {string} at  WIZ SNlM0e
 * @param {string} [generic]  usually "generic" or "1"
 */
export function lifecycleBatchBody(rpcid, params, at, generic = 'generic') {
  const inner = JSON.stringify(params);
  const freq = JSON.stringify([[[rpcid, inner, null, generic]]]);
  return new URLSearchParams({ 'f.req': freq, at }).toString();
}

/**
 * POST one lifecycle batchexecute call.
 *
 * @param {object} jar
 * @param {object} o
 * @param {object} o.wiz  { at, fSid, bl, dsh, TL }
 * @param {string} o.rpcid
 * @param {unknown} o.params
 * @param {string} [o.sourcePath]
 * @param {string} [o.generic]
 * @param {object} [o.dispatcher]
 * @param {string} [o.referer]
 */
export async function lifecycleBatch(jar, o) {
  const url = lifecycleBatchUrl({
    rpcid: o.rpcid,
    fSid: o.wiz.fSid,
    bl: o.wiz.bl,
    dsh: o.wiz.dsh,
    TL: o.wiz.TL,
    hl: o.hl || 'en',
    sourcePath: o.sourcePath,
  });
  const body = lifecycleBatchBody(
    o.rpcid,
    o.params,
    o.wiz.at,
    o.generic ?? 'generic'
  );
  const dshHdr = o.wiz.dsh || '';
  const headers = {
    accept: '*/*',
    'content-type': 'application/x-www-form-urlencoded;charset=UTF-8',
    origin: 'https://accounts.google.com',
    referer: o.referer || 'https://accounts.google.com/',
    'x-same-domain': '1',
    'x-goog-ext-278367001-jspb': '["GlifWebSignIn"]',
    'x-goog-ext-391502476-jspb': JSON.stringify([dshHdr]),
  };
  const res = await jarFetch(jar, url, {
    method: 'POST',
    body,
    headers,
    dispatcher: o.dispatcher,
    retries: 2,
    navigate: false,
  });
  const text = await res.text();
  return { status: res.status, url, text, bodySent: body };
}

/**
 * Parse wrb.fr next-step path from batchexecute body.
 * E815hb success: [[[[ "steps/signup/birthdaygender" ]]]]
 * @param {string} text
 * @param {string} [rpcid]
 * @returns {{ next?: string, raw?: string, empty?: boolean }}
 */
export function parseLifecycleWrb(text, rpcid) {
  if (!text) return { empty: true };
  // strip )]}'
  const cleaned = text.replace(/^\)\]\}'\s*/, '');
  try {
    // multi-chunk: first non-empty JSON array line after length prefix
    const lines = cleaned.split('\n').map((l) => l.trim()).filter(Boolean);
    for (const line of lines) {
      if (!line.startsWith('[')) continue;
      let data;
      try {
        data = JSON.parse(line);
      } catch {
        continue;
      }
      if (!Array.isArray(data)) continue;
      for (const row of data) {
        if (!Array.isArray(row)) continue;
        if (row[0] === 'wrb.fr' && (!rpcid || row[1] === rpcid)) {
          const payload = row[2];
          // Google error form: ["wrb.fr","ZNd7Td",null,null,null,[13],"generic"]
          const errCodes = Array.isArray(row[5]) ? row[5] : null;
          if (payload == null && errCodes) {
            return {
              empty: true,
              errorCodes: errCodes,
              raw: JSON.stringify(row),
            };
          }
          let next;
          if (typeof payload === 'string') {
            try {
              const inner = JSON.parse(payload);
              next = findStepPath(inner);
            } catch {
              next = findStepPath(payload);
            }
          } else {
            next = findStepPath(payload);
          }
          return {
            next,
            errorCodes: errCodes,
            raw:
              typeof payload === 'string'
                ? payload
                : JSON.stringify(payload),
          };
        }
      }
    }
  } catch {
    /* fall through */
  }
  const m = text.match(/steps\/signup\/[a-z0-9_/]+/i);
  if (m) return { next: m[0] };
  return { empty: !/wrb\.fr/i.test(text) };
}

function findStepPath(node) {
  if (typeof node === 'string' && node.startsWith('steps/signup/')) return node;
  if (Array.isArray(node)) {
    for (const x of node) {
      const hit = findStepPath(x);
      if (hit) return hit;
    }
  }
  return undefined;
}

/**
 * Chrome-captured name submit params.
 * @param {string} firstName
 * @param {string} lastName
 */
export function buildSubmitNameParams(firstName, lastName) {
  return [firstName || '', lastName || '', null, null, null, [], null, 1];
}

/**
 * Chrome-captured birthday/gender submit (eOY7Bb).
 * Body includes BotGuard angle-token and reCAPTCHA enterprise token.
 *
 * Shape:
 * [
 *   [year, month, day],
 *   genderCode,           // 1=male (captured)
 *   null, null, null, null,
 *   [null, null, continueUrl],
 *   [bgToken, null, null, null, null, [recaptchaToken, 1]]
 * ]
 *
 * @param {object} o
 * @param {number} o.year
 * @param {number} o.month  1-12
 * @param {number} o.day
 * @param {number} [o.gender]  default GENDER.male
 * @param {string} [o.continueUrl]
 * @param {string} o.bgToken  signup mint token starting with '<'
 * @param {string|null} [o.recaptchaToken]  enterprise token; null may fail LIVE
 */
export function buildSubmitBirthdayParams(o) {
  const continueUrl =
    o.continueUrl || 'https://accounts.google.com/ManageAccount?nc=1';
  const gender = o.gender ?? GENDER.male;
  const bg = o.bgToken || '';
  const captchaSlot =
    o.recaptchaToken != null && o.recaptchaToken !== ''
      ? [o.recaptchaToken, 1]
      : null;
  return [
    [Number(o.year), Number(o.month), Number(o.day)],
    gender,
    null,
    null,
    null,
    null,
    [null, null, continueUrl],
    [bg, null, null, null, null, captchaSlot],
  ];
}

/**
 * @param {string} path  e.g. steps/signup/username
 * @param {{ TL?: string, dsh?: string, hl?: string, continueUrl?: string }} q
 */
export function lifecycleStepUrl(path, q = {}) {
  const clean = String(path || '').replace(/^\//, '');
  const qs = new URLSearchParams({
    flowEntry: 'SignUp',
    flowName: 'GlifWebSignIn',
    hl: q.hl || 'en',
  });
  if (q.TL) qs.set('TL', q.TL);
  if (q.dsh) qs.set('dsh', q.dsh);
  if (q.continueUrl) qs.set('continue', q.continueUrl);
  return (
    'https://accounts.google.com/lifecycle/' + clean + '?' + qs.toString()
  );
}

/**
 * Chrome NHJMOd username submit.
 * Live 2026-07-17: ["localpart", 1, 0, null, [null,null,null,null,0,20208], 0, 40]
 * Last numbers look like device/feature flags — keep chrome defaults.
 *
 * @param {string} username  gmail local-part only (no @gmail.com)
 */
export function buildSubmitUsernameParams(username) {
  const local = String(username || '')
    .replace(/@gmail\.com$/i, '')
    .trim()
    .toLowerCase();
  return [local, 1, 0, null, [null, null, null, null, 0, 20208], 0, 40];
}

/**
 * Chrome ZNd7Td password submit.
 * [ password, [ bgToken, null, null, null, null, [recaptchaToken, 1] ] ]
 *
 * @param {object} o
 * @param {string} o.password
 * @param {string} o.bgToken
 * @param {string|null} [o.recaptchaToken]
 */
export function buildSubmitPasswordParams(o) {
  const captchaSlot =
    o.recaptchaToken != null && o.recaptchaToken !== ''
      ? [o.recaptchaToken, 1]
      : null;
  return [
    String(o.password || ''),
    [o.bgToken || '', null, null, null, null, captchaSlot],
  ];
}

/**
 * Classify next-step path for challenge / error handling.
 * @param {string|undefined|null} next
 */
export function classifySignupNext(next) {
  const p = String(next || '');
  if (!p) return { kind: 'empty' };
  if (/error/i.test(p)) return { kind: 'error', path: p };
  // QR mobile-handoff is a phone gate (not terms/success)
  if (/mophone/i.test(p)) return { kind: 'phone', path: p, subtype: 'mophone_qr' };
  if (/phone|sms|idv|verification/i.test(p)) return { kind: 'phone', path: p };
  if (/captcha|challenge|recaptcha/i.test(p)) return { kind: 'captcha', path: p };
  if (/password/i.test(p)) return { kind: 'password', path: p };
  if (/username/i.test(p)) return { kind: 'username', path: p };
  if (/birthday/i.test(p)) return { kind: 'birthday', path: p };
  if (/term|privacy|confirmation|success|home|myaccount|ManageAccount/i.test(p))
    return { kind: 'successish', path: p };
  return { kind: 'other', path: p };
}

/**
 * True when ZNd7Td next is present and is not a mophone/QR gate.
 * Empty / error / wrb-only failures are false (not a successful non-QR hop).
 * SMS phone entry (non-mophone path) counts as non-mophone for this gate.
 * @param {string|null|undefined} next
 */
export function isNonMophoneNext(next) {
  const p = String(next || '');
  if (!p) return false;
  if (/mophone/i.test(p)) return false;
  if (/error/i.test(p)) return false;
  return true;
}

/**
 * Stricter gate: no phone number IDV AND no QR mophone.
 * Target for "免手机号 + 免扫码" protocol success after ZNd7Td.
 * Accepts terms / personalization / recovery / confirmation / successish / other
 * non-phone paths only.
 *
 * @param {string|null|undefined} next
 */
export function isNoPhoneNoQrNext(next) {
  const p = String(next || '');
  if (!p) return false;
  if (/error/i.test(p)) return false;
  if (/mophone/i.test(p)) return false;
  if (/phone|sms|idv|verification/i.test(p)) return false;
  const c = classifySignupNext(p);
  // successish + unknown non-phone steps (server may invent path names)
  return c.kind === 'successish' || c.kind === 'other';
}

/**
 * Full taxonomy for password-submit next path (protocol reverse aid).
 * @param {string|null|undefined} next
 * @param {number[]|null|undefined} [errorCodes]
 */
export function classifyPasswordOutcome(next, errorCodes) {
  if (errorCodes?.length && !next) {
    return {
      gate: 'wrb_error',
      codes: errorCodes,
      noPhoneNoQr: false,
      note:
        errorCodes.includes(13)
          ? 'missing/invalid recaptcha or risk token — fix captcha/BG before phone discussion'
          : 'wrb error without next',
    };
  }
  const p = String(next || '');
  if (!p) {
    return { gate: 'empty', noPhoneNoQr: false, note: 'no next path' };
  }
  if (/error/i.test(p)) {
    return {
      gate: 'hard_error',
      path: p,
      noPhoneNoQr: false,
      note: 'session/risk hard fail (e.g. error/1)',
    };
  }
  if (/mophone/i.test(p)) {
    return {
      gate: 'phone_qr',
      path: p,
      noPhoneNoQr: false,
      note: 'server chose QR mobile handoff — not a client skip failure',
    };
  }
  if (/phone|sms|idv|verification/i.test(p)) {
    return {
      gate: 'phone_number',
      path: p,
      noPhoneNoQr: false,
      note: 'SMS/IDV phone number step — still phone, not QR',
    };
  }
  if (isNoPhoneNoQrNext(p)) {
    return {
      gate: 'no_phone_no_qr',
      path: p,
      kind: classifySignupNext(p).kind,
      noPhoneNoQr: true,
      note: 'target branch for no-phone protocol',
    };
  }
  return {
    gate: 'other',
    path: p,
    kind: classifySignupNext(p).kind,
    noPhoneNoQr: false,
  };
}

/**
 * Chrome browserinfo body (LIVE 2026-07-17).
 * f.req = [9,1,1.5,[null,H,W],[null,vh,vw],[1,1,null,1],[0,2,2]]
 *
 * @param {object} [o]
 * @param {number} [o.screenH]
 * @param {number} [o.screenW]
 * @param {number} [o.viewH]
 * @param {number} [o.viewW]
 * @param {number} [o.dpr]
 */
export function buildBrowserInfoParams(o = {}) {
  const screenH = o.screenH ?? 1080;
  const screenW = o.screenW ?? 1920;
  const viewH = o.viewH ?? 916;
  const viewW = o.viewW ?? 1541;
  const dpr = o.dpr ?? 1;
  return [
    9,
    1,
    dpr,
    [null, screenH, screenW],
    [null, viewH, viewW],
    [1, 1, null, 1],
    [0, 2, 2],
  ];
}

/**
 * POST AccountLifecyclePlatformSignupUi/browserinfo (device signal).
 * Chrome fires this on step transitions; pure path should mirror it.
 *
 * @param {object} jar
 * @param {object} o
 * @param {object} o.wiz
 * @param {object} [o.dispatcher]
 * @param {string} [o.referer]
 * @param {object} [o.device]
 */
export async function postBrowserInfo(jar, o) {
  const wiz = o.wiz || {};
  const qs = new URLSearchParams({
    'f.sid': String(wiz.fSid || ''),
    bl: wiz.bl || '',
    hl: o.hl || 'en',
    rt: 'j',
  });
  if (wiz.TL) qs.set('TL', wiz.TL);
  if (wiz.dsh) qs.set('dsh', wiz.dsh);
  qs.set(
    '_reqid',
    String(o.reqid ?? 100000 + Math.floor(Math.random() * 900000))
  );
  const url =
    'https://accounts.google.com/lifecycle/_/AccountLifecyclePlatformSignupUi/browserinfo?' +
    qs.toString();
  const params = buildBrowserInfoParams(o.device || {});
  const body = new URLSearchParams({
    'f.req': JSON.stringify(params),
    at: wiz.at || '',
  }).toString();
  const res = await jarFetch(jar, url, {
    method: 'POST',
    body,
    headers: {
      accept: '*/*',
      'content-type': 'application/x-www-form-urlencoded;charset=UTF-8',
      origin: 'https://accounts.google.com',
      referer: o.referer || 'https://accounts.google.com/',
      'x-same-domain': '1',
    },
    dispatcher: o.dispatcher,
    retries: 1,
    navigate: false,
  });
  const text = await res.text();
  return { status: res.status, url, text: text.slice(0, 200), params };
}
