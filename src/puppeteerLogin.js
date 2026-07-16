/**
 * Login entry re-exports (legacy module name kept for main.js import path).
 * Protocol only: purecalc / zero — no Chromium mint, no puppeteer.
 */
export {
  LoginError,
  loginAccount,
  loginAccountProtocol,
  loginAccountZeroBrowser,
} from './protocolLogin.js';

export { loginAccountZeroBrowser as loginAccountZero } from './protocolLoginZero.js';
