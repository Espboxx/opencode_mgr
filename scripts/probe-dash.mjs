// 探测 v7：注入 cookie，导航 usage + keys 页，抓额度/key 数据。
import puppeteer from 'puppeteer';
import { readFileSync } from 'node:fs';

const accounts = JSON.parse(readFileSync(new URL('../accounts.json', import.meta.url), 'utf8'));
const AUTH_COOKIE = accounts.find(a => a.session)?.session.authCookie;
if (!AUTH_COOKIE) { console.log('ERR: no account with session in accounts.json'); process.exit(1); }
const WRK = 'wrk_01KWS1GZSR7G5XDEWZ3PV26GHW';

const browser = await puppeteer.launch({ headless: false, defaultViewport: null, args:['--disable-blink-features=AutomationControlled'] });
const page = await browser.newPage();

const responses = [];
page.on('response', async (res) => {
  const url = res.url();
  const req = res.request();
  if (/\.(css|png|jpe?g|svg|woff2?|ico|map|wasm)(\?|$)/i.test(url)) return;
  const ct = res.headers()['content-type'] || '';
  if (/(javascript|ecmascript|text\/css|font|image\/|event-stream)/i.test(ct)) return;
  let bodyPreview = '';
  try { bodyPreview = (await res.text()).slice(0, 8000); } catch {}
  responses.push({ method: req.method(), url, status: res.status(), ct, bodyPreview });
  if (!/google|gstatic|googleapis|cloudflare|recaptcha|adguard/i.test(url)) {
    console.log(`[${res.status()}] ${ct.slice(0,28)} ${req.method()} ${url.slice(0,180)}`);
  }
});

await page.setCookie({ name: 'auth', value: AUTH_COOKIE, domain: 'opencode.ai', path: '/', httpOnly: true, secure: true, sameSite: 'Lax' });
await page.setCookie({ name: 'oc_locale', value: 'zh', domain: 'opencode.ai', path: '/', secure: true, sameSite: 'Lax' });

async function dumpPage(label) {
  console.log(`\n########## ${label} ##########`);
  console.log('URL:', page.url());
  const info = await page.evaluate(() => ({
    bodyText: document.body.innerText.slice(0, 4000),
  }));
  console.log('--- bodyText ---');
  console.log(info.bodyText);
}

for (const sub of ['usage', 'keys', 'billing', 'go']) {
  responses.length = 0;
  console.log(`\n========= 导航 /workspace/${WRK}/${sub} =========`);
  await page.goto(`https://opencode.ai/workspace/${WRK}/${sub}`, { waitUntil: 'networkidle2', timeout: 60000 });
  await new Promise(r => setTimeout(r, 3000));
  await dumpPage(sub);
  console.log(`--- ${sub} 抓到的非静态响应 ---`);
  for (const r of responses) {
    if (/google|gstatic|googleapis|cloudflare|recaptcha|adguard|fonts\.|jsdelivr|unpkg|webmanifest/i.test(r.url)) continue;
    if (/\.js(\?|$)/i.test(r.url)) continue;
    console.log(`\n+++ [${r.status}] ${r.ct.slice(0,28)} ${r.method} ${r.url} +++`);
    console.log(r.bodyPreview.replace(/\s+/g,' ').slice(0, 3500));
  }
}

await browser.close();
