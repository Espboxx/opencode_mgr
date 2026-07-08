// 用 opencode auth cookie 探测常见 dashboard/usage/key API
import { readFileSync } from 'node:fs';

const accounts = JSON.parse(readFileSync(new URL('../accounts.json', import.meta.url), 'utf8'));
const AUTH_COOKIE = accounts.find(a => a.session)?.session.authCookie;
if (!AUTH_COOKIE) { console.log('ERR: no account with session in accounts.json'); process.exit(1); }
const headers = {
  'cookie': `auth=${AUTH_COOKIE}; oc_locale=zh`,
  'accept': 'application/json,*/*',
  'user-agent': 'Mozilla/5.0',
};

const paths = [
  'https://opencode.ai/api/usage',
  'https://opencode.ai/api/me',
  'https://opencode.ai/api/account',
  'https://opencode.ai/api/keys',
  'https://opencode.ai/api/user',
  'https://opencode.ai/api/credits',
  'https://opencode.ai/api/quota',
  'https://opencode.ai/api/limits',
  'https://opencode.ai/api/billing',
  'https://opencode.ai/api/session',
  'https://opencode.ai/api/go',
  'https://opencode.ai/api/go/usage',
  'https://opencode.ai/api/go/keys',
  'https://opencode.ai/dashboard',
  'https://opencode.ai/app',
  'https://opencode.ai/account',
  'https://opencode.ai/zh/account',
  'https://opencode.ai/zh/app',
  'https://opencode.ai/zh/dashboard',
];

for (const p of paths) {
  try {
    const r = await fetch(p, { headers, redirect: 'manual' });
    const ct = r.headers.get('content-type') || '';
    const body = (await r.text()).slice(0, 600);
    console.log(`[${r.status}] ${ct.slice(0,30)} ${p}`);
    if (body && !/^<!DOCTYPE|<html/i.test(body)) console.log('   ', body.replace(/\s+/g,' ').slice(0,400));
  } catch (e) { console.log(`[ERR] ${p} ${e.message}`); }
}
