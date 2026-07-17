# No-phone / no-QR protocol (local hard-chew)

## 结论一句话

**没有「关掉手机/扫码」的客户端 RPC。**  
免手机 = 让 **`ZNd7Td` 的 next** 直接落到 terms/personalization/recovery 等，而不是 `mophone*` / `error/1` / wrb `[13]`。

## 决策点

| 时机 | RPC | 含义 |
|------|-----|------|
| password Next | **ZNd7Td** | **唯一**分叉：next path 由服务端 risk 决定 |
| mophone 页 | QimWOc / gREeLd | 只展示/轮询 QR，**不能回退**成免手机 |

ZNd7Td body（本地 builder 与抓包一致）：

```json
[
  "Example!Pass9",
  [
    "<BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB",
    null,
    null,
    null,
    null,
    [
      "0cAFcWeA_EXAMPLE",
      1
    ]
  ]
]
```

- 无 captcha slot → 常见 **[13]**（还没资格谈免手机）
- 有 captcha + BG → 可能 **mophone**（高风险）或 **terms/**（低风险）

## 已观测 next（本仓库）

| 来源 | captcha | next | 免手机? |
|------|---------|------|---------|
| browser signup-pw-fresh | yes | `mophoneverification/initial` | no |
| browser signup-non-mophone-v1 | yes | `error/1` | no |
| pure / no RECAPTCHA | no | null + [13] | no |

**本环境尚未抓到 terms 成功 next**（缺 residential + 干净 IP）。协议形状仍以「next 分类」为准。

## 目标 next（免手机号 / 免扫码）

- `steps/signup/terms` → kind=`successish` nonMophone=`true`
- `steps/signup/termsofservice` → kind=`successish` nonMophone=`true`
- `steps/signup/personalization` → kind=`other` nonMophone=`true`
- `steps/signup/recovery` → kind=`other` nonMophone=`true`
- `steps/signup/addrecoveryemail` → kind=`other` nonMophone=`true`
- `steps/signup/confirmation` → kind=`successish` nonMophone=`true`

SMS 类 `*phone*`（非 mophone）在分类上可算 non-mophone **路径名**，但仍是手机号门，**不是**本目标。

## 客户端必做（协议层）

1. 全新 jar（无旧 GAPS）
2. 干净 residential 出口
3. name → birthday(BG±captcha) → username → password enter
4. **browserinfo** + **password 前 re-mint BG** + **enterprise captcha**
5. ZNd7Td；用 `classifyPasswordOutcome` / `isNoPhoneNoQrNext` 判定（比 `isNonMophoneNext` 更严：SMS phone 也不算成功）
6. next ∈ mophone/error/[13]/phone → **换环境重开**，不要啃 QR 页

## BOQ 本地扫描摘要（硬啃结果）

| 关键词 | 实际含义（上下文） |
|--------|-------------------|
| `skip` | Soy 模板 `__soy_skip_handler` / DOM skip — **不是** skip-phone |
| `terms` / `personalization` / `recovery` | 插画资源 `graduation_privacyterms.svg`、`personalization_reminders.svg` 等 — 说明 **UI 存在这些步**，但 **进不进由服务端 next 决定** |
| `PhoneVerification` / `sameDevicePhoneVerification` | 手机验证插画组件，挂在 phone 步渲染 |
| `botguard` / `Passwd` | password 步真实逻辑钩子 |
| 路径明文 | 几乎只有 `steps/signup/unknownerror`；**无** mophone/terms 路径表 |

**无** plaintext：`skipPhone`、`without phone`、完整 rpcid、`ZNd7Td` next 表。

## 反模式

- Calling QimWOc/gREeLd hoping to skip — those only run AFTER mophone next
- Reusing TL across attempts
- Pure path without GOOGLE_SIGNUP_RECAPTCHA expecting terms
- Looking for skipPhone=true in ZNd7Td body — slot list has no such field

## 代码挂钩

- `buildSubmitPasswordParams` / `buildSubmitBirthdayParams`
- `postBrowserInfo` / `buildBrowserInfoParams`
- `classifySignupNext` / `isNonMophoneNext` / **`isNoPhoneNoQrNext`** / **`classifyPasswordOutcome`**
- `scripts/run-non-mophone.mjs` → 捕获 `passwordSubmit.outcome`（goalSuccess = no_phone_no_qr）
- `scripts/chew-no-phone-protocol.mjs` → 本地硬啃再生成本文

## 证据文件

- `data/js/protocol_index/no_phone_protocol.json`
- `data/browser_pw/submit_password_success.json`
- `docs/RISK_GATES.md`
