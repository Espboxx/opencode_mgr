/**
 * Generate candidate Google usernames / passwords for signup attempts.
 */

const ADJECTIVES = [
  'quiet',
  'rapid',
  'silver',
  'amber',
  'coral',
  'neon',
  'lunar',
  'cedar',
];
const NOUNS = [
  'river',
  'pixel',
  'orbit',
  'maple',
  'nova',
  'harbor',
  'ember',
  'quartz',
];

function pick(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

function randDigits(n) {
  let s = '';
  for (let i = 0; i < n; i++) s += String(Math.floor(Math.random() * 10));
  return s;
}

/**
 * @param {{ seed?: string, username?: string, password?: string, firstName?: string, lastName?: string }} [opts]
 */
export function generateAccountCandidate(opts = {}) {
  const username =
    opts.username ||
    `${pick(ADJECTIVES)}${pick(NOUNS)}${randDigits(4)}`.toLowerCase();
  // Gmail local-part rules are stricter; this is only a candidate generator.
  const password =
    opts.password ||
    `Gx${randDigits(2)}${pick(NOUNS)}!${randDigits(3)}A`;
  return {
    firstName: opts.firstName || pick(ADJECTIVES),
    lastName: opts.lastName || pick(NOUNS),
    username,
    // email filled after Google accepts username, or when using custom domain
    email: opts.email || `${username}@gmail.com`,
    password,
    birthday: opts.birthday || {
      year: 1995 + Math.floor(Math.random() * 8),
      month: 1 + Math.floor(Math.random() * 12),
      day: 1 + Math.floor(Math.random() * 28),
    },
    gender: opts.gender || 'prefer_not',
  };
}

/**
 * Format for sharing with login tool: user----pass
 * @param {{ email: string, password: string }} acc
 */
export function toLineFormat(acc) {
  return `${acc.email}----${acc.password}`;
}
