/**
 * Decide whether a login can reuse a persisted auth session.
 * The caller owns record mutation and the actual network/protocol functions.
 */

export function isReusableSession(session, now = Date.now()) {
  return Boolean(
    session?.authCookie &&
      Number.isFinite(session.expiresAt) &&
      session.expiresAt > now
  );
}

/**
 * @param {{
 *   session?: {authCookie:string, expiresAt:number},
 *   force?: boolean,
 *   now?: number,
 *   validateCached: (session: object) => Promise<object>,
 *   loginFresh: (reason: object) => Promise<object>,
 * }} opts
 * @returns {Promise<{
 *   source: 'session'|'session-unavailable'|'protocol',
 *   session: object,
 *   validation?: object,
 *   reason?: object,
 * }>}
 */
export async function resolveLoginSession({
  session,
  force = false,
  now = Date.now(),
  validateCached,
  loginFresh,
}) {
  if (typeof validateCached !== 'function') {
    throw new TypeError('validateCached must be a function');
  }
  if (typeof loginFresh !== 'function') {
    throw new TypeError('loginFresh must be a function');
  }

  let validation;
  if (!force && isReusableSession(session, now)) {
    try {
      validation = await validateCached(session);
    } catch (error) {
      validation = {
        ok: false,
        kind: 'network',
        error: error?.message || String(error),
      };
    }

    if (validation?.ok) {
      return { source: 'session', session, validation };
    }

    // A transport failure does not prove that the long-lived auth cookie died.
    // Keep it instead of starting an expensive OAuth flow that uses the same link.
    if (validation?.kind !== 'auth') {
      return { source: 'session-unavailable', session, validation };
    }
  }

  const reason = force
    ? { kind: 'forced' }
    : validation?.kind === 'auth'
      ? validation
      : { kind: 'expired' };
  const freshSession = await loginFresh(reason);
  if (!freshSession?.authCookie) {
    throw new Error('protocol login completed without authCookie');
  }
  return {
    source: 'protocol',
    session: freshSession,
    validation,
    reason,
  };
}
