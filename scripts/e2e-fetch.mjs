// e2e 烟测: 用已抓到的 auth cookie 测 getWorkspaceId + fetchDashboard (Task 4 浏览器函数, 之前未测)
import puppeteer from 'puppeteer';
import { fetchDashboard, getWorkspaceId } from '../src/opencodeClient.js';

const AUTH_COOKIE = 'Fe26.2**1088a87c927aaf9cba15b8db5ad69a18532931b5f6d91c352e9b693d94fa2ea2*5MImGXNan6-AdDbT3XHKQQ*oseCYQFKEAvGwwHxPnIINiFZP2iLQiQkCanUPrGp46dLr1F1mRS3eVisVK8vF1TT_FZCKLHXhj3wl49IQzicwSKulsmyOnD9sO4vDc9sMUe0mLIVkrsKdMnfbtrfU3nmplEBiHMRDo_36THnqByOhhFlGvhLdmbTkjQWWRbhKQ2s9U3XuDvHbmzr5HSaighubfR6Bv3hN4F6G8uRDvqMiJk56P6yGDF4L7Mm9OGyPz7PXJTuT0dV9h0x0NlneFdAU4A3O62RZyrWLbY-mc7VqBUtVOe_nlFFmdPhwtwL9PE0WHFh7sCRJtkktwhG_eCB9oAogp1Ph0EsIZLxEOJT-d1vQVeP1Cmjxdp1nvxYUfQ*1814986563760*97067e66cb26a9eebcc076dbd0b13d40615a775be9155978d1cf1a4903e0ca53*clQsj-4YVXcJx4_afehAqv5pZTvOZdV2Dp3sQ5uUvcI';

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
