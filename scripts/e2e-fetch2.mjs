// 测 account2 cookie 抓数据
import puppeteer from 'puppeteer';
import { fetchDashboard } from '../src/opencodeClient.js';
import { readFileSync } from 'node:fs';

const a = JSON.parse(readFileSync('accounts.json', 'utf8'));
const r = a.find(x => x.email.includes('fiyaz'));
const { authCookie, } = r.session;
const wid = r.workspaceId;

const browser = await puppeteer.launch({ headless: 'new', args: ['--disable-blink-features=AutomationControlled'] });
const page = await browser.newPage();
page.on('console', m => console.log('[page console]', m.type(), m.text().slice(0,200)));
page.on('requestfailed', req => console.log('[reqfail]', req.url().slice(0,120), req.failure()?.errorText));
await page.setCookie({ name: 'auth', value: authCookie, domain: 'opencode.ai', path: '/', httpOnly: true, secure: true, sameSite: 'Lax' });
await page.setCookie({ name: 'oc_locale', value: 'zh', domain: 'opencode.ai', path: '/', secure: true, sameSite: 'Lax' });

console.log('wid:', wid);
const t0 = Date.now();
try {
  const d = await fetchDashboard(authCookie, wid, { page });
  console.log('耗时', ((Date.now()-t0)/1000).toFixed(1)+'s');
  console.log(JSON.stringify(d, null, 2).slice(0, 1500));
} catch (e) {
  console.log('ERR', e.message);
}
await browser.close();
