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
          return { next, raw: typeof payload === 'string' ? payload : JSON.stringify(payload) };
        }
      }
    }
  } catch {
    /* fall through */
  }
  const m = text.match(/steps\/signup\/[a-z0-9_]+/i);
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
