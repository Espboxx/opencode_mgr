/**
 * Signup BotGuard mint.
 *
 * Uses parent purecalc/mintBotguardToken when available.
 * Signup returns tokens that may start with '<' (not login '!…' bang).
 */

import { isSignupTokenShape } from './extract.js';

/**
 * @typedef {object} SignupMintResult
 * @property {boolean} ok
 * @property {string|null} token
 * @property {string} [engine]
 * @property {string} [note]
 * @property {string} [shape]  bang | angle | unknown
 * @property {object} [detail]
 */

/**
 * @param {{
 *   html?: string,
 *   pageUrl?: string,
 *   program?: string,
 *   interpreter?: string,
 *   globalName?: string,
 *   view?: string,
 *   jar?: object,
 *   cookie?: string,
 *   email?: string,
 * }} pack
 * @returns {Promise<SignupMintResult>}
 */
export async function mintSignupBotguard(pack) {
  if (!pack?.interpreter || !pack?.program) {
    return {
      ok: false,
      token: null,
      engine: 'none',
      note: 'missing program/interpreter — extract signup bfkj first',
    };
  }

  const globalName = pack.globalName || 'watchbell';

  try {
    const { mintBotguardToken } = await import(
      new URL('../../src/botguardMint.js', import.meta.url).href
    );
    const { applyPureCalcEnvDefaults } = await import(
      new URL('../../src/bgPureCalcMint.js', import.meta.url).href
    );
    applyPureCalcEnvDefaults();
    if (process.env.OPENCODE_MINT_FULL_HTML == null)
      process.env.OPENCODE_MINT_FULL_HTML = '0';

    const mint = await mintBotguardToken({
      interpreter: pack.interpreter,
      program: pack.program,
      globalName,
      view: pack.view || 'gaia-consolidated-signup',
      pageUrl: pack.pageUrl,
      email: pack.email || '',
      html: pack.html,
      cookie: pack.cookie,
      jar: pack.jar,
    });

    // Prefer any candidate with signup/login token shape
    const cands = [
      mint.token,
      ...(mint.tokenCandidates || []).map((c) =>
        typeof c === 'string' ? c : c?.token
      ),
      ...(mint.attempts || [])
        .map((a) => a.full || a.token)
        .filter(Boolean),
    ].filter(Boolean);

    let token = null;
    for (const t of cands) {
      if (isSignupTokenShape(t)) {
        token = t;
        break;
      }
    }
    // last resort: first non-empty attempt full
    if (!token) {
      for (const t of cands) {
        if (t && t.length >= 200) {
          token = t;
          break;
        }
      }
    }

    const shape = token?.startsWith('!')
      ? 'bang'
      : token?.startsWith('<')
        ? 'angle'
        : token
          ? 'unknown'
          : 'none';

    return {
      ok: !!token && isSignupTokenShape(token),
      token: token || null,
      engine: 'parent-mintBotguardToken',
      shape,
      note:
        shape === 'angle'
          ? 'signup token uses < prefix (not login ! bang)'
          : shape === 'bang'
            ? 'login-style bang token'
            : token
              ? 'token shape not recognized as bang/angle'
              : 'no token from mint attempts',
      detail: {
        globalName,
        attemptsN: mint.attempts?.length,
        candN: cands.length,
        attemptHeads: (mint.attempts || []).slice(0, 4).map((a) => ({
          label: a.label,
          via: a.via,
          len: a.full?.length || a.len,
          head: (a.full || a.head || '').slice(0, 24),
          bang: a.bang,
          err: a.err,
        })),
      },
    };
  } catch (e) {
    return {
      ok: false,
      token: null,
      engine: 'error',
      note: String(e.message || e).slice(0, 300),
    };
  }
}
