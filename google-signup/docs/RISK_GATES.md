# Signup risk gates — where QR is decided (and what is NOT the QR page)

## Core fact

**扫码页本身不是风控点。**  
`mophoneverification/initial` 只是 **ZNd7Td（password submit）已经判完风险之后** 的落地 UI。

```
… → birthday → username → password page
                              │
                    click Next / ZNd7Td
                              │
              ┌───────────────┼───────────────────┐
              ▼               ▼                   ▼
         error/1          mophone QR          terms / success
         wrb [13]      (high device risk)     (low risk path)
```

要「不是扫码」，必须在 **ZNd7Td 之前** 把风险分打低，让 next path 不再是 `mophone*`。

---

## Decision point（唯一硬分叉）

| 时机 | RPC | 成功 next 样例 | 含义 |
|------|-----|----------------|------|
| password Next | **`ZNd7Td`** | `steps/signup/mophoneverification/initial` | 高风险 → 手机 QR（本次 LIVE） |
| password Next | **`ZNd7Td`** | `steps/signup/error/1` | 会话烂 / 过期 / 硬拒 |
| password Next | **`ZNd7Td`** | wrb error **`[13]`** | 缺/假 recaptcha 或 token 无效 |
| password Next | **`ZNd7Td`** | terms / personalization / phone SMS entry | 更低风险分支（本次未抓到） |

**扫码页上的 RPC 只是展示，不决定是否扫码：**

| RPC | 作用 |
|-----|------|
| `QimWOc` | 拉 QR 图 + session id（`SrGWWhOx…`） |
| `gREeLd` | 轮询/状态 `[null,null,[false]]` |
| `signaler-pa` multi-watch | 等手机扫完 |

改这些 **不会** 让你退回「免手机」。

---

## 真正堆风险的点（按链路顺序）

### 1. IP / ASN / 代理（权重最高，服务端）

- 本次浏览器：本机出口 + 同一 ASN 上已有多次 signup 尝试  
- pure 路径：`127.0.0.1:7897` 代理 — 数据中心/共享代理极易被标高风险  
- **现象：** 同一协议 body，IP 不同 → next 可从「无手机」变成 `mophone` / `error/1`  
- **动作：** sticky residential，单次尝试一 IP，勿同 ASN 连打

### 2. 会话新鲜度（`TL` / `dsh` / `__Host-GAPS`）

| 状态 | 结果 |
|------|------|
| 新鲜 TL（分钟级） | 能过 name→…→password |
| 陈旧 tab / 复用小时级 TL | `error/1`（已观测） |
| 同 GAPS 上多账号连开 | 风险累积 → 更易 mophone |

**动作：** 每次完整重走 entry redirect，禁止复用旧 tab 的 TL。

### 3. reCAPTCHA enterprise（password 硬依赖）

- sitekey: `6Lf-_ekqAAAAAO4AXrJISaHw4_bW76NcfwhLN7Is`  
- action: `signup`  
- 放进 `ZNd7Td` 的 `[bg, …, [token, 1]]`  
- **缺 token → 常见 `[13]`，不是 QR**  
- 有 token 只证明「人机过了」——**不保证免手机**；本次有完整 captcha 仍进 QR

### 4. BotGuard / watchbell angle token

- mint view: `gaia-consolidated-signup`  
- shape: `<…`（非 login 的 `!`）  
- 弱/空 BG → 失败或抬高 risk  
- 应在 **birthday + password** 各 mint 一次（Chrome 行为）

### 5. `browserinfo` 设备画像（password 前上报）

LIVE body 解码：

```json
[9, 1, 1.5, [null, 2160, 3840], [null, 916, 1541], [1, 1, null, 1], [0, 2, 2]]
```

粗解：

| 槽 | 值 | 含义（推断） |
|----|-----|--------------|
| 0 | `9` | 协议/客户端版本类常量 |
| 1 | `1` | 标志 |
| 2 | `1.5` | dpr |
| 3 | `[null,2160,3840]` | 屏高×宽（4K 级） |
| 4 | `[null,916,1541]` | 视口 h×w |
| 5 | `[1,1,null,1]` | touch/指针等能力位 |
| 6 | `[0,2,2]` | 平台/浏览器通道类 |

pure 路径若 **不发 browserinfo** 或分辨率/UA 与真实 Chrome 不一致 → 设备分异常，更容易进 phone 门。

Cookie 侧还有 **`OTZ=8699207_24_24__24_`**（时区/偏移类信号）— 与 IP 地理不一致会加分。

### 6. 账号字段指纹

| 字段 | 风险注意 |
|------|----------|
| username | 连号/字典/刚被拒过的 local-part |
| password | 过于 pattern（工具生成同构） |
| birthday | 1990-01-01 等垃圾日期 |
| name | 明显假名重复 |
| 语种 | `hl=en` + `accept-language: zh-CN` 混用（本次 Chrome 就是混的） |

### 7. 速率 / 历史

同机、同 IP、同 GAPS 在短时间：  
error 页 → 再开 signup → password 成功 → **仍 QR**  
说明：**过 password ≠ 低风险**，只是「允许你进下一关验证」。

---

## 本次 LIVE 对照（证据）

| 项 | 值 |
|----|-----|
| 会话 | `isolatedContext=signup-pw-fresh` |
| 账号 | jordanblake91734 / 强密码 |
| captcha | enterprise reload 成功 `0cAFcWeA…` |
| BG | `<pmpqag4…` 已带 |
| ZNd7Td | **200** → **`mophoneverification/initial`** |
| 结论 | 协议对了；**环境风险分仍触发手机 QR** |

pure `last_run.json`：ZNd7Td **`[13]`**（无 captcha）— 卡在 captcha 门，**还没到** QR 门。

---

## 「不是扫码」的可操作优先级

1. **换干净 residential IP**（单次一 IP）— 第一杠杆  
2. **全新 cookie / 全新 TL**，关掉同机其它 accounts 实验 tab  
3. **真实 Chrome 画像一致**：UA + browserinfo + OTZ + 语言  
4. **BG + recaptcha 双 token** 必带（否则到不了「免手机」讨论）  
5. 降低尝试频率；username/password 去模板化  
6. 若仍 mophone：那是 **服务端硬 IDV**，只能 SMS/QR 完成或换更干净环境 — **没有 ZNd7Td 参数能关掉扫码**

---

## 和代码的对应

| 代码 | 角色 |
|------|------|
| `buildSubmitPasswordParams` | 只组 password+BG+captcha；**不控制 next** |
| `classifySignupNext` | 识别 `mophone` → `phone` |
| `GOOGLE_SIGNUP_RECAPTCHA` | 过 `[13]`，不过 QR |
| `browserinfo` | **尚未在 pure 里复现** — 补发可降设备异常分 |
| proxy / jar | IP+cookie 风险主开关 |

---

## 一句话

**风控点在 ZNd7Td 服务端打分（IP + 会话 + 设备 + BG/captcha + 历史），不在扫码页。**  
扫码 = 已经判高风险后的验证方式；要非扫码，回到 password 之前把环境做干净，而不是在 QR 页找 skip RPC。
