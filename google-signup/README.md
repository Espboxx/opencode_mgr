# google-signup

Google 邮箱**注册**协议骨架。与仓库根目录的 OpenCode **登录**链分离。

## 边界

| 本目录 | 不做 |
|--------|------|
| signup 状态机 / hop 骨架 | 完整可商用批量开户 |
| 接码 / 代理 / 队列接口 | 验证码自动解题（未实现） |
| 账号生成与结果落盘 | 复用登录 purecalc 当注册 mint（程序不同） |

登录链可复用的能力（HTTP jar、指纹 mint）以后通过显式 import 父目录 `src/` 接入；**默认不耦合** OpenCode OAuth。

## 目录

```
google-signup/
  src/
    config.js           # 环境与默认 URL
    http.js             # 最小 CookieJar + fetch 占位
    accountGen.js       # 用户名/密码候选
    phoneProvider.js    # 接码 Provider 接口 + Null 实现
    proxyPool.js        # 代理池接口
    bgSignupMint.js     # 注册页 BotGuard mint 占位
    signupProtocol.js   # 注册状态机（主入口）
    queue.js            # 批量 worker 占位
    index.js            # 导出
  scripts/run-once.mjs  # 单次 dry-run
  test/                 # 状态机单测
  data/                 # 输出目录（gitignore 内容）
```

## 状态机（计划）

```
idle
  → fetch_signup_page
  → extract_wiz_bg
  → mint_botguard        (TODO: signup-specific purecalc)
  → submit_account_form  (name / username / password / birthday)
  → challenge_branch
       ├─ phone_required → request_phone → wait_sms → submit_sms
       ├─ captcha        → (未实现) fail / manual
       └─ success        → persist
  → done | failed
```

## 运行

```bash
cd google-signup
npm test
npm run once
# 真实网络探测（仍可能只到第一页）：
# set GOOGLE_SIGNUP_LIVE=1 && npm run once
```

## 环境变量

| 变量 | 含义 |
|------|------|
| `GOOGLE_SIGNUP_LIVE` | `1` 时尝试拉 signup 页（默认 dry-run） |
| `GOOGLE_SIGNUP_PROXY` | 代理 URL，默认读 `OPENCODE_PROXY` / `127.0.0.1:7897` |
| `GOOGLE_SIGNUP_OUT` | 结果目录，默认 `./data` |

## 已验证（LIVE 2026-07-17）

1. Redirect 链 → `/lifecycle/steps/signup/name` + `TL`/`dsh`
2. WIZ `at`/`fSid`/`bl` 可提取
3. `ds:1` bfkj view=`gaia-consolidated-signup` global=`watchbell`
4. Mint 可产出 `<…` token（name 提交**不需要**该 token）
5. `E815hb` name → birthdaygender  
6. `eOY7Bb` birthday+gender+BG token → username（reCAPTCHA 槽位可空试过）  
7. `NHJMOd` username → password 页  
8. `ZNd7Td` password（BG + 可选 reCAPTCHA）— 陈旧会话会 `error/1`  

**手机/验证码：** 没有免费硬绕过；见 `docs/CHALLENGE_BYPASS.md`（风险降级 + 可选接码/打码）。

## 下一步（按优先级）

1. 新鲜会话 LIVE 跑通 password 后的 next  
2. PhoneProvider 实现（手机硬门时）  
3. `queue.js` 并发 + 落盘 `user----pass`
