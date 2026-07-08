# 账号管理交互改造 — 设计文档

日期：2026-07-08（增量，基于 2026-07-08-opencodego-mgr-design.md）

## 目标

4 项交互改造：

1. **取消文本读账号** — 账号唯一来源改为 `accounts.json`，移除 `测试账号.txt` 依赖
2. **添加账号按钮** — 顶部「添加账号」，点开后浏览器由用户手动登录
3. **手动登录** — 删除自动填邮箱/密码逻辑，用户自己在弹出浏览器输入
4. **5 分钟自动刷新 + 全部刷新** — 启动后定时刷新所有在线账号额度

附：每行加「删除」按钮；移除「全部登录」按钮（手动登录下无意义，改每行「重登」）。

## 账号来源变更

### 现状
`main.js` `loadAll()` 同时读 `测试账号.txt`（账号+密码）和 `accounts.json`（session），按 email 合并。

### 改造后
- `loadAll()` 只 `loadSessions(SESSIONS_FILE)`，返回 `records = saved`
- 删除 `ACCOUNTS_FILE` 常量、`parseAccounts`/`readFileSync` import
- `AccountRecord.password` 字段保留（loadSessions 读出的旧记录可能仍有），但不再使用 — 登录不自动填密码，password 从此为 undefined
- `测试账号.txt` 不再被程序引用（文件本身保留，不删）

## 添加账号流程

新增 ipc `add-account`（无参数）：

1. `loginAccount()` 开浏览器（authorize URL），用户手动登 Google
2. 拿到 `{ authCookie, expiresAt }`
3. 先用空 workspaceId 跑 `fetchViaSubprocess(authCookie, '')` — fetch-one.mjs 内 `getWorkspaceId` 会从 /auth 重定向取
4. fetch 成功 → `record.email = dashboard.email`，`record.session/workspaceId/dashboard` 填全，push 行
5. fetch 失败 → email 未知，`record.email = '(未知) ' + Date.now()`，状态 `在线(数据失败)`，可后续「重登/刷新」修
6. persist()

UI：顶部「添加账号」按钮 → `window.api.addAccount()`。登录中行立刻 push（email=`(添加中…)`, 状态`登录中`），避免用户以为没反应。

## 手动登录改造

### `puppeteerLogin.js` `loginAccount(opts)`

签名改为无 `account` 参数：
```js
export async function loginAccount(opts = {}) { ... }
```

删除逻辑：
- `account.email` / `account.password` 使用
- email input `type` + `#identifierNext` click
- password input `type` + `#passwordNext` click

保留逻辑：
- launch（headless:false，带 chromePid 捕获）
- goto authorize URL
- 若停 OpenAuth 选择页，点 "Continue with Google"（用户可能要点，也可能 Google 已登录自动跳 — 保留自动点击避免卡在选择页）
- `waitForAuthCookie` 轮询 auth cookie + captcha 单次 `onManualChallenge` 通知
- finally `browser.close()` + `taskkill chromePid /T /F`

`onManualChallenge` 回调签名简化为 `(url) => void`（不再传 account，因为登录前 account 可能未建）。

### `main.js` 登录调用

- `ensureSession(record)`：`loginAccount({ onManualChallenge: (url) => push({...record, status:'需手动验证', lastError:'请在弹出窗口完成 Google 验证'}) })` → 更新 `record.session` → persist
- `doLoginOne(record)` 不变（调 ensureSession + doFetchOne）
- `login-one(email)` ipc 不变

**登错号保护**：fetch 成功后若 `dashboard.email` 存在且 ≠ `record.email` 且 record.email 不以 `(添加中` 开头 → 更新 `record.email = dashboard.email`。仅跳过 `(添加中)`（addAccount 会自行覆盖）；`(未知)` 不跳过，使首抓失败的账号能在后续 5min 自动刷新时被真实 email 纠正。fetch-one.mjs 已返回 dashboard.email（Task4 实现），无需改子进程。

## 5 分钟自动刷新

`app.whenReady` 内，启动串行抓数据之后：

```js
setInterval(() => { refreshAll(); }, 5 * 60 * 1000);
```

`refreshAll()` 已有逻辑（串行 doFetchOne 所有有 session 的 record）— 复用 ipc `refresh-all` 的实现，抽成函数供定时器和 ipc 共用。

并发安全：doFetchOne 串行（for-await），定时器触发时若上一轮还在跑则跳过（加 `isRefreshing` 布尔守卫，避免叠加）。

## 删除按钮

每行操作列加「删除」按钮 → ipc `delete-one(email)`：
- `records = records.filter(r => r.email !== email)`
- persist()
- push 刷新（renderer 侧 upsert 已能处理，但删除需主动重渲染 — renderer 收到删除信号后 `records = records.filter(...)` + render()）

实现：`delete-one` 返回新 records 列表，renderer 用返回值替换 + render。比发单独「删除」事件简单。

## 按钮最终态

- 顶部：`添加账号` / `全部刷新`
- 每行：`重登` / `刷新` / `Keys` / `删除`

移除：顶部 `全部登录`、`重读账号文件`（账号不再来自文件）。

## IPC 变更

| ipc | 状态 | 说明 |
|-----|------|------|
| `get-accounts` | 保留 | 不变（仍 strip password，虽已无密码） |
| `login-all` | **删除** | 手动登录下无意义 |
| `login-one` | 保留 | 重登单账号 |
| `refresh-all` | 保留 | 全部刷新（按钮 + 定时器共用） |
| `refresh-one` | 保留 | 刷新单账号 |
| `add-account` | **新增** | 添加账号 |
| `delete-one` | **新增** | 删除单账号，返回新列表 |

## preload 变更

- 删 `loginAll`
- 加 `addAccount: () => ipcRenderer.invoke('add-account')`
- 加 `deleteOne: (email) => ipcRenderer.invoke('delete-one', email)`
- 其余保留

## 文件改动清单

| 文件 | 改动 |
|------|------|
| `src/main.js` | loadAll 改、加 add-account/delete-one ipc、删 login-all/reload、加 5min 定时器、refreshAll 抽函数 + isRefreshing 守卫、登错号保护 |
| `src/puppeteerLogin.js` | loginAccount 去 account 参数、删自动填、onManualChallenge 简化 |
| `src/preload.js` | 删 loginAll、加 addAccount/deleteOne |
| `renderer/index.html` | 顶部按钮改（添加账号/全部刷新）、删全部登录/重读账号文件 |
| `renderer/app.js` | 添加账号按钮、删除按钮、删 reload-file、addAccount/deleteOne 调用 |
| `src/accountParser.js` | 不动（保留文件 + 测试，虽不再被 main 引用） |

## 测试策略

- 纯函数已覆盖（parseResources/mapDashboard/sessionStore）— 不动，测试仍绿
- 新逻辑多为 ipc 编排 + 浏览器交互，无新纯函数可单测
- 验证方式：手动 e2e（启动应用 → 添加账号 → 手动登 → 看额度 → 删除 → 等定时刷新）
- `accountParser.js` 测试保留（文件还在，测试仍跑）

## 非目标

- 不改数据抓取逻辑（fetch-one.mjs / opencodeClient.js 不动）
- 不改余额/限额显示格式
- 不加密 accounts.json（YAGNI，沿用现状）
- 不删 `测试账号.txt` 文件本身
