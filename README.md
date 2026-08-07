# OpenCodeGO 管理器

OpenCode Go 账号额度管理器，基于 Electron 构建的桌面应用。它可以集中管理多个 OpenCode 账号，完成登录、会话导入、额度刷新和 API Key 管理，方便快速查看各账号的使用状态。

## 功能

- 支持 Google 和 GitHub 账号登录
- 支持导入 OpenCode `auth` Cookie
- 支持从测试账号文件批量导入账号
- 查看账号状态、余额、邀请奖励以及 5 小时、周、月额度
- 一键刷新单个或全部账号数据
- 查看和复制账号 API Key
- 使用账号会话打开 OpenCode 页面
- 账号数据保存在本地，不依赖远程数据库

## 快速开始

```bash
npm install
npm start
```

运行测试：

```bash
npm test
```

构建 Windows 安装包：

```bash
npm run dist
```

## 项目结构

```text
src/       Electron 主进程、登录流程和数据管理
renderer/  应用界面
test/      自动化测试
scripts/   辅助脚本
```

> 账号、密码、Cookie 和 API Key 属于敏感信息，请勿提交到公开仓库。项目已默认忽略本地账号数据文件。

## 友情链接

- [Linux.do](https://linux.do/) —— 一个友好的开发者社区
