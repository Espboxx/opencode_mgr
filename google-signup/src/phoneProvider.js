/**
 * SMS / voice verification provider interface.
 * Implement against a real API later; NullProvider always fails closed.
 */

/**
 * @typedef {object} PhoneLease
 * @property {string} id
 * @property {string} e164  e.g. +15551234567
 * @property {string} [provider]
 */

/**
 * @typedef {object} PhoneProvider
 * @property {() => Promise<PhoneLease|null>} leaseNumber
 * @property {(lease: PhoneLease, timeoutMs?: number) => Promise<string|null>} waitForCode
 * @property {(lease: PhoneLease) => Promise<void>} release
 */

/** @implements {PhoneProvider} */
export class NullPhoneProvider {
  async leaseNumber() {
    return null;
  }

  async waitForCode() {
    return null;
  }

  async release() {
    /* no-op */
  }
}

/**
 * Factory: env GOOGLE_SIGNUP_PHONE_PROVIDER=null|stub
 * @returns {PhoneProvider}
 */
export function createPhoneProvider() {
  const kind = (process.env.GOOGLE_SIGNUP_PHONE_PROVIDER || 'null').toLowerCase();
  if (kind === 'stub') {
    return new StubPhoneProvider();
  }
  return new NullPhoneProvider();
}

/** Dev stub: returns a fake number and never receives SMS. */
export class StubPhoneProvider {
  async leaseNumber() {
    return {
      id: 'stub-' + Date.now(),
      e164: '+10000000000',
      provider: 'stub',
    };
  }

  async waitForCode(_lease, _timeoutMs = 60_000) {
    return null;
  }

  async release() {
    /* no-op */
  }
}
