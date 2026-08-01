# OpenCode GitHub 纯 HTTP 登录链

最后复测：2026-07-21。

## 目标与结论

OpenCode 的 GitHub provider 不走 Google BotGuard，也不存在可硬编码的
`!token` 密封算法。这里的“纯算”是：用 HTTP CookieJar 保持会话，解析 GitHub
当前返回的动态 HTML 表单，并在本地按需计算 TOTP；整个流程不启动 Chromium。

动态值必须从每次响应读取，不能复用旧值：

- `authorization` / `provider` cookie
- OAuth `state`
- `authenticity_token`
- 随机 `required_field_*` 蜜罐字段（保持空值）
- `timestamp` / `timestamp_secret`

## 已验证运行态

只读探针：

```powershell
npm run probe:github
```

2026-07-21 当前响应：

```text
GET auth.opencode.ai/authorize                  -> 200, authorization cookie
GET auth.opencode.ai/github/authorize           -> 302, provider cookie
GET github.com/login/oauth/authorize             -> 302 github.com/login
GET github.com/login                             -> 200, POST /session form
```

OpenAuth 发出的 GitHub OAuth 参数：

```text
client_id=Iv23liOTxMmED77mtyGd
redirect_uri=https://auth.opencode.ai/github/callback
response_type=code
scope=read:user user:email
state=<36-character runtime value>
```

当前 `/session` 表单包含 `authenticity_token`、账号密码、WebAuthn 能力字段、
`return_to`、`client_id`、随机 `required_field_*`、`timestamp` 和
`timestamp_secret`。一次受控无效提交返回 HTTP 200 和
`Incorrect username or password.`，证明表单序列化与 cookie 传递被服务端接受；
该失败输入没有重试。

## 实现

- `src/protocolLoginGithub.js`
  - OpenAuth/GitHub/opencode 三域 CookieJar 状态机
  - 动态登录表单、2FA 表单与 OAuth consent 表单解析
  - RFC 6238 Base32 TOTP 计算
  - 跳转主机白名单与元数据脱敏
  - 仅在 `opencode.ai` 域出现 `auth` cookie 时返回成功
- `scripts/login-github.mjs`
  - `--probe` 只读探针
  - GitHub 凭据登录；密码不接受命令行参数
- `src/protocolLogin.js`
  - `provider=github` / `OPENCODE_LOGIN_PROVIDER=github` 分派

登录命令：

```powershell
$env:GITHUB_LOGIN = 'github-login-or-email'
$env:GITHUB_PASSWORD = 'password'
npm run login:github
```

有 TOTP 时可提供 Base32 secret，由本地计算当前验证码：

```powershell
$env:GITHUB_TOTP_SECRET = 'BASE32SECRET'
npm run login:github
```

也可通过 `GITHUB_OTP` 提供单次验证码。CLI 在交互终端遇到 2FA 页时会提示输入。

GUI「GitHub 登录」支持粘贴批量卡密（一行一个），格式：

```text
账号----密码----密钥
1. 卡密：user----pass----BASE32SECRET
邮箱----密码----邮箱密码
todd@outlook.com----ghpass----emailpass
```

第三段按形态分流：合法 Base32 → TOTP 密钥；否则视为邮箱密码（Outlook/Hotmail）。

- Authenticator 2FA：用 TOTP 密钥本地算验证码（等同 https://2fa.show/）。
- 设备邮箱验证（`/sessions/verified-device`）：用第三段邮箱密码自动取码。
  实现：undici 登录 Outlook 拿 MSAAUTH → Electron 分区注入 cookie → 打开 OWA 收件箱抓 `Verification code`。
  限制：Microsoft 已禁用 IMAP 基本认证；若 Outlook 进入 `Abuse` 风控页则无法读信；连续输错验证码可能导致 GitHub 暂时拒绝密码。

已授权过的应用不会再出 consent 表单；GitHub 会返回
`OAuth application authorized` 的 meta refresh / 手动跳转页，协议登录会解析并跟进
`auth.opencode.ai/github/callback`。

GUI 顶部提供独立的“GitHub 登录”入口，可与 Google 账号混合使用。每条账号记录保存
自己的 `provider` 与 GitHub `login`，快速登录会按记录分派，不依赖全局 provider。
可选 TOTP secret 随 password 一样仅保存在主进程私有记录中，renderer IPC 会剥离；
一次性 OTP 不持久化。成功后保存的仍是 OpenCode `auth` cookie，不保存 GitHub
OAuth access token。

## 验证边界

离线测试已经覆盖完整链：

```text
OpenAuth -> GitHub login -> optional TOTP -> optional consent
-> GitHub callback -> OpenCode callback -> auth cookie
```

并覆盖动态字段保留、错误凭据分类、RFC TOTP 向量、秘密不进入 metadata。

当前尚未用有效 GitHub 测试账号在线走到最终 `opencode.ai` `auth` cookie，因此：

- provider 入口和密码提交前链路：线上已验证；
- 密码成功、2FA、首次 consent、最终 callback：离线状态机已验证，线上待复证；
- passkey、安全密钥、设备确认或 CAPTCHA：属于交互式 challenge，模块会停止并明确分类，
  不会伪报成功。
