// e2e 烟测: 用已抓到的 auth cookie 测 getWorkspaceId + fetchDashboard (Task 4 浏览器函数, 之前未测)
import puppeteer from 'puppeteer';
import { readFileSync } from 'node:fs';
import { fetchDashboard, getWorkspaceId } from '../src/opencodeClient.js';

const accounts = JSON.parse(readFileSync(new URL('../accounts.json', import.meta.url), 'utf8'));
const AUTH_COOKIE = accounts.find(a => a.session)?.session.authCookie;
if (!AUTH_COOKIE) { console.log('ERR: no account with session in accounts.json'); process.exit(1); }

const browser = await puppeteer.launch({ headless: 'new', args: ['--disable-blink-features=AutomationControlled'] });
const page = await browser.newPage();
await page.setCookie({ name: 'auth', value: AUTH_COOKIE, domain: 'opencode.ai', path: '/', httpOnly: true, secure: true, sameSite: 'Lax' });
await page.setCookie({ name: 'oc_locale', value: 'zh', domain: 'opencode.ai', path: '/', secure: true, sameSite: 'Lax' });

console.log('=== getWorkspaceId ===');
const wid = await getWorkspaceId(AUTH_COOKIE, { page });
console.log('workspaceId:', wid);

if (wid) {
  console.log('\n=== fetchDashboard ===');
  const d = await fetchDashboard(AUTH_COOKIE, wid, { page });
  console.log(JSON.stringify(d, null, 2));
}

await browser.close();
