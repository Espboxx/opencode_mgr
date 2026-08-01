/**
 * GitHub device-verification email OTP helpers.
 */

export function extractGithubDeviceVerificationCodes(text) {
  const raw = String(text || '');
  const found = [];
  const push = (code) => {
    if (code && !found.includes(code)) found.push(code);
  };
  for (const m of raw.matchAll(/Verification code:\s*([0-9]{6,8})\b/gi)) {
    push(m[1]);
  }
  for (const m of raw.matchAll(/verification code is[:\s]+([0-9]{6,8})\b/gi)) {
    push(m[1]);
  }
  if (!found.length && /verify your device|unrecognized device/i.test(raw)) {
    const near = raw.match(
      /(?:verify your device|unrecognized device)[\s\S]{0,400}?\b([0-9]{6})\b/i
    );
    push(near?.[1]);
  }
  return found;
}

export function extractGithubDeviceVerificationCode(text) {
  return extractGithubDeviceVerificationCodes(text)[0] || null;
}

export class GithubEmailOtpError extends Error {
  constructor(message, details = {}) {
    super(message);
    this.name = 'GithubEmailOtpError';
    this.kind = details.kind || 'email-otp';
  }
}

/** Lazy-load Electron Outlook reader to avoid hard Electron dependency in unit tests. */
export async function fetchGithubDeviceCodeFromOutlook(opts = {}) {
  const { fetchGithubDeviceCodeFromOutlook: impl } = await import(
    './outlookBrowserMail.js'
  );
  try {
    return await impl(opts);
  } catch (e) {
    const err = new GithubEmailOtpError(e?.message || String(e), {
      kind: e?.kind || 'email-otp',
    });
    throw err;
  }
}
