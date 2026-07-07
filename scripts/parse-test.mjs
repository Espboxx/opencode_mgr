import puppeteer from 'puppeteer';
const AUTH_COOKIE = 'Fe26.2**1088a87c927aaf9cba15b8db5ad69a18532931b5f6d91c352e9b693d94fa2ea2*5MImGXNan6-AdDbT3XHKQQ*oseCYQFKEAvGwwHxPnIINiFZP2iLQiQkCanUPrGp46dLr1F1mRS3eVisVK8vF1TT_FZCKLHXhj3wl49IQzicwSKulsmyOnD9sO4vDc9sMUe0mLIVkrsKdMnfbtrfU3nmplEBiHMRDo_36THnqByOhhFlGvhLdmbTkjQWWRbhKQ2s9U3XuDvHbmzr5HSaighubfR6Bv3hN4F6G8uRDvqMiJk56P6yGDF4L7Mm9OGyPz7PXJTuT0dV9h0x0NlneFdAU4A3O62RZyrWLbY-mc7VqBUtVOe_nlFFmdPhwtwL9PE0WHFh7sCRJtkktwhG_eCB9oAogp1Ph0EsIZLxEOJT-d1vQVeP1Cmjxdp1nvxYUfQ*1814986563760*97067e66cb26a9eebcc076dbd0b13d40615a775be9155978d1cf1a4903e0ca53*clQsj-4YVXcJx4_afehAqv5pZTvOZdV2Dp3sQ5uUvcI';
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
