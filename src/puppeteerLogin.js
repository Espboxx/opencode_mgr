/**
 * Login entry re-exports (legacy module name kept for main.js import path).
 * Protocol only: Google purecalc/zero or GitHub pure HTTP — no Chromium.
 */
export {
  LoginError,
  GithubLoginError,
  loginAccount,
  loginAccountGithub,
  loginAccountProtocol,
  loginAccountZeroBrowser,
  probeGithubProvider,
} from './protocolLogin.js';

export { loginAccountZeroBrowser as loginAccountZero } from './protocolLoginZero.js';
