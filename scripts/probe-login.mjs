// 探测脚本：登录第一个测试账号，监听所有网络响应，dump 可能含额度/key 的 JSON。
import puppeteer from 'puppeteer';
import { parseAccounts } from '../src/accountParser.js';
import { readFileSync } from 'node:fs';

const ACCOUNTS_FILE = '测试账号.txt';
const AUTHORIZE_URL = 'https://auth.opencode.ai/authorize?client_id=app&redirect_uri=https%3A%2F%2Fopencode.ai%2Fauth%2Fcallback&response_type=code&state=probe-state-1';

const accounts = parseAccounts(readFileSync(ACCOUNTS_FILE, 'utf8'));
if (!accounts.length) { console.error('无账号'); process.exit(1); }
const acc = accounts[0];
console.log('登录账号:', acc.email);

const browser = await puppeteer.launch({ headless: false, defaultViewport: null });
const page = await browser.newPage();

const responses = [];
page.on('response', async (res) => {
  const url = res.url();
  const req = res.request();
  // 只记 XHR/fetch 类（排除 css/图片/字体/js）
  if (/\.(css|png|jpg|jpeg|svg|woff2?|ico|js)(\?|$)/i.test(url)) return;
  try {
    const ct = res.headers()['content-type'] || '';
    if (!ct.includes('json')) return;
    const body = await res.text();
    responses.push({ method: req.method(), url, status: res.status(), bodyPreview: body.slice(0, 2000) });
    console.log(`[${res.status()}] ${req.method()} ${url}`);
  } catch { /* 响应体不可读，跳过 */ }
});

await page.goto(AUTHORIZE_URL, { waitUntil: 'networkidle2' });

// Google 登录流程：填 email
try {
  await page.waitForSelector('input[type="email"]', { timeout: 15000 });
  await page.type('input[type="email"]', acc.email, { delay: 50 });
  await page.click('#identifierNext, [role=button]');
} catch (e) { console.log('email 步骤异常/可能已跳过:', e.message); }

// 填 password
try {
  await page.waitForSelector('input[type="password"]', { visible: true, timeout: 20000 });
  await page.type('input[type="password"]', acc.password, { delay: 50 });
  await page.click('#passwordNext, [role=button]');
} catch (e) { console.log('password 步骤异常:', e.message); }

console.log('等待 callback 或验证码页...（如需手动过验证码，请在浏览器窗口操作）');
console.log('探测将在捕获 callback 后再等 20 秒抓 dashboard 请求，然后退出。');

// 等 callback URL
try {
  await page.waitForFunction(
    () => location.href.includes('opencode.ai/auth/callback'),
    { timeout: 300000 } // 5 分钟，期间可手动过验证码
  );
  console.log('callback 命中:', page.url());
} catch (e) {
  console.log('未在 5 分钟内拿到 callback，退出探测。');
}

// callback 后 opencode 会再发若干请求；再等 20s 抓全
await new Promise(r => setTimeout(r, 20000));

console.log('\n===== 抓到的 JSON 响应 =====');
console.log(JSON.stringify(responses, null, 2));
console.log('===== 当前最终 URL =====', page.url());
console.log('===== cookies =====');
console.log(JSON.stringify(await browser.cookies(), null, 2));

await browser.close();
