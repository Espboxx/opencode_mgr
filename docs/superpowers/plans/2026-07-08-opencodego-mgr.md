# OpenCode Go 批量账号管理器 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Electron 桌面应用，批量读取 `测试账号.txt`，用 Puppeteer 自动 Google 登录 OpenCode Go 账号，抓取并显示每个账号的剩余额度、5h/周/月限额及 key 列表。

**Architecture:** Electron main 进程跑 Puppeteer（带 GUI Chromium，非 headless 过 Google 风控）做登录与数据抓取，session 存 `accounts.json` 本地免登，renderer 纯 HTML/JS 表格通过 ipc 调用 main。串行登录避免风控，验证码降级人工弹窗。

**Tech Stack:** Electron 30+, Puppeteer 23+（bundled Chromium）, Node 22, 纯 HTML/CSS/JS（无前端框架）。

## Global Constraints

- 平台 Windows 11，主 shell PowerShell；但项目内脚本走 npm scripts / Node
- 账号文件 `测试账号.txt` 路径：`D:/code/opencodego_mgr/测试账号.txt`，块格式 `ID: email` / `Pass: password`，空行分隔块，密码可含 `@` 等特殊字符，按整行取值
- OAuth authorize URL：`https://auth.opencode.ai/authorize?client_id=app&redirect_uri=https%3A%2F%2Fopencode.ai%2Fauth%2Fcallback&response_type=code&state=<state>`
- callback 地址：`https://opencode.ai/auth/callback?code=<code>&state=<state>`
- 串行登录，不并发（避免风控）
- session 明文存 `accounts.json`，本机自担风险，不加密（YAGNI）
- 不做：账号增删改（只读文件）、自动过验证码、key 增删（只显示）
- 项目目录 `D:/code/opencodego_mgr`，非 git 仓库——本计划末尾才 `git init`，每个 Task 用"提交点"标记何时提交

## File Structure

```
opencodego_mgr/
├─ 测试账号.txt                    # 输入（已存在）
├─ accounts.json                   # 运行时生成，存 session
├─ package.json
├─ src/
│  ├─ main.js                      # Electron main：窗口、ipc handlers、编排
│  ├─ accountParser.js             # 解析 测试账号.txt → Account[]
│  ├─ sessionStore.js              # load/save accounts.json，token 续期判断
│  ├─ puppeteerLogin.js            # Puppeteer Google 登录 → 抓 callback code → 换 session
│  ├─ opencodeClient.js            # 用 session 调 dashboard API 取额度/限额/key
│  └─ preload.js                   # contextBridge 暴露 ipc 给 renderer
├─ renderer/
│  ├─ index.html                   # 表格 UI
│  ├─ app.js                       # ipc 调用 + 渲染逻辑
│  └─ style.css
└─ test/
   ├─ accountParser.test.js
   └─ fixtures/
      └─ accounts-sample.txt       # 测试用账号样本
```

各文件职责单一：parser 只解析、sessionStore 只管存取+过期判断、puppeteerLogin 只登录拿 session、opencodeClient 只调 API、main 只编排+ipc。

---

## Task 1: 项目脚手架 + 账号解析器（TDD）

**Files:**
- Create: `package.json`
- Create: `src/accountParser.js`
- Create: `test/accountParser.test.js`
- Create: `test/fixtures/accounts-sample.txt`

**Interfaces:**
- Produces: `parseAccounts(text: string): Account[]`，`Account = { email: string, password: string }`。email 去前后空白，password 取 `Pass: ` 后整行（trim 尾部换行，保留内部特殊字符如 `@`）。空块/缺字段跳过。

- [ ] **Step 1: 初始化 npm 项目**

Run（PowerShell 工具）:
```
cd D:\code\opencodego_mgr; npm init -y
```
然后编辑 `package.json` 设 `"type": "module"`，加 scripts 与 devDependencies。最终 `package.json`：

```json
{
  "name": "opencodego-mgr",
  "version": "0.1.0",
  "type": "module",
  "scripts": {
    "test": "node --test",
    "start": "electron ."
  },
  "devDependencies": {
    "electron": "^30.0.0",
    "puppeteer": "^23.0.0"
  }
}
```

- [ ] **Step 2: 写测试 fixture**

`test/fixtures/accounts-sample.txt`:
```
ID: alice@example.com
Pass: p@ss:w0rd

ID: bob@example.com
Pass: mail4mmo@
```

- [ ] **Step 3: 写失败测试**

`test/accountParser.test.js`:
```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { parseAccounts } from '../src/accountParser.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

test('parseAccounts 解析块格式账号', () => {
  const text = readFileSync(join(__dirname, 'fixtures/accounts-sample.txt'), 'utf8');
  const accounts = parseAccounts(text);
  assert.equal(accounts.length, 2);
  assert.equal(accounts[0].email, 'alice@example.com');
  assert.equal(accounts[0].password, 'p@ss:w0rd');
  assert.equal(accounts[1].email, 'bob@example.com');
  assert.equal(accounts[1].password, 'mail4mmo@');
});

test('parseAccounts 跳过缺字段块', () => {
  const text = 'ID: only@example.com\n\nPass: orphan@';
  const accounts = parseAccounts(text);
  assert.equal(accounts.length, 0);
});

test('parseAccounts 空文本返回空数组', () => {
  assert.deepEqual(parseAccounts(''), []);
});
```

- [ ] **Step 4: 运行测试确认失败**

Run: `npm test`
Expected: FAIL — `Cannot find module .../accountParser.js`

- [ ] **Step 5: 写最小实现**

`src/accountParser.js`:
```js
/**
 * 解析 测试账号.txt 块格式文本为账号数组。
 * 块格式：每块含一行 ID: <email> 和一行 Pass: <password>，空行分隔。
 * @param {string} text
 * @returns {Array<{email: string, password: string}>}
 */
export function parseAccounts(text) {
  if (!text) return [];
  const blocks = text.split(/\n\s*\n/);
  const accounts = [];
  for (const block of blocks) {
    const email = extractField(block, 'ID');
    const password = extractField(block, 'Pass');
    if (email && password) {
      accounts.push({ email: email.trim(), password });
    }
  }
  return accounts;
}

function extractField(block, fieldName) {
  const re = new RegExp(`^${fieldName}:\\s?(.*)$`, 'm');
  const m = block.match(re);
  return m ? m[1].trim() : null;
}
```

- [ ] **Step 6: 运行测试确认通过**

Run: `npm test`
Expected: PASS（3 个测试全过）

- [ ] **Step 7: 提交**

```
git init
git add package.json src/accountParser.js test/accountParser.test.js test/fixtures/accounts-sample.txt
git commit -m "feat: 账号文件解析器 + 测试"
```
（先 `git init` 因为项目非仓库）

---

## Task 2: session 存储（TDD）

**Files:**
- Create: `src/sessionStore.js`
- Create: `test/sessionStore.test.js`

**Interfaces:**
- Consumes: 无（独立模块，文件 IO 走参数注入便于测试）
- Produces:
  - `loadSessions(filePath: string): AccountRecord[]` — 文件不存在返回 `[]`
  - `saveSessions(filePath: string, records: AccountRecord[]): void`
  - `isExpired(session: { expiresAt?: number }): boolean` — 无 expiresAt 视为过期；expiresAt <= Date.now() 视为过期
  - `AccountRecord = { email, password, session?: { accessToken, refreshToken?, expiresAt? }, status?, lastError?, lastFetchAt? }`

- [ ] **Step 1: 写失败测试**

`test/sessionStore.test.js`:
```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadSessions, saveSessions, isExpired } from '../src/sessionStore.js';

function tmpFile() {
  const dir = mkdtempSync(join(tmpdir(), 'sess-'));
  return { dir, path: join(dir, 'accounts.json') };
}

test('loadSessions 文件不存在返回空数组', () => {
  const { path } = tmpFile();
  assert.deepEqual(loadSessions(path + '-nope'), []);
});

test('saveSessions 后 loadSessions 读回一致', () => {
  const { path, dir } = tmpFile();
  const records = [{ email: 'a@b.c', password: 'p@', session: { accessToken: 'tk', expiresAt: 9999 } }];
  saveSessions(path, records);
  const back = loadSessions(path);
  assert.deepEqual(back, records);
  rmSync(dir, { recursive: true, force: true });
});

test('isExpired 无 expiresAt 视为过期', () => {
  assert.equal(isExpired({ accessToken: 'x' }), true);
});

test('isExpired 未来时间未过期', () => {
  assert.equal(isExpired({ accessToken: 'x', expiresAt: Date.now() + 10000 }), false);
});

test('isExpired 过去时间过期', () => {
  assert.equal(isExpired({ accessToken: 'x', expiresAt: Date.now() - 1 }), true);
});
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npm test`
Expected: FAIL — `Cannot find module .../sessionStore.js`

- [ ] **Step 3: 写最小实现**

`src/sessionStore.js`:
```js
import { readFileSync, writeFileSync, existsSync, mkdirSync, dirname } from 'node:fs';

/**
 * @typedef {Object} Session
 * @property {string} accessToken
 * @property {string} [refreshToken]
 * @property {number} [expiresAt]  epoch ms
 *
 * @typedef {Object} AccountRecord
 * @property {string} email
 * @property {string} password
 * @property {Session} [session]
 * @property {string} [status]
 * @property {string} [lastError]
 * @property {number} [lastFetchAt]
 */

export function loadSessions(filePath) {
  if (!existsSync(filePath)) return [];
  try {
    return JSON.parse(readFileSync(filePath, 'utf8'));
  } catch {
    return [];
  }
}

export function saveSessions(filePath, records) {
  mkdirSync(dirname(filePath), { recursive: true });
  writeFileSync(filePath, JSON.stringify(records, null, 2), 'utf8');
}

export function isExpired(session) {
  if (!session || !session.expiresAt) return true;
  return session.expiresAt <= Date.now();
}
```

- [ ] **Step 4: 运行测试确认通过**

Run: `npm test`
Expected: PASS（5 个测试）

- [ ] **Step 5: 提交**

```
git add src/sessionStore.js test/sessionStore.test.js
git commit -m "feat: session 存取 + 过期判断"
```

---

## Task 3: 登录抓接口探测（实证，非 TDD — 网络行为）

**目的**：跑通一个真实账号 Google 登录，监听 dashboard 网络请求，记录额度/限额/key 接口的真实 URL 与响应结构，供 Task 4/5 实现。此 Task 产出一份探测脚本与一份接口记录文档。

**Files:**
- Create: `scripts/probe-login.mjs` — 一次性探测脚本，登录第一个账号并 dump 所有 XHR/fetch 响应
- Create: `docs/api-discovery.md` — 记录实测接口路径与响应字段映射

**Interfaces:**
- Produces: `docs/api-discovery.md` 内容（URL、方法、所需 header、响应 JSON 结构），供 Task 4 `opencodeClient.js` 实现

- [ ] **Step 1: 装依赖**

Run: `npm install`
Expected: electron + puppeteer 下载完成（puppeteer 首次下载 Chromium，可能数分钟）

- [ ] **Step 2: 写探测脚本**

`scripts/probe-login.mjs`:
```js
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
  // 只记 XHR/fetch 类（排除 css/图片/字体）
  if (/\.(css|png|jpg|svg|woff2?|ico|js)(\?|$)/i.test(url)) return;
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
```

- [ ] **Step 3: 运行探测脚本**

Run: `node scripts/probe-login.mjs`
操作：Puppeteer 开浏览器自动填账密；若出现验证码，手动在窗口完成。脚本捕获 callback 后再等 20s 抓 dashboard 请求，打印所有 JSON 响应与 cookies。

- [ ] **Step 4: 记录接口到 `docs/api-discovery.md`**

根据脚本输出，填写（用真实值替换 `<...>`）：
```markdown
# OpenCode API 探测结果（实测）

## token 交换
- URL: <探测到的 token 交换端点>
- Method: POST
- Body: <code/grant_type 等>
- 响应: { access_token, refresh_token?, expires_in? }

## 额度/限额
- URL: <探测到的端点，如 https://opencode.ai/api/...>
- Method: GET
- Header: Authorization: Bearer <access_token> 或 cookie
- 响应结构（贴实测 JSON，标出 quota / limits.fiveHour / limits.week / limits.month 字段）

## key 列表
- URL: <端点>
- Method: GET
- 响应结构（标出 key 数组字段：id/name/createdAt/lastUsed）

## session 载体
- 用 Bearer token 还是 cookie？access_token 来源、过期字段。
```
若某字段实测缺失，在文档注明"该端点未返回此字段，UI 显示 —"。

- [ ] **Step 5: 提交**

```
git add scripts/probe-login.mjs docs/api-discovery.md
git commit -m "chore: 登录+接口探测脚本与实测记录"
```

---

## Task 4: opencode API client（依赖 Task 3 探测结果）

**Files:**
- Create: `src/opencodeClient.js`
- Create: `test/opencodeClient.test.js`

**Interfaces:**
- Consumes: `docs/api-discovery.md`（实测 URL/字段）+ `Session`（来自 sessionStore）
- Produces:
  - `exchangeCodeForSession(code: string): Promise<Session>` — 用 callback code 换 session
  - `refreshSession(refreshToken: string): Promise<Session>` — refresh token 续期
  - `fetchDashboard(session: Session): Promise<DashboardData>`
  - `DashboardData = { quota: number|null, limits: { fiveHour: {used,total,resetsAt}|null, week: ..., month: ... }, keys: Array<{id,name,createdAt,lastUsed}> }`

**注意**：真实 URL/字段来自 Task 3 的 `docs/api-discovery.md`。下方代码用占位常量 `API_BASE` 与字段映射函数，**实现时按探测文档填实**。测试用 mock fetch 注入。

- [ ] **Step 1: 写失败测试（注入 fetch mock）**

`test/opencodeClient.test.js`:
```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fetchDashboard, exchangeCodeForSession } from '../src/opencodeClient.js';

function makeFetch(map) {
  return async (url, opts = {}) => {
    const key = `${opts.method || 'GET'} ${url}`;
    const entry = map[key];
    if (!entry) throw new Error(`unexpected fetch ${key}`);
    return {
      ok: entry.ok ?? true,
      status: entry.status || 200,
      json: async () => entry.body,
      text: async () => JSON.stringify(entry.body),
    };
  };
}

test('fetchDashboard 映射实测响应到统一结构', () => {
  // 这里 mock 体须按 docs/api-discovery.md 实测结构填
  const fake = makeFetch({
    'GET https://opencode.ai/api/usage': { body: { remaining_credits: 1234, windows: {
      five_hour: { used: 50, limit: 100, resets_at: 1700000000 },
      week: { used: 200, limit: 500, resets_at: 1700100000 },
      month: { used: 800, limit: 2000, resets_at: 1700200000 },
    } } },
    'GET https://opencode.ai/api/keys': { body: { keys: [{ id: 'k1', name: 'n', created_at: 1, last_used: 2 }] } },
  });
  return fetchDashboard({ accessToken: 'tk' }, { fetch: fake }).then(d => {
    assert.equal(d.quota, 1234);
    assert.deepEqual(d.limits.fiveHour, { used: 50, total: 100, resetsAt: 1700000000 });
    assert.deepEqual(d.limits.week, { used: 200, total: 500, resetsAt: 1700100000 });
    assert.deepEqual(d.limits.month, { used: 800, total: 2000, resetsAt: 1700200000 });
    assert.deepEqual(d.keys, [{ id: 'k1', name: 'n', createdAt: 1, lastUsed: 2 }]);
  });
});

test('fetchDashboard 缺字段时返回 null / 空数组', () => {
  const fake = makeFetch({
    'GET https://opencode.ai/api/usage': { body: {} },
    'GET https://opencode.ai/api/keys': { body: {} },
  });
  return fetchDashboard({ accessToken: 'tk' }, { fetch: fake }).then(d => {
    assert.equal(d.quota, null);
    assert.equal(d.limits.fiveHour, null);
    assert.deepEqual(d.keys, []);
  });
});

test('exchangeCodeForSession 返回 Session', () => {
  const fake = makeFetch({
    'POST https://opencode.ai/api/auth/token': { body: { access_token: 'at', refresh_token: 'rt', expires_in: 3600 } },
  });
  return exchangeCodeForSession('CODE', { fetch: fake }).then(s => {
    assert.equal(s.accessToken, 'at');
    assert.equal(s.refreshToken, 'rt');
    assert.equal(typeof s.expiresAt, 'number');
  });
});
```

**实现者注意**：上方 mock 的 URL/字段名（`remaining_credits`/`windows`/`five_hour` 等）是**示例**。Task 3 探测后按 `docs/api-discovery.md` 真实值同步修改本测试与实现里的常量/映射。两者须一致。

- [ ] **Step 2: 运行测试确认失败**

Run: `npm test`
Expected: FAIL — 模块不存在

- [ ] **Step 3: 写最小实现**

`src/opencodeClient.js`（常量与 mapResponse 须按 `docs/api-discovery.md` 填实）:
```js
// 真实端点与字段映射见 docs/api-discovery.md。以下为结构骨架，
// 实现时把 API_BASE / USAGE_PATH / KEYS_PATH / TOKEN_PATH 与 mapUsage/mapKeys 内字段名替换为实测值。

const API_BASE = 'https://opencode.ai/api';
const USAGE_PATH = '/usage';
const KEYS_PATH = '/keys';
const TOKEN_PATH = '/auth/token';

const globalFetch = globalThis.fetch;

function authHeaders(session) {
  // 按 docs/api-discovery.md：Bearer token 还是 cookie？默认 Bearer。
  return { Authorization: `Bearer ${session.accessToken}`, 'Content-Type': 'application/json' };
}

function mapUsage(body) {
  // 字段名按实测替换
  const w = body.windows || {};
  const lim = (x) => x ? { used: x.used ?? null, total: x.limit ?? x.total ?? null, resetsAt: x.resets_at ?? x.resetsAt ?? null } : null;
  return {
    quota: body.remaining_credits ?? body.quota ?? null,
    limits: {
      fiveHour: lim(w.five_hour ?? w.fiveHour),
      week: lim(w.week),
      month: lim(w.month),
    },
  };
}

function mapKeys(body) {
  const arr = body.keys ?? body.data ?? [];
  return arr.map(k => ({
    id: k.id ?? k.key_id ?? null,
    name: k.name ?? null,
    createdAt: k.created_at ?? k.createdAt ?? null,
    lastUsed: k.last_used ?? k.lastUsed ?? null,
  }));
}

export async function fetchDashboard(session, { fetch } = {}) {
  const f = fetch || globalFetch;
  const usageRes = await f(`${API_BASE}${USAGE_PATH}`, { method: 'GET', headers: authHeaders(session) });
  const keysRes = await f(`${API_BASE}${KEYS_PATH}`, { method: 'GET', headers: authHeaders(session) });
  const usage = usageRes.ok ? await usageRes.json() : {};
  const keysBody = keysRes.ok ? await keysRes.json() : {};
  return { ...mapUsage(usage), keys: mapKeys(keysBody) };
}

export async function exchangeCodeForSession(code, { fetch } = {}) {
  const f = fetch || globalFetch;
  const res = await f(`${API_BASE}${TOKEN_PATH}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code, grant_type: 'authorization_code' }),
  });
  if (!res.ok) throw new Error(`token exchange failed: ${res.status}`);
  const b = await res.json();
  const expiresAt = b.expires_in ? Date.now() + b.expires_in * 1000 : undefined;
  return { accessToken: b.access_token, refreshToken: b.refresh_token, expiresAt };
}

export async function refreshSession(refreshToken, { fetch } = {}) {
  const f = fetch || globalFetch;
  const res = await f(`${API_BASE}${TOKEN_PATH}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refresh_token: refreshToken, grant_type: 'refresh_token' }),
  });
  if (!res.ok) throw new Error(`refresh failed: ${res.status}`);
  const b = await res.json();
  const expiresAt = b.expires_in ? Date.now() + b.expires_in * 1000 : undefined;
  return { accessToken: b.access_token, refreshToken: b.refresh_token ?? refreshToken, expiresAt };
}
```

- [ ] **Step 4: 运行测试确认通过**

Run: `npm test`
Expected: PASS（3 个测试）。若 Task 3 探测改了字段名，同步改测试与实现常量后重跑。

- [ ] **Step 5: 提交**

```
git add src/opencodeClient.js test/opencodeClient.test.js
git commit -m "feat: opencode API client (额度/限额/key)"
```

---

## Task 5: Puppeteer Google 登录模块

**Files:**
- Create: `src/puppeteerLogin.js`

**Interfaces:**
- Consumes: `Account = { email, password }`，authorize URL 常量
- Produces:
  - `loginAccount(account, { onManualChallenge }) => Promise<{ code, session }>` — 返回 callback code（session 由 caller 用 `exchangeCodeForSession` 换，或本函数已换，二选一；本计划选**返回 code**，caller 换 session，职责清晰）
  - `onManualChallenge(account, pageUrl)` callback：renderer 收到后弹窗提示用户手动过验证码，函数内 `page.waitForFunction(callback 命中)` 最多等 5 分钟
  - 失败抛 `LoginError`，caller 记 lastError

**注意**：本模块不可单测（依赖真实浏览器+网络），靠 Task 8 端到端验证。

- [ ] **Step 1: 写实现**

`src/puppeteerLogin.js`:
```js
import puppeteer from 'puppeteer';

const AUTHORIZE_URL = 'https://auth.opencode.ai/authorize?client_id=app&redirect_uri=https%3A%2F%2Fopencode.ai%2Fauth%2Fcallback&response_type=code&state=';
const MANUAL_TIMEOUT_MS = 5 * 60 * 1000;

export class LoginError extends Error {}

function newState() {
  // 简单随机 state（不用 crypto 避免依赖问题；OAuth state 防护非本工具重点）
  return 'mgr-' + Math.random().toString(36).slice(2);
}

/**
 * 登录单账号，返回 callback 的 code。
 * @param {{email:string,password:string}} account
 * @param {{onManualChallenge?: (a, url) => void}} [opts]
 * @returns {Promise<string>} code
 */
export async function loginAccount(account, opts = {}) {
  const state = newState();
  const url = AUTHORIZE_URL + state;
  const browser = await puppeteer.launch({ headless: false, defaultViewport: null });
  const page = await browser.newPage();
  try {
    await page.goto(url, { waitUntil: 'networkidle2' });

    // email
    if (await page.waitForSelector('input[type="email"]', { timeout: 15000 }).catch(() => null)) {
      await page.type('input[type="email"]', account.email, { delay: 60 });
      await page.click('#identifierNext, [role=button], button[type=submit]').catch(() => {});
    }

    // password
    const pw = await page.waitForSelector('input[type="password"]', { visible: true, timeout: 20000 }).catch(() => null);
    if (pw) {
      await page.type('input[type="password"]', account.password, { delay: 60 });
      await page.click('#passwordNext, [role=button], button[type=submit]').catch(() => {});
    }

    // 等 callback。期间若遇验证码页，调 onManualChallenge 让用户手动。
    const got = await waitForCallback(page, account, opts.onManualChallenge, MANUAL_TIMEOUT_MS);
    if (!got) throw new LoginError('未在超时内完成登录（可能需人工验证未完成）');
    return got.code;
  } finally {
    await browser.close().catch(() => {});
  }
}

async function waitForCallback(page, account, onManualChallenge, timeoutMs) {
  const start = Date.now();
  let manualNotified = false;
  while (Date.now() - start < timeoutMs) {
    const href = page.url();
    if (href.includes('opencode.ai/auth/callback')) {
      const code = new URL(href).searchParams.get('code');
      if (code) return { code };
    }
    // 检测验证码/挑战页特征
    const isChallenge = await page.evaluate(() => {
      const t = document.body && document.body.innerText || '';
      return /challenge|verify|verification|确认|验证|identity|challengepicker/i.test(t);
    }).catch(() => false);
    if (isChallenge && !manualNotified && onManualChallenge) {
      manualNotified = true;
      try { onManualChallenge(account, page.url()); } catch {}
    }
    await new Promise(r => setTimeout(r, 1000));
  }
  return null;
}
```

- [ ] **Step 2: 手动冒烟（可选，端到端在 Task 8 覆盖）**

本步不单测。继续下一任务。

- [ ] **Step 3: 提交**

```
git add src/puppeteerLogin.js
git commit -m "feat: Puppeteer Google 登录 + 验证码降级"
```

---

## Task 6: Electron main + preload + ipc 编排

**Files:**
- Create: `src/main.js`
- Create: `src/preload.js`
- Create: `accounts.json`（运行时生成，加 .gitignore）

**Interfaces:**
- Consumes: accountParser, sessionStore, puppeteerLogin, opencodeClient
- Produces（preload 暴露给 renderer 的 `window.api`）:
  - `getAccounts()` → `AccountRecord[]`（合并文件 session + 文件账号，附初始 status）
  - `loginAll()` → 串行登录所有未在线账号，过程中 `onProgress(record)` 回调推送
  - `loginOne(email)` → 单账号登录
  - `refreshAll()` / `refreshOne(email)` → 重新抓 dashboard
  - `onUpdate(callback)` — main 通过 `webContents.send('update', record)` 推送状态变更

- [ ] **Step 1: 写 main.js**

`src/main.js`:
```js
import { app, BrowserWindow, ipcMain, session as electronSession } from 'electron';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { readFileSync, writeFileSync } from 'node:fs';
import { parseAccounts } from './accountParser.js';
import { loadSessions, saveSessions, isExpired } from './sessionStore.js';
import { loginAccount, LoginError } from './puppeteerLogin.js';
import { exchangeCodeForSession, refreshSession, fetchDashboard } from './opencodeClient.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ACCOUNTS_FILE = join(__dirname, '..', '测试账号.txt');
const SESSIONS_FILE = join(__dirname, '..', 'accounts.json');

let records = []; // AccountRecord[]

function loadAll() {
  const fileAccounts = parseAccounts(readFileSync(ACCOUNTS_FILE, 'utf8'));
  const saved = loadSessions(SESSIONS_FILE);
  const byEmail = new Map(saved.map(r => [r.email, r]));
  records = fileAccounts.map(a => {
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

async function ensureSession(record) {
  if (record.session && !isExpired(record.session)) return record.session;
  if (record.session?.refreshToken) {
    const s = await refreshSession(record.session.refreshToken);
    record.session = s; persist(); return s;
  }
  // 需重新 Google 登录
  const code = await loginAccount(record, {
    onManualChallenge: (a, url) => push({ ...a, status: '需手动验证', lastError: '请在弹出窗口完成验证' }),
  });
  const s = await exchangeCodeForSession(code);
  record.session = s; persist();
  return s;
}

async function doLoginOne(record) {
  record.status = '登录中'; push({ ...record });
  try {
    await ensureSession(record);
    record.status = '在线'; record.lastError = undefined; record.lastFetchAt = Date.now();
    push({ ...record });
    await doFetchOne(record);
  } catch (e) {
    record.status = '失败'; record.lastError = e.message; push({ ...record });
  }
}

async function doFetchOne(record) {
  if (!record.session) return;
  try {
    const d = await fetchDashboard(record.session);
    record.dashboard = d; record.lastFetchAt = Date.now(); record.status = '在线';
  } catch (e) {
    record.status = '在线(数据失败)'; record.lastError = e.message;
  }
  push({ ...record });
}

ipcMain.handle('get-accounts', () => records.map(r => ({ ...r, password: undefined })));
ipcMain.handle('login-all', async () => {
  for (const r of records) if (r.status !== '在线') await doLoginOne(r);
});
ipcMain.handle('login-one', async (_e, email) => {
  const r = records.find(x => x.email === email); if (r) await doLoginOne(r);
});
ipcMain.handle('refresh-all', async () => {
  for (const r of records) if (r.session) await doFetchOne(r);
});
ipcMain.handle('refresh-one', async (_e, email) => {
  const r = records.find(x => x.email === email); if (r) await doFetchOne(r);
});

app.whenReady().then(() => {
  loadAll();
  const bw = new BrowserWindow({
    width: 1100, height: 700,
    webPreferences: { preload: join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false },
  });
  bw.loadFile(join(__dirname, '..', 'renderer', 'index.html'));
  // 启动即用已有 session 抓一次数据
  for (const r of records) if (r.session && !isExpired(r.session)) doFetchOne(r);
});

app.on('window-all-closed', () => app.quit());
```

- [ ] **Step 2: 写 preload.js**

`src/preload.js`:
```js
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  getAccounts: () => ipcRenderer.invoke('get-accounts'),
  loginAll: () => ipcRenderer.invoke('login-all'),
  loginOne: (email) => ipcRenderer.invoke('login-one', email),
  refreshAll: () => ipcRenderer.invoke('refresh-all'),
  refreshOne: (email) => ipcRenderer.invoke('refresh-one', email),
  onUpdate: (cb) => {
    const handler = (_e, record) => cb(record);
    ipcRenderer.on('update', handler);
    return () => ipcRenderer.removeListener('update', handler);
  },
});
```

注意：`preload.js` 用 CommonJS（`require`），因为 Electron preload 默认 CommonJS；main.js 是 ESM（package.json `"type":"module"`，Electron 30+ 支持 ESM main）。

- [ ] **Step 3: 写 .gitignore**

`.gitignore`:
```
node_modules/
accounts.json
```

- [ ] **Step 4: 提交**

```
git add src/main.js src/preload.js .gitignore
git commit -m "feat: Electron main + ipc 编排"
```

---

## Task 7: renderer 表格 UI

**Files:**
- Create: `renderer/index.html`
- Create: `renderer/app.js`
- Create: `renderer/style.css`

**Interfaces:**
- Consumes: `window.api`（来自 preload）
- Produces: 可见表格 + 按钮交互

- [ ] **Step 1: 写 index.html**

`renderer/index.html`:
```html
<!DOCTYPE html>
<html lang="zh">
<head>
  <meta charset="UTF-8">
  <title>OpenCode Go 账号管理</title>
  <link rel="stylesheet" href="style.css">
</head>
<body>
  <header>
    <h1>OpenCode Go 账号管理</h1>
    <div class="actions">
      <button id="btn-login-all">全部登录</button>
      <button id="btn-refresh-all">全部刷新</button>
      <button id="btn-reload-file">重读账号文件</button>
    </div>
  </header>
  <table>
    <thead>
      <tr>
        <th>Email</th><th>状态</th><th>剩余额度</th>
        <th>5h限额</th><th>周限额</th><th>月限额</th><th>操作</th>
      </tr>
    </thead>
    <tbody id="tbody"></tbody>
  </table>
  <section id="key-panel"></section>
  <script src="app.js"></script>
</body>
</html>
```

- [ ] **Step 2: 写 style.css**

`renderer/style.css`:
```css
body { font-family: system-ui, sans-serif; margin: 16px; color: #222; }
header { display: flex; justify-content: space-between; align-items: center; }
.actions button { margin-left: 8px; padding: 6px 12px; }
table { width: 100%; border-collapse: collapse; margin-top: 12px; }
th, td { border: 1px solid #ddd; padding: 6px 8px; text-align: left; font-size: 13px; }
th { background: #f5f5f5; }
tr.online { color: #080; }
tr.failed, tr.manual { color: #c00; font-weight: 600; }
td.ops button { margin-right: 4px; }
.key-list { background: #fafafa; padding: 8px; border: 1px solid #eee; margin-top: 8px; }
.key-list h3 { margin: 0 0 6px; font-size: 14px; }
.key-list table { font-size: 12px; }
.muted { color: #999; }
```

- [ ] **Step 3: 写 app.js**

`renderer/app.js`:
```js
const tbody = document.getElementById('tbody');
const keyPanel = document.getElementById('key-panel');
let records = [];

function fmtLimit(l) {
  if (!l) return '—';
  const u = l.used ?? '?', t = l.total ?? '?';
  return `${u}/${t}`;
}
function fmtNum(n) { return (n == null) ? '—' : String(n); }

function rowClass(r) {
  if (r.status === '在线') return 'online';
  if (r.status === '失败' || r.status?.startsWith('需')) return 'failed';
  if (r.status === '需手动验证') return 'manual';
  return '';
}

function render() {
  tbody.innerHTML = '';
  for (const r of records) {
    const d = r.dashboard || {};
    const tr = document.createElement('tr');
    tr.className = rowClass(r);
    tr.innerHTML = `
      <td>${r.email}</td>
      <td title="${r.lastError || ''}">${r.status || '—'}</td>
      <td>${fmtNum(d.quota)}</td>
      <td>${fmtLimit(d.limits?.fiveHour)}</td>
      <td>${fmtLimit(d.limits?.week)}</td>
      <td>${fmtLimit(d.limits?.month)}</td>
      <td class="ops">
        <button data-act="login" data-email="${r.email}">重登</button>
        <button data-act="refresh" data-email="${r.email}">刷新</button>
        <button data-act="keys" data-email="${r.email}">Keys</button>
      </td>`;
    tbody.appendChild(tr);
  }
}

function upsert(rec) {
  const i = records.findIndex(x => x.email === rec.email);
  if (i >= 0) records[i] = { ...records[i], ...rec };
  else records.push(rec);
  render();
}

document.getElementById('btn-login-all').onclick = () => window.api.loginAll();
document.getElementById('btn-refresh-all').onclick = () => window.api.refreshAll();
document.getElementById('btn-reload-file').onclick = async () => { records = await window.api.getAccounts(); render(); };

tbody.addEventListener('click', (e) => {
  const b = e.target.closest('button[data-act]'); if (!b) return;
  const email = b.dataset.email, act = b.dataset.act;
  if (act === 'login') window.api.loginOne(email);
  else if (act === 'refresh') window.api.refreshOne(email);
  else if (act === 'keys') showKeys(email);
});

function showKeys(email) {
  const r = records.find(x => x.email === email);
  const keys = r?.dashboard?.keys || [];
  keyPanel.innerHTML = `<div class="key-list">
    <h3>${email} — API Keys</h3>
    ${keys.length ? `<table><thead><tr><th>ID</th><th>名称</th><th>创建</th><th>最后使用</th></tr></thead><tbody>
      ${keys.map(k => `<tr><td>${k.id ?? '—'}</td><td>${k.name ?? '—'}</td><td>${k.createdAt ?? '—'}</td><td>${k.lastUsed ?? '—'}</td></tr>`).join('')}
    </tbody></table>` : '<p class="muted">无 key</p>'}
  </div>`;
}

(async () => {
  records = await window.api.getAccounts();
  render();
  window.api.onUpdate(upsert);
})();
```

- [ ] **Step 4: 提交**

```
git add renderer/
git commit -m "feat: renderer 表格 UI + key 面板"
```

---

## Task 8: 端到端验证

**Files:** 无新增（运行现有）

**目的**：用 3 个真实账号验证全流程：登录→抓数据→UI 显示数值与 dashboard 一致。

- [ ] **Step 1: 启动应用**

Run: `npm start`
Expected: Electron 窗口打开，表格列出 3 个账号，状态"未登录"。

- [ ] **Step 2: 全部登录**

点"全部登录"。Puppeteer 逐个开浏览器窗口自动填账密。若有验证码，按弹窗提示手动过。

Expected：状态依次变 `登录中`→`在线`，额度/限额列出现数值。失败账号显示红字 `失败`，悬停看 lastError。

- [ ] **Step 3: 核对数据**

打开任一账号在 opencode.ai 的 dashboard（浏览器），核对应用显示的额度/5h/周/月与网页一致。点"Keys"核对 key 列表。

- [ ] **Step 4: 验证免登**

关闭应用，再 `npm start`。已登录账号应直接显示"在线"+数据，不再开浏览器登录（session 复用）。

- [ ] **Step 5: 修复 + 提交**

若 Task 3 探测的接口路径/字段与实现不符（数据列全 `—` 或报错），回 Task 4 按实测修正 `opencodeClient.js` 常量与 map 函数，重测。修完提交：
```
git add -A
git commit -m "fix: 按 e2e 实测校正 API 字段映射"
```

全部通过则计划完成。
