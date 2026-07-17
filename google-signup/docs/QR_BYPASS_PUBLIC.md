# 公开资料：Google 注册扫码（mophone）“绕过”汇总

> 调研时间：2026-07。来源为公开博客 / 社区 / 厂商文（Octo、Multilogin、wikiHow、个人 GDPR 分析等）。  
> **与本仓库逆向结论一致：不存在稳定的扫码页协议 skip。**

## 一句话

| 类型 | 是否存在公开“免费协议绕过” |
|------|---------------------------|
| 扫码页点 Skip / 改 RPC 关掉 mophone | **否**（多文明确写 no skip / no email fallback） |
| 降低 risk，让 ZNd7Td next **不要**进 mophone | **是**（环境杠杆，成功率非 100%） |
| 已进 QR 后完成验证 | 真机扫码；部分流程 QR→手机上再 SMS |
| 改走 SMS 而非 QR | 有时出现（视 IP/设备）；接码平台 |
| 手机端/系统设置/YouTube 建号 | 多家称 **更少触发 QR**（入口不同，非改 next） |

## 触发 QR 的公开说法（与 RISK_GATES 对齐）

- 脏 IP / VPN / 数据中心 / 公网代理、同 IP 连开  
- 同设备/网络批量注册  
- 时区 / 语言 / 分辨率 与 IP 地理不一致  
- 空 cookie / 新设备无历史  
- 模拟器 / 部分 antidetect 被识别  

服务端在 **password 提交后** 选 next；QR 是结果不是原因。

## 公开“方法”分级（按可操作性）

### A. 防触发（优先 — 对应我们的 no-phone 协议）

1. **住宅 / 手机出口 IP**，单次一 IP，降频  
2. **全新会话**（新 profile / 新 jar，不复用 GAPS）  
3. **语言·时区·代理国家一致**  
4. 指纹干净、少 thrash；失败后 **等 24–48h** 再试  
5. 桌面 incognito 有时能出 **Skip 手机号**（旧流程；**不是** mophone QR skip）

### B. 换入口（公开最常吹的）

| 入口 | 说法 |
|------|------|
| **YouTube App** → 添加账号 → 创建 | 比 Gmail Web 更少立刻 QR |
| **Android 设置** → 账号 → 添加 Google | 系统级入口，有时更松 |
| Gmail / Drive 移动端创建 | 同类“移动端简化校验” |
| 模拟器 | 常被识别，**不如真机**；AVD 略好于游戏模拟器 |

本质：换 **surface / client**，不是改 `ZNd7Td` body。

### C. 已出现 QR 时

1. **真机扫码**完成（官方路径）  
2. 部分文描述：扫码后手机打开页 → **发 SMS 到 Google 短号**（看似陌生国际号，文称官方流程）  
3. **无“选 SMS / 跳过”链接** 时：当前环境已被标高风险，换 IP/设备比硬刚有用  
4. 无第二设备：借真机；云手机（厂商方案）仍常要真号

### D. SMS / 接码（当 next 是手机号而非 mophone）

- 虚拟号 / SMS-activate 类（贵、易废号）  
- 亲友号验证后从账号里删号（wikiHow）  
- 公开免费接码站：大量已被 Google 拉黑  

### E. 商业方案（文中常推，非协议）

- antidetect + 住宅代理  
- 云真机 / 买成品号  
- **不是** batchexecute skip 参数  

## 明确无效 / 过时

- 指望扫码页上的协议 flag  
- 同 IP 连打期望 Skip 出现  
- 公开接码一次过（2025–2026 大量失效）  
- 仅换 UA 不换 IP  

## 对本仓库的映射

```
目标: ZNd7Td.next ∉ mophone*
公开手段 ≈ 我们的: residential + fresh TL + BG + captcha + browserinfo + 降频
公开“YouTube/Android 入口” ≈ 换 client surface（pure lifecycle Web 未覆盖，需另开移动端协议）
扫码完成后的 QimWOc/gREeLd ≈ 完成 IDV，不是绕过
```

## 参考链接（公开）

- https://blog.octobrowser.net/google-account-without-scanning-a-qr-code  
- https://multilogin.com/blog/verify-some-info-before-creating-an-account/  
- https://multilogin.com/blog/create-google-account-without-phone-number/  
- https://www.wikihow.com/Bypass-Gmail-Phone-Verification  
- https://ercan.cloud/google-qr-phone-verification-gdpr/ （描述 QR 墙无 skip）  
- Google 社区帖：扫码 + SMS 体验（support.google.com accounts threads）

## 结论

网上**没有**可复现的「改一包就过扫码」方案。  
能写进协议的只有：

1. **risk 降到不进 mophone**（IP/会话/指纹/入口）  
2. **进了就走真机 QR 或 SMS 完成**  
3. **换移动端入口**（需另逆向，不是当前 lifecycle Web skip）  
