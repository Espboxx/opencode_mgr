import puppeteer from 'puppeteer';
import { readFileSync } from 'node:fs';
const accounts = JSON.parse(readFileSync(new URL('../accounts.json', import.meta.url), 'utf8'));
const AUTH_COOKIE = accounts.find(a => a.session)?.session.authCookie;
if (!AUTH_COOKIE) { console.log('ERR: no account with session in accounts.json'); process.exit(1); }
const WRK = 'wrk_01KWS1GZSR7G5XDEWZ3PV26GHW';
const browser = await puppeteer.launch({ headless: 'new', args:['--disable-blink-features=AutomationControlled'] });
const page = await browser.newPage();
await page.setCookie({ name: 'auth', value: AUTH_COOKIE, domain: 'opencode.ai', path: '/', httpOnly: true, secure: true, sameSite: 'Lax' });
await page.setCookie({ name: 'oc_locale', value: 'zh', domain: 'opencode.ai', path: '/', secure: true, sameSite: 'Lax' });
await page.goto(`https://opencode.ai/workspace/${WRK}/go`, { waitUntil: 'networkidle2', timeout: 60000 });
await new Promise(r=>setTimeout(r,2000));
const dump = await page.evaluate(() => {
  const r = window._$HY && window._$HY.r;
  if (!r) return { noHY: true, hasWindow: typeof window!=='undefined', keys: Object.keys(window).filter(k=>/HY|\$R/i.test(k)) };
  const keys = Object.keys(r);
  const sample = {};
  for (const k of keys.slice(0, 40)) {
    const v = r[k];
    sample[k] = { type: typeof v, hasV: v && 'v' in v, v: v && 'v' in v ? v.v : (v && typeof v==='object' ? Object.keys(v).slice(0,5) : v) };
  }
  return { keys, sample };
});
console.log(JSON.stringify(dump, null, 2).slice(0, 4000));
await browser.close();
