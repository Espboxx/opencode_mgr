// 子进程抓单账号数据。main spawn 此脚本，避免在 Electron 主进程内跑 puppeteer（会 hang）。
// 用法: node scripts/fetch-one.mjs <authCookie> <workspaceId>
// 输出: 一行 JSON（DashboardData）到 stdout；失败输出 ERR: <msg>
import puppeteer from 'puppeteer';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execSync } from 'node:child_process';
import { fetchDashboard, getWorkspaceId } from '../src/opencodeClient.js';

const [authCookie, workspaceIdArg] = process.argv.slice(2);
if (!authCookie) { console.log('ERR: missing authCookie'); process.exit(1); }

const tmpDir = mkdtempSync(join(tmpdir(), 'ocm-'));
const browser = await puppeteer.launch({
  headless: true,
  userDataDir: tmpDir,
  args: ['--disable-blink-features=AutomationControlled', '--no-sandbox', '--disable-gpu'],
});
const chromePid = browser.process()?.pid;
try {
  const page = await browser.newPage();
  await page.setCookie({ name: 'auth', value: authCookie, domain: 'opencode.ai', path: '/', httpOnly: true, secure: true, sameSite: 'Lax' });
  await page.setCookie({ name: 'oc_locale', value: 'zh', domain: 'opencode.ai', path: '/', secure: true, sameSite: 'Lax' });
  let wid = workspaceIdArg;
  if (!wid) wid = await getWorkspaceId(authCookie, { page });
  const d = await fetchDashboard(authCookie, wid, { page });
  // 检测 session 失效：wid 为空，或 dashboard 关键字段全为 null（cookie 被服务端吊销但 timestamp 未过期）
  const authDead = wid == null || (d.email === null && d.limits.fiveHour === null);
  if (authDead) {
    console.log(JSON.stringify({ ok: false, error: 'session expired or invalid' }));
  } else {
    console.log(JSON.stringify({ ok: true, workspaceId: wid, dashboard: d }));
  }
} catch (e) {
  console.log(JSON.stringify({ ok: false, error: e.message }));
} finally {
  await browser.close().catch(() => {});
  // Windows 下 puppeteer browser.close 常留 zombie chrome，强杀进程树避免锁下次 launch
  if (chromePid) {
    try { execSync(`taskkill /PID ${chromePid} /T /F`, { stdio: 'ignore', windowsHide: true }); } catch {}
  }
  rmSync(tmpDir, { recursive: true, force: true });
}

