/**
 * Signup skeleton config. No OpenCode OAuth endpoints.
 */

export const SIGNUP = {
  // Public Google create-account entry (locale-dependent; override via env).
  createAccountUrl:
    process.env.GOOGLE_SIGNUP_URL ||
    'https://accounts.google.com/signup/v2/webcreateaccount?flowName=GlifWebSignIn&flowEntry=SignUp',
  accountsOrigin: 'https://accounts.google.com',
};

export function resolveProxy() {
  if (
    process.env.GOOGLE_SIGNUP_NO_PROXY === '1' ||
    process.env.OPENCODE_NO_PROXY === '1'
  ) {
    return null;
  }
  const raw =
    process.env.GOOGLE_SIGNUP_PROXY ||
    process.env.OPENCODE_PROXY ||
    process.env.HTTPS_PROXY ||
    process.env.HTTP_PROXY ||
    'http://127.0.0.1:7897';
  if (!raw || raw === '0' || raw === 'off') return null;
  return String(raw).trim();
}

export function outDir() {
  return process.env.GOOGLE_SIGNUP_OUT || new URL('../data/', import.meta.url).pathname;
}

export function isLive() {
  return (
    process.env.GOOGLE_SIGNUP_LIVE === '1' ||
    process.env.GOOGLE_SIGNUP_LIVE === 'true'
  );
}

export const STAGES = [
  'idle',
  'fetch_signup_page',
  'extract_wiz_bg',
  'mint_botguard',
  'submit_account_form',
  'challenge_branch',
  'phone_required',
  'request_phone',
  'wait_sms',
  'submit_sms',
  'captcha',
  'success',
  'failed',
  'done',
];
