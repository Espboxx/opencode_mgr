# OpenCode Go 批量账号管理器 — 设计文档

日期：2026-07-08

## 目标

桌面应用，批量管理多个 OpenCode Go 账号。功能：

1. 从 `测试账号.txt` 读取账号列表
2. 自动用 Google 登录方式登录每个账号（OAuth callback: `https://auth.opencode.ai/authorize?client_id=app&redirect_uri=https%3A%2F%2Fopencode.ai%2Fauth%2Fcallback&response_type=code&state=...`）
3. 抓取并显示每个账号：
   - 剩余 Go 额度
   - 5 小时限额
   - 周限额
   - 月限额
   - API Key 列表
4. 失败账号（风控/验证码）弹窗提示手动处理

## 账号文件格式

`测试账号.txt`，块格式，每块：

```
ID: <email>
Pass: <password>
```

块之间空行分隔。解析：正则按块提取 email/password。密码含 `@` 等特殊字符，按行 `Pass: ` 后取整行余值，不做分隔。

实测样本（3 账号，同域 `rogurgaonkvs.in`，同密码，fresh Google 账号，大概率无 2FA）。

## 技术栈

- **Electron** 桌面壳（main + renderer 进程）
- **Puppeteer**（控制带 GUI 的 Chromium，非 headless，过 Google 风控；Electron 内置 Chromium 不便驱动 Google 登录，用独立 Puppeteer 浏览器）
- main 进程跑 Puppeteer 登录 + 抓数据
- renderer 纯 HTML/CSS/JS（无框架，表格够用）
- main↔renderer 用 `contextBridge` + `ipcMain/ipcRenderer`
- session 存 `accounts.json`（本地），下次启动免登录

依赖：`electron`, `puppeteer`（bundled Chromium）。

## 架构

```
测试账号.txt ─┐
              ├─→ accountParser.js ─→ Account[]
accounts.json ─┘ (email, password, session?, status)

main.js (Electron main)
 ├─ puppeteerLogin(account)   → session {accessToken, refreshToken?, expiry}
 ├─ fetchDashboard(session)   → {quota, limits:{fiveHour,week,month}, keys:[]}
 ├─ ipc handlers: login-all, login-one, refresh-data, get-accounts
 └─ sessionStore.js (load/save accounts.json, refresh expired tokens)

renderer (index.html + app.js)
 └─ 表格 UI + 按钮事件 → ipc 调用
```

## 登录流程（每账号）

1. Puppeteer 启动可见 Chromium，开 authorize URL
2. 跳 Google 登录页：
   - 填 email → 点 Next
   - 等密码框 → 填 password → 点 Next
3. 等待跳回 `opencode.ai/auth/callback?code=...`（设导航监听）
4. 从 callback URL 取 `code`
5. 调 opencode token 交换接口（需实测路径）换 session
6. 存 session 到 `accounts.json`

**降级**：若出现 Google 验证码（短信/邮箱/设备验证）或"验证你的身份"页：
- main 通过 ipc 通知 renderer → renderer 弹窗："账号 X 需手动验证，请到弹出的浏览器窗口完成"
- Puppeteer 窗口置顶，等用户手动完成
- 检测到 callback URL 后继续抓 session
- 超时（5 分钟）未完成 → 标记失败

## 数据抓取

登录拿到 session 后，调 opencode dashboard API。**真实接口路径与响应格式待实测**——实现第一步：跑通一个账号登录，在 Puppeteer 里监听 dashboard 页面的网络请求（`page.on('response')`），记录：

- 哪个请求返回额度/限额（看响应 JSON 含 `quota`/`limit`/`remaining` 等字段）
- 哪个请求返回 key 列表

实测后填入 `fetchDashboard`。spec 先定**期望返回结构**（renderer 按此渲染，main 负责把真实响应映射到此结构）：

```js
{
  quota: number,              // 剩余额度
  limits: {
    fiveHour: { used, total, resetsAt },
    week:     { used, total, resetsAt },
    month:    { used, total, resetsAt }
  },
  keys: [{ id, name, createdAt, lastUsed }]
}
```

字段缺失则对应 UI 格显示 "—"。

## Session 存储与续期

`accounts.json` 结构：

```js
[
  {
    email, password,
    session: { accessToken, refreshToken?, expiresAt },
    status, lastError?, lastFetchAt?
  }
]
```

启动时：load `accounts.json`，对每账号——若 session 未过期 → 直接 `fetchDashboard`；过期 → 若有 refreshToken 则刷新，否则重新走 Google 登录。下次启动默认免登录。

密码明文存本地文件——仅本机、用户自担风险。spec 不加密（YAGNI）。

## UI

单页表格：

| Email | 状态 | 剩余额度 | 5h限额 | 周限额 | 月限额 | 操作 |
|-------|------|---------|--------|--------|--------|------|
| a@b.c | 在线 | 1234    | 50/100 | 200/500 | 800/2000 | [重登][刷新] |
| ...   | 失败 | —       | —      | —      | —      | [重登] |

- 顶部：`[全部登录]` `[全部刷新]` `[重新读账号文件]`
- 点 email 行 → 下方展开 key 列表（id/name/创建时间/最后使用）
- 状态：`未登录` `登录中` `在线` `失败` `需手动验证`
- 失败/需手动 → 红字，`lastError` 鼠标悬停显示

## 错误处理

- Google 登录失败（密码错/账号锁）→ 标记失败 + 存 lastError，跳过
- token 交换失败 → 标记失败，可重登
- dashboard API 失败 → 表格显示 "—" + 状态"在线(数据失败)"
- 单账号失败不阻断其他账号

## 测试

- 账号解析：单测解析器（块格式、空行、特殊字符密码）
- session 续期逻辑：mock token 接口
- 端到端：跑 3 个真实账号验证登录+抓数据（人工确认 UI 数值与 dashboard 一致）

## 不做（YAGNI）

- 密码加密存储
- 账号增删改（只读文件）
- 多窗口/多并发登录（串行，避免风控）
- 自动过验证码（人工弹窗）
- key 的增删（只显示）
