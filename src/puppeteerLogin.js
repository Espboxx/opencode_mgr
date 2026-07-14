/**
 * Login entry re-exports.
 * Default: zero-browser (no Chromium). Fallbacks: pure (CDP+undici), browser, manual.
 */
export {
  LoginError,
  loginAccount,
  loginAccountProtocol,
  loginAccountManual,
  loginAccountBrowser,
  loginAccountZeroBrowser,
} from './protocolLogin.js';

export { loginAccountPure } from './protocolLoginPure.js';
export { loginAccountZeroBrowser as loginAccountZero } from './protocolLoginZero.js';
