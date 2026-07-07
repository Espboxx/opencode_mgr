// 验证纯 HTTP + $R 解析（无 puppeteer）抓 account2 数据
import { parseResources, mapDashboard } from '../src/opencodeClient.js';
import { readFileSync } from 'node:fs';

const a = JSON.parse(readFileSync('accounts.json', 'utf8'));
const r = a.find(x => x.email.includes('fiyaz'));
const authCookie = r.session.authCookie;
const wid = r.workspaceId;
const headers = { cookie: `auth=${authCookie}; oc_locale=zh`, 'user-agent': 'Mozilla/5.0' };

// 从 HTML 抽 $R script，用 Function 跑，捕获 resolver 调用的 value
function parseHtmlResources(html) {
  const m = html.match(/<script>(self\.\$R[\s\S]*?)<\/script>/);
  if (!m) return {};
  let script = m[1];
  const $R = [];
  // _$HY.r[key] = {p,s,f,v}; resolver (r,d)=>{r.s(d),r.p.s=1,r.p.v=d} 把 value 存进 .v
  // 我们拦截：resolver 被调用时第2参 d 是 value，但 resolver 不知道 key。
  // 方案：proxy _$HY.r，set 时记 lastKey；patch resolver 把 d 存进 _$HY.r[lastKey].__v
  let lastKey = null;
  const rObj = {};
  const _$HY = {
    r: new Proxy({}, {
      set(t, k, v) { lastKey = k; t[k] = v; return true; },
      get(t, k) { return t[k]; },
    }),
    events: [], completed: { add() {} },
  };
  // patch resolver: (r,d)=>{r.s(d),r.p.s=1,r.p.v=d} => 存 __v
  script = script.replace(
    /\(r,d\)=>\{r\.s\(d\),r\.p\.s=1,r\.p\.v=d\}/g,
    '(r,d)=>{try{if(d!==undefined&&typeof d!=="function"&&lastKey){rObj[lastKey]=d;}}catch(e){}r.s(d),r.p.s=1,r.p.v=d}'
  );
  // rObj 在 Function 作用域需可见——注入
  try {
    new Function('$R', '_$HY', 'rObj', script)($R, _$HY, rObj);
  } catch (e) { /* 部分资源引用未定义 $R[n]，忽略 */ }
  return rObj;
}

for (const page of ['go', 'keys']) {
  const url = `https://opencode.ai/workspace/${wid}/${page}`;
  const res = await fetch(url, { headers, redirect: 'manual' });
  const html = await res.text();
  const vals = parseHtmlResources(html);
  console.log(`\n=== ${page} (HTTP ${res.status}) — 解析到 ${Object.keys(vals).length} 资源 ===`);
  for (const [k, v] of Object.entries(vals)) {
    const t = Array.isArray(v) ? 'array' : typeof v;
    const peek = Array.isArray(v) ? (v[0] && Object.keys(v[0]).slice(0,4).join(',')) : (v && typeof v === 'object' ? Object.keys(v).slice(0,6).join(',') : String(v).slice(0,40));
    console.log(`  ${t}: ${peek}`);
  }
  const raw = parseResources(vals);
  console.log('  parsed:', { email: raw.email, hasGo: !!raw.goLimits, bal: raw.balance, keys: raw.keys.length });
}
