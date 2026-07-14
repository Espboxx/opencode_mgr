import { app, BrowserWindow, ipcMain } from 'electron';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { loadSessions, saveSessions, isExpired, toPublicRecord, newRecordId } from './sessionStore.js';
import { loginAccount } from './puppeteerLogin.js';
import { fetchDashboardHttp, getWorkspaceIdHttp } from './opencodeClient.js';
import { mapPool } from './processUtil.js';
import { parseAccounts } from './accountParser.js';
import { readFileSync, existsSync } from 'node:fs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const SESSIONS_FILE = join(__dirname, '..', 'accounts.json');
const ACCOUNTS_TXT = join(__dirname, '..', '测试账号.txt');
/** 全部刷新时的并发上限：纯 HTTP 约 400ms/账号，3 路兼顾速度与对端压力 */
const REFRESH_CONCURRENCY = 3;
/** 协议登录并发（headless chrome，不宜过高） */
const LOGIN_CONCURRENCY = 1;

let records = []; // AccountRecord[]
let isRefreshing = false;

function loadAll() {
  records = loadSessions(SESSIONS_FILE);
}

function persist() {
  saveSessions(SESSIONS_FILE, records);
}

function win() {
  return BrowserWindow.getAllWindows()[0];
}

function publicList() {
  return records.map(toPublicRecord);
}

function push(record) {
  win()?.webContents.send('update', toPublicRecord(record));
}

function pushAll() {
  win()?.webContents.send('update-all', publicList());
}

/**
 * 纯 HTTP 抓取单账号（主进程内，~400ms）。
 * 自动重试 1 次：瞬时失败重试；session 失效不重试。
 */
async function fetchOneHttp(authCookie, workspaceId) {
  const run = async () => {
    try {
      let wid = workspaceId || null;
      if (!wid) wid = await getWorkspaceIdHttp(authCookie);
      const dashboard = await fetchDashboardHttp(authCookie, wid);
      const authDead =
        wid == null ||
        (dashboard.email === null &&
          dashboard.limits.fiveHour === null &&
          dashboard.balance === null);
      if (authDead) return { ok: false, error: 'session expired or invalid' };
      return { ok: true, workspaceId: wid, dashboard };
    } catch (e) {
      return { ok: false, error: e.message || String(e) };
    }
  };

  let res = await run();
  if (!res.ok) {
    const sessionDead = /session expired|invalid/i.test(res.error || '');
    if (!sessionDead) {
      res = await run();
      if (!res.ok) res.error = (res.error || '') + '（重试后仍失败）';
    }
  }
  return res;
}

/**
 * 有 password → 协议自动登录；否则有头手动。
 */
async function ensureSession(record) {
  if (record.session && !isExpired(record.session)) return record.session;
  const challenge = () =>
    push({
      ...record,
      status: '需手动验证',
      lastError: '请在弹出窗口完成 Google 验证',
    });
  let result;
  if (record.email && record.password && !/^\(添加中|^\(未知/.test(record.email)) {
    result = await loginAccount(
      { email: record.email, password: record.password },
      { onManualChallenge: challenge }
    );
  } else {
    result = await loginAccount({ onManualChallenge: challenge });
  }
  const { authCookie, expiresAt } = result;
  record.session = { authCookie, expiresAt };
  persist();
  return record.session;
}

async function doFetchOne(record, { announce = true } = {}) {
  if (!record.session) return;
  if (announce) {
    record.status = '刷新中';
    record.lastError = undefined;
    push(record);
  }
  try {
    const res = await fetchOneHttp(record.session.authCookie, record.workspaceId);
    if (!res.ok) throw new Error(res.error || '未知错误');
    if (res.workspaceId) record.workspaceId = res.workspaceId;
    record.dashboard = res.dashboard;
    record.lastFetchAt = Date.now();
    record.status = '在线';
    record.lastError = undefined;
    // 登错号保护：dashboard.email 与 record.email 不一致且 record 非占位 → 更新
    const realEmail = res.dashboard && res.dashboard.email;
    if (realEmail && record.email !== realEmail && !/^\(添加中/.test(record.email || '')) {
      record.email = realEmail;
    }
    persist();
  } catch (e) {
    record.status = '在线(数据失败)';
    record.lastError = e.message;
  }
  push(record);
}

async function doLoginOne(record) {
  record.status = '登录中';
  push(record);
  try {
    await ensureSession(record);
    record.status = '在线';
    push(record);
    await doFetchOne(record);
  } catch (e) {
    record.status = '失败';
    record.lastError = e.message;
    push(record);
  }
}

async function refreshAll() {
  if (isRefreshing) return;
  isRefreshing = true;
  try {
    const targets = records.filter((r) => r.session);
    await mapPool(targets, REFRESH_CONCURRENCY, (r) => doFetchOne(r));
  } finally {
    isRefreshing = false;
  }
}

function findRecord(idOrEmail) {
  if (!idOrEmail) return undefined;
  return records.find((x) => x.id === idOrEmail || x.email === idOrEmail);
}

/**
 * 添加账号：
 * - ipc `add-account` 无参 → 有头手动登录（兼容旧 UI）
 * - ipc `add-account` 传 {email,password} → 协议自动登录
 * - ipc `import-accounts-txt` → 从 测试账号.txt 批量协议登录
 */
async function addAccount(account) {
  const hasCreds = account?.email && account?.password;
  const placeholder = hasCreds ? account.email : `(添加中) ${Date.now()}`;
  const rec = {
    id: newRecordId(),
    email: placeholder,
    password: hasCreds ? account.password : undefined,
    status: '登录中',
  };
  // 同 email 已存在则复用行
  const existing = hasCreds ? records.find((r) => r.email === account.email) : null;
  const target = existing || rec;
  if (!existing) {
    records.push(rec);
    push(rec);
  } else {
    target.password = account.password;
    target.status = '登录中';
    target.lastError = undefined;
    push(target);
  }
  try {
    const challenge = () =>
      push({
        ...target,
        status: '需手动验证',
        lastError: '请在弹出窗口完成 Google 验证',
      });
    let result;
    if (hasCreds) {
      result = await loginAccount(
        { email: account.email, password: account.password },
        { onManualChallenge: challenge }
      );
    } else {
      result = await loginAccount({ onManualChallenge: challenge });
    }
    target.session = { authCookie: result.authCookie, expiresAt: result.expiresAt };
    target.status = '在线';
    push(target);
    await doFetchOne(target);
    const realEmail = target.dashboard && target.dashboard.email;
    if (realEmail) target.email = realEmail;
    else if (!hasCreds) target.email = `(未知) ${Date.now()}`;
    push(target);
    persist();
  } catch (e) {
    if (!existing) {
      records = records.filter((r) => r !== target);
      persist();
      pushAll();
    } else {
      target.status = '失败';
      target.lastError = e.message;
      push(target);
      persist();
    }
    if (
      !/取消|cancel|target closed|session closed|browser.*closed|browser has been closed/i.test(
        e.message || ''
      )
    ) {
      console.error('addAccount 失败:', e.message);
    }
    throw e;
  }
}

async function importFromTxt() {
  if (!existsSync(ACCOUNTS_TXT)) {
    throw new Error('未找到 测试账号.txt');
  }
  const list = parseAccounts(readFileSync(ACCOUNTS_TXT, 'utf8'));
  if (!list.length) throw new Error('测试账号.txt 无有效账号');
  await mapPool(list, LOGIN_CONCURRENCY, async (acc) => {
    try {
      await addAccount(acc);
    } catch (e) {
      console.error('import', acc.email, e.message);
    }
  });
  return publicList();
}

ipcMain.handle('get-accounts', () => publicList());
ipcMain.handle('login-one', async (_e, idOrEmail) => {
  const r = findRecord(idOrEmail);
  if (r) await doLoginOne(r);
});
ipcMain.handle('refresh-all', async () => {
  await refreshAll();
});
ipcMain.handle('refresh-one', async (_e, idOrEmail) => {
  const r = findRecord(idOrEmail);
  if (r) await doFetchOne(r);
});
ipcMain.handle('add-account', async (_e, account) => {
  try {
    await addAccount(account || undefined);
  } catch {
    /* 已在 addAccount 内处理 UI/日志 */
  }
  return publicList();
});
ipcMain.handle('import-accounts-txt', async () => {
  return importFromTxt();
});
ipcMain.handle('login-protocol', async (_e, idOrEmail) => {
  const r = findRecord(idOrEmail);
  if (!r) return publicList();
  if (!r.password) {
    r.status = '失败';
    r.lastError = '无保存密码，无法协议登录（请 import 或带 password 添加）';
    push(r);
    return publicList();
  }
  r.session = undefined;
  await doLoginOne(r);
  return publicList();
});
ipcMain.handle('delete-one', async (_e, idOrEmail) => {
  const r = findRecord(idOrEmail);
  if (r) records = records.filter((x) => x !== r);
  else records = records.filter((x) => x.email !== idOrEmail);
  persist();
  return publicList();
});
ipcMain.handle('set-note', (_e, idOrEmail, note) => {
  const r = findRecord(idOrEmail);
  if (r) {
    r.note = note || undefined;
    persist();
    push(r);
  }
});

app.whenReady().then(() => {
  loadAll();
  const bw = new BrowserWindow({
    width: 1180,
    height: 720,
    webPreferences: {
      preload: join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  bw.loadFile(join(__dirname, '..', 'renderer', 'index.html'));
  // 启动即用已有 session 有限并发抓数据
  (async () => {
    const targets = records.filter((r) => r.session && !isExpired(r.session));
    await mapPool(targets, REFRESH_CONCURRENCY, (r) => doFetchOne(r, { announce: false }));
  })();
  // 每 5 分钟自动刷新所有在线账号额度
  setInterval(() => {
    refreshAll();
  }, 5 * 60 * 1000);
});

app.on('window-all-closed', () => {
  app.quit();
});
