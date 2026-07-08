# 账号管理交互改造 实现计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 改造 OpenCode Go 管理器交互：取消文本读账号改 accounts.json 单一源、加添加账号按钮、手动登录（删自动填）、5 分钟自动刷新、删除按钮。

**Architecture:** 现有 Electron main+renderer 架构不变。main.js ipc 编排调整，puppeteerLogin.js 去自动填逻辑，renderer 改按钮。数据抓取层（fetch-one.mjs / opencodeClient.js）完全不动。

**Tech Stack:** Electron 30+ (ESM main, CommonJS preload), Puppeteer 23, 纯 HTML/CSS/JS renderer, node:test

**Spec:** `docs/superpowers/specs/2026-07-08-account-mgmt-redesign.md`

## Global Constraints

- Windows-only（taskkill /T /F 杀 chrome 树）
- ESM main (`"type":"module"`), CommonJS preload (`require`)
- puppeteer 在 Electron 主进程内 hang → 数据抓取走 spawn node 子进程（已实现，本计划不改）
- 登录用 headless:false puppeteer in-process（单次 launch + finally taskkill，已实现）
- 余额 = cents→dollars (/100)，限额显示 usedPercent%（已有，不改）
- accounts.json 明文存储（YAGNI，沿用现状）
- `测试账号.txt` 文件本身不删，只是程序不再读
- `accountParser.js` 文件 + 测试保留（不再被 main 引用）
- 现有纯函数测试（parseResources/mapDashboard/sessionStore）必须保持绿
- password 字段保留于 typedef 但登录不再使用，从 get-accounts 返回时仍 strip

---

## Task 1: puppeteerLogin 手动登录改造

**Files:**
- Modify: `src/puppeteerLogin.js`

**Interfaces:**
- Consumes: 无
- Produces: `loginAccount(opts = {}) → Promise<{authCookie, expiresAt}>`（去 account 参数）；`onManualChallenge` 签名改为 `(url) => void`

- [ ] **Step 1: 改 loginAccount 签名 + 删自动填逻辑**

把 `src/puppeteerLogin.js` 的 `loginAccount` 函数体替换。删除：`account` 参数、email input type、`#identifierNext` click、password input type、`#passwordNext` click。保留 launch/goto/googleLink点击/waitForAuthCookie/finally taskkill。

新 `loginAccount`（替换现有整个函数，从 `export async function loginAccount` 到对应 `}` 闭合，即原 35-99 行）：

```js
/**
 * 手动登录：开浏览器，由用户自己输入 Google 账号密码。
 * 程序只负责：打开 authorize URL → (若停选择页点 Continue with Google) →
 * 轮询 auth cookie + captcha 单次通知。
 *
 * @param {{onManualChallenge?: (url:string)=>void, timeoutMs?: number}} [opts]
 * @returns {Promise<{authCookie:string, expiresAt:number}>}
 */
export async function loginAccount(opts = {}) {
  const timeoutMs = opts.timeoutMs || DEFAULT_TIMEOUT_MS;
  const url = AUTHORIZE_BASE + newState();
  const browser = await puppeteer.launch({
    headless: false,
    defaultViewport: null,
    args: ['--disable-blink-features=AutomationControlled'],
  });
  const chromePid = browser.process()?.pid;
  const page = await browser.newPage();
  try {
    await page.goto(url, { waitUntil: 'networkidle2', timeout: 60000 });

    // 若停在 OpenAuth 选择页（未自动跳 Google），点 "Continue with Google"
    // 用户已登录 Google 时会自动跳过此页，保留自动点击避免卡在选择页
    const googleLink = await page
      .waitForSelector('a[href*="/google/authorize"]', { timeout: 5000 })
      .catch(() => null);
    if (googleLink) await googleLink.click().catch(() => {});

    // 用户在浏览器手动输入账号密码。等 opencode auth cookie 出现
    // （期间检测 captcha 页并通知一次）
    const result = await waitForAuthCookie(page, opts.onManualChallenge, timeoutMs);
    if (!result) {
      throw new LoginError(
        '登录超时：未在限定时间内拿到 opencode auth cookie（可能需人工验证未完成）'
      );
    }
    return result;
  } finally {
    await browser.close().catch(() => {});
    // Windows 下 puppeteer browser.close 常留 zombie chrome，强杀进程树避免锁下次 launch
    if (chromePid) {
      try { execSync(`taskkill /PID ${chromePid} /T /F`, { stdio: 'ignore' }); } catch {}
    }
  }
}
```

- [ ] **Step 2: 改 waitForAuthCookie 签名（去 account 参数）**

`waitForAuthCookie` 原签名 `(page, account, onManualChallenge, timeoutMs)` → `(page, onManualChallenge, timeoutMs)`。删函数体内对 `account` 的使用（`onManualChallenge(account, page.url())` 改 `onManualChallenge(page.url())`）。

替换原 106-144 行整个 `waitForAuthCookie` 函数：

```js
/**
 * 轮询 page.cookies() 直到出现 opencode.ai 域的 auth cookie。
 * 期间检测 captcha/挑战页（只回调一次 onManualChallenge）。
 * @returns {Promise<{authCookie:string, expiresAt:number}|null>}
 */
async function waitForAuthCookie(page, onManualChallenge, timeoutMs) {
  const start = Date.now();
  let manualNotified = false;
  while (Date.now() - start < timeoutMs) {
    const cookies = await page.cookies().catch(() => []);
    const auth = cookies.find(
      (c) => c.name === 'auth' && /opencode\.ai/i.test(c.domain) && c.value
    );
    if (auth) {
      return {
        authCookie: auth.value,
        expiresAt: Math.round((auth.expires || 0) * 1000),
      };
    }

    // 检测 captcha/人机验证页（只在首次出现时通知）
    if (!manualNotified) {
      const isChallenge = await page
        .evaluate(() => {
          const t = (document.body && document.body.innerText) || '';
          return /captcha|人机识别|verify it|verify your|验证您|challenge|输入您听到|输入您看到/i.test(
            t
          );
        })
        .catch(() => false);
      if (isChallenge && onManualChallenge) {
        manualNotified = true;
        try {
          onManualChallenge(page.url());
        } catch {
          /* 调用方回调出错不影响主流程 */
        }
      }
    }

    await new Promise((r) => setTimeout(r, 1500));
  }
  return null;
}
```

- [ ] **Step 3: 跑测试确认无回归**

Run: `npm test`
Expected: PASS（puppeteerLogin 无单测，但确认 parseResources/mapDashboard/sessionStore/accountParser 测试仍绿，无 import 破坏）

- [ ] **Step 4: Commit**

```bash
git add src/puppeteerLogin.js
git commit -m "refactor(login): 手动登录改造，删自动填邮箱密码，onManualChallenge 简化为 (url)"
```

---

## Task 2: main.js 账号源改造 + ipc 重构

**Files:**
- Modify: `src/main.js`

**Interfaces:**
- Consumes: Task 1 的 `loginAccount(opts)`
- Produces: ipc `add-account`/`delete-one` 新增、`login-all` 删除、`refreshAll()` 抽函数 + isRefreshing 守卫、5min 定时器、登错号保护

- [ ] **Step 1: 改 loadAll（删文本读账号）+ import 清理**

`src/main.js` 顶部 import 和 `loadAll`。删 `parseAccounts`/`readFileSync` import 和 `ACCOUNTS_FILE` 常量。

替换原 1-25 行（import 区到 loadAll 闭合）：

```js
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
```

- [ ] **Step 2: 抽 refreshAll 函数 + isRefreshing 守卫**

在 `persist()` 函数后（原 29 行后）加：

```js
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
```

- [ ] **Step 3: ensureSession 改调 loginAccount（去 account）+ onManualChallenge 简化**

替换原 `ensureSession` 函数（原 68-78 行）：

```js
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
```

- [ ] **Step 4: doFetchOne 加登错号保护**

替换原 `doFetchOne` 函数（原 80-96 行）：

```js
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
    // 登错号保护：dashboard.email 与 record.email 不一致且 record 非占位 email → 更新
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
```

- [ ] **Step 5: 加 addAccount 函数**

在 `doLoginOne` 函数后（原 111 行后）加：

```js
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
```

注：占位 email 命中 `^\(添加中` 正则，doFetchOne 的登错号保护会跳过更新 → addAccount 自己在 fetch 后用 dashboard.email 覆盖。

- [ ] **Step 6: 改 ipc handlers（删 login-all，加 add-account/delete-one，refresh-all 用 refreshAll 函数）**

替换原 ipc handlers 区（原 113-129 行）：

```js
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
```

- [ ] **Step 7: 改 app.whenReady（加 5min 定时器）**

替换原 `app.whenReady().then(...)` 块（原 131-147 行）：

```js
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
```

- [ ] **Step 8: 跑测试确认无回归**

Run: `npm test`
Expected: PASS（main.js 无单测，确认其他测试绿 + 无语法错）

- [ ] **Step 9: Commit**

```bash
git add src/main.js
git commit -m "feat(main): 账号源改accounts.json单一源 + add-account/delete-one ipc + 5min自动刷新 + 登错号保护"
```

---

## Task 3: preload + renderer UI 改造

**Files:**
- Modify: `src/preload.js`
- Modify: `renderer/index.html`
- Modify: `renderer/app.js`

**Interfaces:**
- Consumes: Task 2 的 ipc（add-account/delete-one，无 login-all）
- Produces: window.api.addAccount/deleteOne，顶部按钮「添加账号/全部刷新」，每行「重登/刷新/Keys/删除」

- [ ] **Step 1: 改 preload（删 loginAll，加 addAccount/deleteOne）**

替换 `src/preload.js` 整个 `contextBridge.exposeInMainWorld` 块：

```js
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  getAccounts: () => ipcRenderer.invoke('get-accounts'),
  loginOne: (email) => ipcRenderer.invoke('login-one', email),
  refreshAll: () => ipcRenderer.invoke('refresh-all'),
  refreshOne: (email) => ipcRenderer.invoke('refresh-one', email),
  addAccount: () => ipcRenderer.invoke('add-account'),
  deleteOne: (email) => ipcRenderer.invoke('delete-one', email),
  onUpdate: (cb) => {
    const handler = (_e, record) => cb(record);
    ipcRenderer.on('update', handler);
    return () => ipcRenderer.removeListener('update', handler);
  },
});
```

- [ ] **Step 2: 改 index.html 顶部按钮**

替换 `renderer/index.html` 的 `<div class="actions">` 块（原 11-15 行）：

```html
    <div class="actions">
      <button id="btn-add-account">添加账号</button>
      <button id="btn-refresh-all">全部刷新</button>
    </div>
```

- [ ] **Step 3: 改 renderer/app.js 按钮 binding + 行内删除按钮**

`renderer/app.js` 的行内按钮模板（原 69-72 行）加删除按钮：

```js
      <td class="ops">
        <button data-act="login" data-email="${esc(r.email)}">重登</button>
        <button data-act="refresh" data-email="${esc(r.email)}">刷新</button>
        <button data-act="keys" data-email="${esc(r.email)}">Keys</button>
        <button data-act="delete" data-email="${esc(r.email)}">删除</button>
      </td>`;
```

- [ ] **Step 4: 改 renderer/app.js 顶部按钮 + 删除处理**

替换 `renderer/app.js` 的顶部按钮 binding 区（原 85-90 行）：

```js
document.getElementById('btn-add-account').onclick = () => window.api.addAccount();
document.getElementById('btn-refresh-all').onclick = () => window.api.refreshAll();
```

在 tbody click handler（原 92-100 行）加 delete 分支：

```js
tbody.addEventListener('click', async (e) => {
  const b = e.target.closest('button[data-act]');
  if (!b) return;
  const email = b.dataset.email;
  const act = b.dataset.act;
  if (act === 'login') window.api.loginOne(email);
  else if (act === 'refresh') window.api.refreshOne(email);
  else if (act === 'keys') showKeys(email);
  else if (act === 'delete') {
    records = await window.api.deleteOne(email);
    render();
  }
});
```

- [ ] **Step 5: 跑测试确认无回归**

Run: `npm test`
Expected: PASS（renderer 无单测，确认纯函数测试绿）

- [ ] **Step 6: Commit**

```bash
git add src/preload.js renderer/index.html renderer/app.js
git commit -m "feat(ui): 添加账号/全部刷新顶部按钮 + 每行删除按钮 + preload增addAccount/deleteOne删loginAll"
```

---

## Task 4: 端到端验证

**Files:**
- 无新文件

**Interfaces:**
- 验证 Task 1-3 集成正确

- [ ] **Step 1: 启动应用确认无报错**

Run: `npm start`
Expected: Electron 窗口打开，无控制台报错，显示已有账号（accounts.json 里的）或空表

- [ ] **Step 2: 验证添加账号 + 手动登录**

点「添加账号」→ 浏览器弹出 → 手动输入 Google 账号密码 → 登录成功 → 表格出现新行 + 额度显示
Expected: 新行 email = dashboard 真实 email，余额/5h/周/月 显示正确

- [ ] **Step 3: 验证刷新（单行 + 全部）**

点某行「刷新」→ 额度更新；点「全部刷新」→ 所有行更新
Expected: lastFetchAt 更新，额度刷新

- [ ] **Step 4: 验证删除**

点某行「删除」→ 行消失，accounts.json 同步移除
Expected: records 移除该 email，文件更新

- [ ] **Step 5: 验证重登**

点某行「重登」→ 浏览器弹出 → 手动登 → session 更新 + 重新抓数据
Expected: 新 session 存入 accounts.json，额度刷新

- [ ] **Step 6: 验证 5 分钟自动刷新（可选，等 5 分钟或临时改 setInterval 间隔测）**

观察：5 分钟后所有在线账号额度自动刷新
Expected: 无需手动点，定时器触发 refreshAll

- [ ] **Step 7: Commit（验证记录，无代码改动则空 commit 或跳过）**

```bash
git commit --allow-empty -m "test(e2e): 验证添加账号/手动登录/刷新/删除/5min自动刷新全链路通"
```
