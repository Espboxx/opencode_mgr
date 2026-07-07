# OpenCode API 探测结果（实测 2026-07-08）

## 认证载体

- **cookie，非 Bearer token。** 登录后 opencode.ai 域设 `auth` cookie：
  - name: `auth`
  - value: `Fe26.2**...`（iron 加密的 session token，~586 字符）
  - domain: `opencode.ai`, path: `/`, httpOnly: true, secure: true
  - expires: ~2027 年（长期，约 1 年）
- 另有 `oc_locale=zh`（非 httpOnly）。
- 所有数据请求带此 cookie 即可（无需 Authorization header）。
- Google OAuth 登录走 `auth.opencode.ai/authorize?client_id=app&redirect_uri=https://opencode.ai/auth/callback&response_type=code&state=...` → OpenAuth 选 Google → Google 登录 → 回 callback → opencode 设 `auth` cookie。

## 数据获取方式（关键发现）

opencode.ai 是 **SolidStart** 应用（SolidJS SSR）。**无独立 JSON REST API**。数据在 SSR HTML 内嵌的 `<script>` 里，以 SolidStart server-function 资源形式序列化：

```html
<script>self.$R=self.$R||[];_$HY.r["<fnId>"]=$R[...];
($R[k]=(r,d)=>{r.s(d),r.p.s=1,r.p.v=d})($R[n], <数据字面量>);</script>
```

资源 key 是 server function 名（稳定）：
- `userEmail["<workspaceID>"]` → 邮箱字符串
- `workspaces[]` → `[{id,name,slug}]`
- `session.get["<workspaceID>"]` → `{isAdmin,isBeta}`
- `lite.subscription.get["<workspaceID>"]` → **Go 限额（核心）**
- `billing.get["<workspaceID>"]` → 余额/支付
- `key.list["<workspaceID>"]` → API key 列表
- `usage.list["<workspaceID>",0]` → 使用历史
- `go.referral.get["<workspaceID>"]` → 推荐链接
- `payment.list["<workspaceID>"]` → 支付历史

workspaceID 在登录跳转 URL 里：`/auth` → 302 → `/workspace/<workspaceID>`。
首个 workspaceID 也可从 `workspaces[]` 资源取 `id`。

## 取数据方法（实测确认）

**用 puppeteer 注入 cookie → goto 页面 → `page.evaluate` 读 `window._$HY.r`。**

`_$HY.r` 是对象，key 是编译时哈希 id（如 `"0000000100000000000100000500a14001"`，**不稳定，勿依赖**）。每个 key 对应 `{p, s, f, v}`，hydration 完成后 **`.v` 即 server fn 返回值**。

key 名（fn 名）在 hydration 后丢失，但 **value 结构特征稳定**，按结构识别目标：
- 含 `rollingUsage`/`weeklyUsage`/`monthlyUsage` 字段 → Go 限额（lite.subscription.get）
- 含 `customerID`+`balance` → billing.get
- 数组，元素含 `key`+`keyDisplay` → key.list
- 数组，元素含 `id`+`name`+`slug` → workspaces[]
- 字符串值 = email（userEmail）
- 含 `isAdmin`+`isBeta` → session.get

evaluate 实现：遍历 `Object.values(_$HY.r)`，取每个 `.v`，按上述特征归类。

页面：
- Go 限额+余额：`GET /workspace/<id>/go`（含 lite.subscription + billing + referral 资源）
- API key：`GET /workspace/<id>/keys`（含 key.list）
- workspaceID：`GET /auth`（302 → `/workspace/<id>`，从 URL 取；或从首页 workspaces 资源取首个 id）

**不依赖独立 JSON API**（实测无）。也不解析 HTML 字面量（hydration 由浏览器跑更可靠）。

## 各 server fn 响应结构

### lite.subscription.get — Go 限额（核心）
```js
{
  mine: true,
  useBalance: false,
  region: ["us","eu","sg"],
  rollingUsage: { status: "ok", resetInSec: 12401,   usagePercent: 5  },  // 5 小时滚动用量
  weeklyUsage:  { status: "ok", resetInSec: 449302,  usagePercent: 13 },
  monthlyUsage: { status: "ok", resetInSec: 2478840, usagePercent: 11 }
}
```
- `usagePercent`：已用百分比（0-100）。UI 显示 "5%" 即此。
- `resetInSec`：距重置剩余秒数。UI "重置于 3 小时 26 分钟" = 12401s。
- `status`：`"ok"` 正常；可能还有 `"exceeded"` 之类。
- **注意**：这是"已用百分比"，非"剩余"。剩余 = 100 - usagePercent。
- spec 要求"剩余额度 + 5h/周/月限额"——此结构给的是各窗口已用%与重置倒计时。余额($)在 billing。

### billing.get — 余额
```js
{
  customerID: "cus_...", paymentMethodID: "pm_...", paymentMethodType: "card",
  paymentMethodLast4: "9709",
  balance: 0,                  // 当前余额（美元，整数×0.01？实测 balance:0 显示 $0.00；pay $5 后应非0）
  reload: null, reloadAmount: 20, reloadAmountMin: 10, reloadTrigger: 5, reloadTriggerMin: 5,
  monthlyLimit: null,          // 每月限额（null=未设）
  monthlyUsage: null,
  subscription: null, subscriptionID: null, subscriptionPlan: null,
  lite: {}, liteSubscriptionID: "sub_..."
}
```

### key.list — API 密钥
```js
[
  {
    id: "key_01KWS1H17Z9DYQ7NSG4KEE06VP",
    name: "Default API Key",
    key: "sk-6gTzrUM7oQvzN32W0BHXOHhddZrHMiV3x2w9apHCoSw8sUvZWtCHi651CKtcGplF",  // 完整 key
    keyDisplay: "sk-6gTz...GplF",
    timeUsed: null,             // 最后使用（null=未用）
    userID: "usr_...", email: "tristan..."
  }
]
```

### workspaces[]
```js
[{ id: "wrk_01KWS1GZSR7G5XDEWZ3PV26GHW", name: "Default", slug: null }]
```

### session.get
```js
{ isAdmin: true, isBeta: false }
```

## 统一数据结构（main 映射后给 renderer）

```js
{
  email: string,                // 来自 userEmail 资源
  balance: number|null,         // billing.balance（美元）
  limits: {
    fiveHour: { usedPercent: 5,  resetInSec: 12401,   status: "ok" },
    week:     { usedPercent: 13, resetInSec: 449302,  status: "ok" },
    month:    { usedPercent: 11, resetInSec: 2478840, status: "ok" }
  },
  keys: [{ id, name, keyDisplay, key, timeUsed, email }]
}
```

字段缺失 → null / []。UI 显示 usedPercent（"5%"）+ resetInSec 转成 "3h26m" 倒计时。

## 登录可行性（实测）

- Google 自动填账密**触发 captcha**（"输入您看到/听到的文字"），即使带 `--disable-blink-features=AutomationControlled`。
- fresh 账号（rogurgaonkvs.in 域）登录成功率高，但首次需过 captcha。
- **session 持久化方案确认可行**：`auth` cookie 有效期约 1 年，存下后长期免登。无需 refresh token 机制——cookie 过期才重新登录。
- 降级：captcha 出现时弹窗人工过（spec 已设计）。

## 对原 spec/plan 的影响

- opencodeClient（Task 4）不调 JSON API，改为：带 cookie GET 页面 HTML → 解析 `$R` 资源提取字面量。
- session 存的不是 `{accessToken, refreshToken, expiresAt}`，而是 `{authCookie, expiresAt}`（cookie 字符串 + cookie 过期时间）。
- `isExpired` 判 cookie 过期时间。
- 重新登录 = 重走 Google OAuth 拿新 cookie。
