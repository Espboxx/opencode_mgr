/**
 * Signup protocol config. No OpenCode OAuth endpoints.
 */

import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));

export const SIGNUP = {
  /**
   * Public entry — Google 302s into lifecycle/steps/signup/name with TL+dsh.
   */
  createAccountUrl:
    process.env.GOOGLE_SIGNUP_URL ||
    'https://accounts.google.com/signup/v2/webcreateaccount?flowName=GlifWebSignIn&flowEntry=SignUp&hl=en',
  accountsOrigin: 'https://accounts.google.com',
  /** BOQ module base (from WIZ Im6cmf) */
  lifecycleApiBase: '/lifecycle/_/AccountLifecyclePlatformSignupUi',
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
  if (process.env.GOOGLE_SIGNUP_OUT) return process.env.GOOGLE_SIGNUP_OUT;
  return join(__dirname, '..', 'data');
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
  'submit_birthday',
  'submit_username',
  'submit_password',
  'phone_required',
  'request_phone',
  'wait_sms',
  'submit_sms',
  'captcha',
  'success',
  'failed',
  'done',
];
