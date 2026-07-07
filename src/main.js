import { app, BrowserWindow, ipcMain } from 'electron';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { readFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { parseAccounts } from './accountParser.js';
import { loadSessions, saveSessions, isExpired } from './sessionStore.js';
import { loginAccount } from './puppeteerLogin.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ACCOUNTS_FILE = join(__dirname, '..', '测试账号.txt');
const SESSIONS_FILE = join(__dirname, '..', 'accounts.json');
const FETCH_SCRIPT = join(__dirname, '..', 'scripts', 'fetch-one.mjs');
// 用系统 node 跑子进程（Electron 内 process.execPath=electron.exe，ELECTRON_RUN_AS_NODE 模式下 puppeteer 第二次 launch 会 hang）
const NODE_EXE = 'C:\\Program Files\\nodejs\\node.exe';

let records = []; // AccountRecord[]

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

// 用独立 node 子进程抓数据（在 Electron 主进程内跑 puppeteer 会 hang）
function fetchViaSubprocess(authCookie, workspaceId) {
  return new Promise((resolve) => {
    let settled = false;
    const done = (v) => { if (!settled) { settled = true; resolve(v); } };
    const child = spawn(NODE_EXE, [FETCH_SCRIPT, authCookie, workspaceId || ''], {
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
      detached: true,
      env: { PATH: process.env.PATH, USERPROFILE: process.env.USERPROFILE, LOCALAPPDATA: process.env.LOCALAPPDATA, TEMP: process.env.TEMP, TMP: process.env.TMP, SYSTEMROOT: process.env.SYSTEMROOT },
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => { stdout += d.toString(); });
    child.stderr.on('data', (d) => { stderr += d.toString(); });
    child.on('error', (e) => done({ ok: false, error: '子进程启动失败: ' + e.message }));
    child.on('close', () => {
      const line = stdout.trim().split('\n').pop();
      try { done(JSON.parse(line)); }
      catch { done({ ok: false, error: (stderr || '').slice(0, 200) || line || '无输出' }); }
    });
    child.unref();
    // 硬超时，防 child 不退出卡死
    setTimeout(() => {
      try { child.kill('SIGKILL'); } catch {}
      done({ ok: false, error: '抓数据超时(90s)' });
    }, 90000);
  });
}

async function ensureSession(record) {
  if (record.session && !isExpired(record.session)) return record.session;
  // 需登录
  const { authCookie, expiresAt } = await loginAccount(record, {
    onManualChallenge: (a) =>
      push({ ...record, status: '需手动验证', lastError: '请在弹出窗口完成 Google 验证' }),
  });
  record.session = { authCookie, expiresAt };
  persist();
  return record.session;
}

async function doFetchOne(record) {
  if (!record.session) return;
  try {
    const res = await fetchViaSubprocess(record.session.authCookie, record.workspaceId);
    if (!res.ok) throw new Error(res.error || '未知错误');
    if (res.workspaceId) record.workspaceId = res.workspaceId;
    record.dashboard = res.dashboard;
    record.lastFetchAt = Date.now();
    record.status = '在线';
    record.lastError = undefined;
    persist();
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
  // 启动即用已有 session 串行抓数据（并发 launch 会 race 卡住）
  (async () => {
    for (const r of records) if (r.session && !isExpired(r.session)) await doFetchOne(r);
  })();
});

app.on('window-all-closed', () => {
  app.quit();
});
