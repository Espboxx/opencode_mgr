// 子进程抓单账号数据。main spawn 此脚本（保留子进程隔离，虽纯 HTTP 不致 hang，但隔离异常更稳）。
// 纯 HTTP 路径：GET /go + /keys，提取 SSR 字面量。~400ms（vs puppeteer 24s）。
// 用法: node scripts/fetch-one.mjs <authCookie> <workspaceId>
// 输出: 一行 JSON（{ok, workspaceId, dashboard}）到 stdout；失败 {ok:false, error}
import { fetchDashboardHttp, getWorkspaceIdHttp } from '../src/opencodeClient.js';

const [authCookie, workspaceIdArg] = process.argv.slice(2);
if (!authCookie) { console.log(JSON.stringify({ ok: false, error: 'missing authCookie' })); process.exit(1); }

try {
  let wid = workspaceIdArg;
  if (!wid) wid = await getWorkspaceIdHttp(authCookie);
  const d = await fetchDashboardHttp(authCookie, wid);
  // 检测 session 失效：wid 空，或 dashboard 关键字段全 null（cookie 被服务端吊销但 timestamp 未过期）
  const authDead = wid == null || (d.email === null && d.limits.fiveHour === null && d.balance === null);
  if (authDead) {
    console.log(JSON.stringify({ ok: false, error: 'session expired or invalid' }));
  } else {
    console.log(JSON.stringify({ ok: true, workspaceId: wid, dashboard: d }));
  }
} catch (e) {
  console.log(JSON.stringify({ ok: false, error: e.message }));
}
