import { app, BrowserWindow, ipcMain } from 'electron';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { readFileSync } from 'node:fs';
import puppeteer from 'puppeteer';
import { parseAccounts } from './accountParser.js';
import { loadSessions, saveSessions, isExpired } from './sessionStore.js';
import { loginAccount } from './puppeteerLogin.js';
import { fetchDashboard, getWorkspaceId } from './opencodeClient.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ACCOUNTS_FILE = join(__dirname, '..', '测试账号.txt');
const SESSIONS_FILE = join(__dirname, '..', 'accounts.json');

let records = []; // AccountRecord[]
let sharedBrowser = null; // 复用 puppeteer browser 抓数据（headless）

async function getBrowser() {
  if (!sharedBrowser || !sharedBrowser.connected) {
    sharedBrowser = await puppeteer.launch({
      headless: 'new',
      args: ['--disable-blink-features=AutomationControlled'],
    });
  }
  return sharedBrowser;
}

function loadAll() {
  const fileAccounts = parseAccounts(readFileSync(ACCOUNTS_FILE, 'utf8'));
  const saved = loadSessions(SESSIONS_FILE);
  const byEmail = new Map(saved.map((r) => [r.email, r]));
  records = fileAccounts.map((a) => {
    const s = byEmail.get(a.email);
    return s ? { ...s, password: a.password } : { ...a, status: '未登录' };
  });
}

function persist() {
  saveSessions(SESSIONS_FILE, records);
}
function win() {
  return BrowserWindow.getAllWindows()[0];
}
function push(record) {
  win()?.webContents.send('update', record);
}

// 用 cookie 创建注入好的 page（复用 sharedBrowser）
async function pageWithCookie(authCookie) {
  const browser = await getBrowser();
  const page = await browser.newPage();
  await page.setCookie({
    name: 'auth',
    value: authCookie,
    domain: 'opencode.ai',
    path: '/',
    httpOnly: true,
    secure: true,
    sameSite: 'Lax',
  });
  await page.setCookie({
    name: 'oc_locale',
    value: 'zh',
    domain: 'opencode.ai',
    path: '/',
    secure: true,
    sameSite: 'Lax',
  });
  return page;
}

async function ensureSession(record) {
  if (record.session && !isExpired(record.session)) return record.session;
  // 需登录
  const { authCookie, expiresAt } = await loginAccount(record, {
    onManualChallenge: (a) =>
      push({ ...record, status: '需手动验证', lastError: '请在弹出窗口完成 Google 验证' }),
  });
  record.session = { authCookie, expiresAt };
  // 拿 workspaceId
  const page = await pageWithCookie(authCookie);
  try {
    record.workspaceId = await getWorkspaceId(authCookie, { page });
  } finally {
    await page.close().catch(() => {});
  }
  persist();
  return record.session;
}

async function doFetchOne(record) {
  if (!record.session) return;
  try {
    const page = await pageWithCookie(record.session.authCookie);
    let wid = record.workspaceId;
    try {
      if (!wid) wid = await getWorkspaceId(record.session.authCookie, { page });
      record.workspaceId = wid;
      const d = await fetchDashboard(record.session.authCookie, wid, { page });
      record.dashboard = d;
      record.lastFetchAt = Date.now();
      record.status = '在线';
      record.lastError = undefined;
    } finally {
      await page.close().catch(() => {});
    }
  } catch (e) {
    record.status = '在线(数据失败)';
    record.lastError = e.message;
  }
  push({ ...record });
}

async function doLoginOne(record) {
  record.status = '登录中';
  push({ ...record });
  try {
    await ensureSession(record);
    record.status = '在线';
    push({ ...record });
    await doFetchOne(record);
  } catch (e) {
    record.status = '失败';
    record.lastError = e.message;
    push({ ...record });
  }
}

ipcMain.handle('get-accounts', () =>
  records.map((r) => ({ ...r, password: undefined }))
);
ipcMain.handle('login-all', async () => {
  for (const r of records) if (r.status !== '在线') await doLoginOne(r);
});
ipcMain.handle('login-one', async (_e, email) => {
  const r = records.find((x) => x.email === email);
  if (r) await doLoginOne(r);
});
ipcMain.handle('refresh-all', async () => {
  for (const r of records) if (r.session) await doFetchOne(r);
});
ipcMain.handle('refresh-one', async (_e, email) => {
  const r = records.find((x) => x.email === email);
  if (r) await doFetchOne(r);
});

app.whenReady().then(() => {
  loadAll();
  const bw = new BrowserWindow({
    width: 1100,
    height: 700,
    webPreferences: {
      preload: join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  bw.loadFile(join(__dirname, '..', 'renderer', 'index.html'));
  // 启动即用已有 session 抓数据
  for (const r of records) if (r.session && !isExpired(r.session)) doFetchOne(r);
});

app.on('window-all-closed', async () => {
  if (sharedBrowser) await sharedBrowser.close().catch(() => {});
  app.quit();
});
