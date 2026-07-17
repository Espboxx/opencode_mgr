/**
 * Signup-page BotGuard mint placeholder.
 *
 * Login purecalc (parent repo src/bgPureCalcMint.js) is NOT drop-in here:
 * signup uses a different page program / view. Wire chrome capture + mint later.
 */

/**
 * @typedef {object} SignupMintResult
 * @property {boolean} ok
 * @property {string|null} token  bang token or null
 * @property {string} [engine]
 * @property {string} [note]
 */

/**
 * @param {{ html?: string, pageUrl?: string, program?: string, interpreter?: string }} pack
 * @returns {Promise<SignupMintResult>}
 */
export async function mintSignupBotguard(pack) {
  void pack;
  // TODO: extract bfkj from signup HTML → purecalc / chrome mint for createaccount view
  return {
    ok: false,
    token: null,
    engine: 'stub',
    note: 'bgSignupMint not implemented — capture signup BotGuard pack first',
  };
}
