// 探测 v7：注入 cookie，导航 usage + keys 页，抓额度/key 数据。
import puppeteer from 'puppeteer';

const AUTH_COOKIE = 'Fe26.2**1088a87c927aaf9cba15b8db5ad69a18532931b5f6d91c352e9b693d94fa2ea2*5MImGXNan6-AdDbT3XHKQQ*oseCYQFKEAvGwwHxPnIINiFZP2iLQiQkCanUPrGp46dLr1F1mRS3eVisVK8vF1TT_FZCKLHXhj3wl49IQzicwSKulsmyOnD9sO4vDc9sMUe0mLIVkrsKdMnfbtrfU3nmplEBiHMRDo_36THnqByOhhFlGvhLdmbTkjQWWRbhKQ2s9U3XuDvHbmzr5HSaighubfR6Bv3hN4F6G8uRDvqMiJk56P6yGDF4L7Mm9OGyPz7PXJTuT0dV9h0x0NlneFdAU4A3O62RZyrWLbY-mc7VqBUtVOe_nlFFmdPhwtwL9PE0WHFh7sCRJtkktwhG_eCB9oAogp1Ph0EsIZLxEOJT-d1vQVeP1Cmjxdp1nvxYUfQ*1814986563760*97067e66cb26a9eebcc076dbd0b13d40615a775be9155978d1cf1a4903e0ca53*clQsj-4YVXcJx4_afehAqv5pZTvOZdV2Dp3sQ5uUvcI';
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
