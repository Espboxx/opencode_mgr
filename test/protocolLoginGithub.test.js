import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  GithubLoginError,
  generateTotp,
  loginAccountGithub,
  probeGithubProvider,
} from '../src/protocolLoginGithub.js';

const OAUTH_URL =
  'https://github.com/login/oauth/authorize?' +
  new URLSearchParams({
    client_id: 'Iv23liOTxMmED77mtyGd',
    redirect_uri: 'https://auth.opencode.ai/github/callback',
    response_type: 'code',
    state: 'provider-state-1234567890',
    scope: 'read:user user:email',
  });
const LOGIN_URL =
  'https://github.com/login?client_id=Iv23liOTxMmED77mtyGd&return_to=' +
  encodeURIComponent(new URL(OAUTH_URL).pathname + new URL(OAUTH_URL).search);

function redirect(location) {
  return new Response(null, { status: 302, headers: { location } });
}

function htmlResponse(html, status = 200) {
  return new Response(html, {
    status,
    headers: { 'content-type': 'text/html; charset=utf-8' },
  });
}

function loginHtml(error = '') {
  return `<!doctype html><title>Sign in to GitHub</title>
    ${error ? `<div role="alert">${error}</div>` : ''}
    <a href="/login?passkey=true">Sign in with a passkey</a>
    <form action="https://github.com/session" method="post">
      <input type="hidden" name="authenticity_token" value="csrf-login-123">
      <input type="hidden" name="return_to" value="${OAUTH_URL.replace(
        'https://github.com',
        ''
      ).replaceAll('&', '&amp;')}">
      <input type="text" name="login" value="">
      <input type="password" name="password" value="">
      <input type="hidden" name="javascript-support" value="unknown">
      <input type="text" name="required_field_abcd" value="">
      <input type="hidden" name="timestamp" value="1784627251664">
      <input type="hidden" name="timestamp_secret" value="signed-timestamp">
      <input type="submit" name="commit" value="Sign in">
    </form>`;
}

function consentHtml() {
  return `<!doctype html><title>Authorize OpenCode</title>
    <form action="https://github.com/login/oauth/authorize" method="post">
      <input type="hidden" name="authenticity_token" value="csrf-consent-456">
      <input type="hidden" name="client_id" value="Iv23liOTxMmED77mtyGd">
      <input type="hidden" name="state" value="provider-state-1234567890">
      <button type="submit" name="cancel" value="1">Cancel</button>
      <button type="submit" name="authorize" value="1">Authorize</button>
    </form>`;
}

function twoFactorHtml() {
  return `<!doctype html><title>Two-factor authentication</title>
    <form action="https://github.com/sessions/two-factor/app" method="post">
      <input type="hidden" name="authenticity_token" value="csrf-otp-789">
      <input type="hidden" name="return_to" value="${OAUTH_URL.replace(
        'https://github.com',
        ''
      ).replaceAll('&', '&amp;')}">
      <input type="text" name="app_otp" autocomplete="one-time-code">
      <button type="submit" name="commit" value="Verify">Verify</button>
    </form>`;
}

function verifiedDeviceHtml() {
  return `<!doctype html><title>Device verification</title>
    <form action="https://github.com/sessions/verified-device" method="post">
      <input type="hidden" name="authenticity_token" value="csrf-device-321">
      <input type="text" name="otp" autocomplete="one-time-code">
      <button type="submit">Verify</button>
    </form>
    <form action="https://github.com/sessions/verified-device/resend" method="post">
      <input type="hidden" name="authenticity_token" value="csrf-resend">
      <button type="submit">Re-send</button>
    </form>`;
}

function authorizedRedirectHtml() {
  const callback =
    'https://auth.opencode.ai/github/callback?code=github-code&amp;state=provider-state';
  return `<!doctype html><title>OAuth application authorized</title>
    <meta http-equiv="refresh" content="0;url=${callback}" data-url="${callback}">
    <script type="application/json" id="client-env">{"featureFlags":["octocaptcha_origin_optimization","passkey_prompt"]}</script>
    <h3>You are being redirected to the authorized application.</h3>
    <p>If your browser does not redirect you back, please visit
      <a id="js-manual-authorize-redirect" href="${callback}">this setup page</a>
      to continue.</p>`;
}

function makeRequest({
  invalidCredentials = false,
  twoFactor = false,
  verifiedDevice = false,
  alreadyAuthorized = false,
} = {}) {
  const calls = [];
  const request = async (jar, url, opts = {}) => {
    const method = opts.method || 'GET';
    calls.push({ url, method, body: opts.body || '' });
    const step = calls.length;

    if (step === 1) {
      assert.match(url, /^https:\/\/auth\.opencode\.ai\/authorize\?/);
      jar.setRaw('authorization=open-auth-session; Path=/', 'auth.opencode.ai');
      return htmlResponse('<a href="/github/authorize">GitHub</a>');
    }
    if (step === 2) {
      assert.equal(url, 'https://auth.opencode.ai/github/authorize');
      jar.setRaw('provider=github; Path=/', 'auth.opencode.ai');
      return redirect(OAUTH_URL);
    }
    if (step === 3) {
      assert.equal(url, OAUTH_URL);
      jar.setRaw('_gh_sess=github-session; Path=/', 'github.com');
      return redirect(LOGIN_URL);
    }
    if (step === 4) {
      assert.equal(url, LOGIN_URL);
      return htmlResponse(loginHtml());
    }
    if (step === 5) {
      assert.equal(url, 'https://github.com/session');
      assert.equal(method, 'POST');
      if (invalidCredentials) {
        return htmlResponse(loginHtml('Incorrect username or password.'));
      }
      jar.setRaw('logged_in=yes; Path=/', 'github.com');
      if (verifiedDevice) {
        return redirect('https://github.com/sessions/verified-device');
      }
      return redirect(
        twoFactor ? 'https://github.com/sessions/two-factor/app' : OAUTH_URL
      );
    }

    if (verifiedDevice) {
      if (step === 6) return htmlResponse(verifiedDeviceHtml());
      if (step === 7) {
        // First POST is resend (fresh verification email).
        assert.equal(url, 'https://github.com/sessions/verified-device/resend');
        assert.equal(method, 'POST');
        return htmlResponse(verifiedDeviceHtml());
      }
      if (step === 8) {
        assert.equal(url, 'https://github.com/sessions/verified-device');
        assert.equal(method, 'POST');
        return redirect(OAUTH_URL);
      }
      if (step === 9) return htmlResponse(consentHtml());
      if (step === 10) {
        assert.equal(url, 'https://github.com/login/oauth/authorize');
        assert.equal(method, 'POST');
        return redirect(
          'https://auth.opencode.ai/github/callback?code=github-code&state=provider-state'
        );
      }
      if (step === 11) {
        return redirect('https://opencode.ai/auth/callback?code=opencode-code');
      }
      if (step === 12) {
        jar.setRaw('auth=Fe26.2**github-result; Path=/', 'opencode.ai');
        return htmlResponse('<title>OpenCode</title>');
      }
    } else if (twoFactor) {
      if (step === 6) return htmlResponse(twoFactorHtml());
      if (step === 7) {
        assert.equal(url, 'https://github.com/sessions/two-factor/app');
        assert.equal(method, 'POST');
        return redirect(OAUTH_URL);
      }
      if (step === 8) {
        if (alreadyAuthorized) return htmlResponse(authorizedRedirectHtml());
        return redirect(
          'https://auth.opencode.ai/github/callback?code=github-code&state=provider-state'
        );
      }
      if (step === 9) {
        assert.match(url, /^https:\/\/auth\.opencode\.ai\/github\/callback\?/);
        assert.match(url, /code=github-code/);
        return redirect('https://opencode.ai/auth/callback?code=opencode-code');
      }
      if (step === 10) {
        jar.setRaw('auth=Fe26.2**github-result; Path=/', 'opencode.ai');
        return htmlResponse('<title>OpenCode</title>');
      }
    } else {
      if (step === 6) return htmlResponse(consentHtml());
      if (step === 7) {
        assert.equal(url, 'https://github.com/login/oauth/authorize');
        assert.equal(method, 'POST');
        return redirect(
          'https://auth.opencode.ai/github/callback?code=github-code&state=provider-state'
        );
      }
      if (step === 8) {
        return redirect('https://opencode.ai/auth/callback?code=opencode-code');
      }
      if (step === 9) {
        jar.setRaw('auth=Fe26.2**github-result; Path=/', 'opencode.ai');
        return htmlResponse('<title>OpenCode</title>');
      }
    }

    throw new Error(`unexpected request ${step}: ${method} ${url}`);
  };
  return { request, calls };
}

test('generateTotp matches the RFC 6238 SHA-1 vector', () => {
  assert.equal(
    generateTotp('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ', {
      timeMs: 59_000,
      digits: 8,
    }),
    '94287082'
  );
});

test('probeGithubProvider reports public OAuth/form shape without state values', async () => {
  const { request } = makeRequest();
  const result = await probeGithubProvider({ request });
  assert.equal(result.oauth.clientId, 'Iv23liOTxMmED77mtyGd');
  assert.equal(result.oauth.redirectUri, 'https://auth.opencode.ai/github/callback');
  assert.equal(result.oauth.scope, 'read:user user:email');
  assert.ok(result.oauth.stateLength > 10);
  assert.equal(result.login.action, 'https://github.com/session');
  assert.ok(result.login.inputNames.includes('timestamp_secret'));
  assert.ok(result.login.inputNames.includes('required_field_abcd'));
  assert.doesNotMatch(JSON.stringify(result), /provider-state-1234567890/);
  assert.doesNotMatch(JSON.stringify(result), /csrf-login/);
});

test('loginAccountGithub replays dynamic login and consent forms to final auth cookie', async () => {
  const { request, calls } = makeRequest();
  const result = await loginAccountGithub(
    { login: 'octocat', password: 'correct horse battery staple' },
    { request }
  );

  assert.equal(result.authCookie, 'Fe26.2**github-result');
  assert.equal(result.meta.mode, 'github-pure-http');
  assert.equal(result.meta.provider, 'github');
  assert.equal(result.meta.consent, true);
  assert.equal(result.meta.twoFactor, false);

  const loginPost = calls.find((call) => call.url === 'https://github.com/session');
  const loginBody = new URLSearchParams(loginPost.body);
  assert.equal(loginBody.get('login'), 'octocat');
  assert.equal(loginBody.get('password'), 'correct horse battery staple');
  assert.equal(loginBody.get('authenticity_token'), 'csrf-login-123');
  assert.equal(loginBody.get('timestamp_secret'), 'signed-timestamp');
  assert.equal(loginBody.get('required_field_abcd'), '');
  assert.equal(loginBody.get('commit'), 'Sign in');

  const consentPost = calls.find(
    (call) =>
      call.url === 'https://github.com/login/oauth/authorize' &&
      call.method === 'POST'
  );
  const consentBody = new URLSearchParams(consentPost.body);
  assert.equal(consentBody.get('authorize'), '1');
  assert.equal(consentBody.has('cancel'), false);
  assert.doesNotMatch(JSON.stringify(result.meta), /correct horse|csrf|github-code/);
});

test('loginAccountGithub submits Outlook email OTP on verified-device', async () => {
  let emailFetches = 0;
  const { request, calls } = makeRequest({ verifiedDevice: true });
  const result = await loginAccountGithub(
    {
      login: 'user@outlook.com',
      email: 'user@outlook.com',
      password: 'secret',
      emailPassword: 'mailbox',
    },
    {
      request,
      resendDeviceEmail: true,
      fetchEmailOtp: async ({ url }) => {
        emailFetches += 1;
        assert.match(url, /verified-device/);
        return '112233';
      },
    }
  );
  assert.equal(emailFetches, 1);
  assert.equal(result.authCookie, 'Fe26.2**github-result');
  assert.equal(result.meta.twoFactor, true);
  const devicePost = calls.find(
    (call) =>
      call.url === 'https://github.com/sessions/verified-device' &&
      call.method === 'POST'
  );
  assert.equal(new URLSearchParams(devicePost.body).get('otp'), '112233');
});

test('loginAccountGithub computes and submits TOTP without exposing it in metadata', async () => {
  const { request, calls } = makeRequest({ twoFactor: true });
  const result = await loginAccountGithub(
    { login: 'octocat', password: 'secret' },
    {
      request,
      totpSecret: 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ',
      now: 59_000,
    }
  );

  const otpPost = calls.find(
    (call) =>
      call.url === 'https://github.com/sessions/two-factor/app' &&
      call.method === 'POST'
  );
  assert.equal(new URLSearchParams(otpPost.body).get('app_otp'), '287082');
  assert.equal(result.meta.twoFactor, true);
  assert.doesNotMatch(JSON.stringify(result.meta), /287082|GEZDG/);
});

test('loginAccountGithub follows OAuth authorized meta-refresh without captcha false positive', async () => {
  const { request, calls } = makeRequest({
    twoFactor: true,
    alreadyAuthorized: true,
  });
  const result = await loginAccountGithub(
    { login: 'octocat', password: 'secret', totpSecret: 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ' },
    { request, now: 59_000 }
  );
  assert.equal(result.authCookie, 'Fe26.2**github-result');
  assert.equal(result.meta.twoFactor, true);
  const callbackGet = calls.find((call) =>
    String(call.url).startsWith(
      'https://auth.opencode.ai/github/callback?code=github-code'
    )
  );
  assert.ok(callbackGet, 'should follow HTML meta-refresh into OpenAuth callback');
  assert.equal(callbackGet.method, 'GET');
});

test('GitHub TOTP environment fallback supports the GUI provider path', async () => {
  const previous = process.env.GITHUB_TOTP_SECRET;
  process.env.GITHUB_TOTP_SECRET =
    'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
  try {
    const { request, calls } = makeRequest({ twoFactor: true });
    const result = await loginAccountGithub(
      { login: 'octocat', password: 'secret' },
      { request, now: 59_000 }
    );
    const otpPost = calls.find(
      (call) =>
        call.url === 'https://github.com/sessions/two-factor/app' &&
        call.method === 'POST'
    );
    assert.equal(new URLSearchParams(otpPost.body).get('app_otp'), '287082');
    assert.equal(result.meta.twoFactor, true);
  } finally {
    if (previous === undefined) delete process.env.GITHUB_TOTP_SECRET;
    else process.env.GITHUB_TOTP_SECRET = previous;
  }
});

test('unified protocol entry dispatches provider=github without Google mint', async () => {
  const { loginAccountProtocol } = await import('../src/protocolLogin.js');
  const { request } = makeRequest();
  const result = await loginAccountProtocol(
    { email: 'octocat@example.test', password: 'secret' },
    { provider: 'github', request }
  );
  assert.equal(result.authCookie, 'Fe26.2**github-result');
  assert.equal(result.meta.mode, 'github-pure-http');
});

test('loginAccountGithub classifies the live invalid-credential page and stops', async () => {
  const { request, calls } = makeRequest({ invalidCredentials: true });
  await assert.rejects(
    () =>
      loginAccountGithub(
        { login: 'nonexistent-user', password: 'not-a-password' },
        { request }
      ),
    (error) => {
      assert.ok(error instanceof GithubLoginError);
      assert.equal(error.kind, 'credentials');
      assert.match(error.message, /Incorrect username or password/);
      return true;
    }
  );
  assert.equal(calls.length, 5);
});

test('loginAccountGithub rejects missing credentials before network access', async () => {
  let requests = 0;
  await assert.rejects(
    () => loginAccountGithub({}, { request: async () => requests++ }),
    (error) => error instanceof GithubLoginError && error.kind === 'input'
  );
  assert.equal(requests, 0);
});
