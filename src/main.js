import { app, BrowserWindow, ipcMain } from 'electron';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { spawn, execSync } from 'node:child_process';
import { loadSessions, saveSessions, isExpired } from './sessionStore.js';
import { loginAccount } from './puppeteerLogin.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const SESSIONS_FILE = join(__dirname, '..', 'accounts.json');
const FETCH_SCRIPT = join(__dirname, '..', 'scripts', 'fetch-one.mjs');

let records = []; // AccountRecord[]

function loadAll() {
  records = loadSessions(SESSIONS_FILE);
}

function persist() {
  saveSessions(SESSIONS_FILE, records);
}

let isRefreshing = false;

async function refreshAll() {
  if (isRefreshing) return; // 防定时器与按钮/上轮叠加
  isRefreshing = true;
  try {
    for (const r of records) if (r.session) await doFetchOne(r);
  } finally {
    isRefreshing = false;
  }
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
    // spawn('node',...) 会在 PATH 中查找 node.exe（子进程 env 已传 PATH）
    const child = spawn('node', [FETCH_SCRIPT, authCookie, workspaceId || ''], {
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
    // 硬超时，防 child 不退出卡死；taskkill /T 权杀整棵进程树（含 Chrome 子进程）
    setTimeout(() => {
      try { execSync('taskkill /PID ' + child.pid + ' /T /F', { stdio: 'ignore', windowsHide: true }); } catch {}
      done({ ok: false, error: '抓数据超时(90s)' });
    }, 90000);
  });
}

async function ensureSession(record) {
  if (record.session && !isExpired(record.session)) return record.session;
  const { authCookie, expiresAt } = await loginAccount({
    onManualChallenge: (url) =>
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
    // 登错号保护：dashboard.email 与 record.email 不一致且 record 非占位 → 更新
    // 仅跳过瞬时占位 (添加中)（addAccount 会自行覆盖）；(未知) 不跳过 —— 之前首抓失败
    // 的账号在后续 refresh 时应被真实 email 自动纠正
    const realEmail = res.dashboard && res.dashboard.email;
    if (realEmail && record.email !== realEmail && !/^\(添加中/.test(record.email || '')) {
      record.email = realEmail;
    }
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

async function addAccount() {
  // 占位行立刻 push，避免用户以为没反应
  const placeholder = `(添加中) ${Date.now()}`;
  const rec = { email: placeholder, status: '登录中' };
  records.push(rec);
  push({ ...rec });
  try {
    const { authCookie, expiresAt } = await loginAccount({
      onManualChallenge: (url) =>
        push({ ...rec, status: '需手动验证', lastError: '请在弹出窗口完成 Google 验证' }),
    });
    rec.session = { authCookie, expiresAt };
    rec.status = '在线';
    push({ ...rec });
    // fetch 拿真实 email + dashboard
    // doFetchOne 内部吞错（设 在线(数据失败) 不 throw），故此处据 dashboard 有无判定
    await doFetchOne(rec);
    const realEmail = rec.dashboard && rec.dashboard.email;
    if (realEmail) {
      // doFetchOne 的登错号保护因占位 email 命中 ^\(添加中 跳过更新，此处手动覆盖
      rec.email = realEmail;
    } else {
      // fetch 失败无真实 email，占位改 (未知) 避免卡在 (添加中)
      rec.email = `(未知) ${Date.now()}`;
    }
    push({ ...rec });
    persist();
  } catch (e) {
    rec.email = `(未知) ${Date.now()}`;
    rec.status = '失败';
    rec.lastError = e.message;
    push({ ...rec });
    persist();
  }
}

ipcMain.handle('get-accounts', () =>
  records.map((r) => ({ ...r, password: undefined }))
);
ipcMain.handle('login-one', async (_e, email) => {
  const r = records.find((x) => x.email === email);
  if (r) await doLoginOne(r);
});
ipcMain.handle('refresh-all', async () => { await refreshAll(); });
ipcMain.handle('refresh-one', async (_e, email) => {
  const r = records.find((x) => x.email === email);
  if (r) await doFetchOne(r);
});
ipcMain.handle('add-account', async () => { await addAccount(); });
ipcMain.handle('delete-one', async (_e, email) => {
  records = records.filter((r) => r.email !== email);
  persist();
  return records.map((r) => ({ ...r, password: undefined }));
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
  // 每 5 分钟自动刷新所有在线账号额度
  setInterval(() => { refreshAll(); }, 5 * 60 * 1000);
});

app.on('window-all-closed', () => {
  app.quit();
});
