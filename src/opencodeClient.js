/**
 * 解析 _$HY.r 资源对象，按 value 结构归类。
 * @param {Record<string,{v:any}>} hydr
 */
export function parseResources(hydr) {
  const out = { email:null, workspaces:[], goLimits:null, billing:null, keys:[], session:null };
  for (const key of Object.keys(hydr)) {
    const entry = hydr[key];
    const v = entry && entry.v !== undefined ? entry.v : entry;
    if (typeof v === 'string' && out.email === null) { out.email = v; continue; }
    if (Array.isArray(v)) {
      if (v.length && v[0] && 'id' in v[0] && 'name' in v[0] && 'slug' in v[0]) { out.workspaces = v; continue; }
      if (v.length && v[0] && 'key' in v[0] && 'keyDisplay' in v[0]) { out.keys = v; continue; }
      continue;
    }
    if (v && typeof v === 'object') {
      if ('rollingUsage' in v && 'weeklyUsage' in v) { out.goLimits = v; continue; }
      // billing.get 对象：含 customerID + balance + subscription/lite 信号。
      // lite!=null (空对象 {}) 表示有 Go 订阅；null 表示无订阅。
      if ('customerID' in v && 'balance' in v && 'lite' in v) { out.billing = v; continue; }
      if ('isAdmin' in v && 'isBeta' in v) { out.session = v; continue; }
    }
  }
  return out;
}

export function mapDashboard(raw) {
  const g = raw.goLimits;
  const b = raw.billing;
  const lim = (u) => u ? { usedPercent: u.usagePercent ?? null, resetInSec: u.resetInSec ?? null, status: u.status ?? null } : null;
  return {
    email: raw.email ?? null,
    balance: b ? b.balance ?? null : null,
    // 权威订阅信号：billing.lite 为对象(可能空 {})表示有 Go 订阅；null 表示无订阅
    subscribed: b ? b.lite != null : false,
    limits: {
      fiveHour: lim(g && g.rollingUsage),
      week: lim(g && g.weeklyUsage),
      month: lim(g && g.monthlyUsage),
    },
    keys: (raw.keys || []).map(k => ({
      id: k.id ?? null, name: k.name ?? null, keyDisplay: k.keyDisplay ?? null,
      key: k.key ?? null, timeUsed: k.timeUsed ?? null, email: k.email ?? null,
    })),
  };
}

export async function fetchDashboard(authCookie, workspaceId, { page } = {}) {
  if (!page) throw new Error('fetchDashboard 需注入 puppeteer page');
  const goUrl = `https://opencode.ai/workspace/${workspaceId}/go`;
  await page.goto(goUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await waitForHydration(page, (vals) => vals.some((v) => v && typeof v === 'object' && 'rollingUsage' in v));
  const values = collectResources(page);
  const raw = parseResources(await values);

  const keysUrl = `https://opencode.ai/workspace/${workspaceId}/keys`;
  await page.goto(keysUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await waitForHydration(page, (vals) => vals.some((v) => Array.isArray(v) && v.length && v[0] && 'keyDisplay' in v[0]), 8000);
  const values2 = await collectResources(page);
  const raw2 = parseResources(await values2);
  if (raw2.keys.length) raw.keys = raw2.keys;

  return mapDashboard(raw);
}

// 收集 _$HY.r 的所有 value（带超时保护）
async function collectResources(page) {
  return page.evaluate(() => {
    const r = (window._$HY && window._$HY.r) || {};
    const out = {};
    for (const k of Object.keys(r)) out[k] = r[k];
    return out;
  });
}

// 轮询等待 hydration 产出满足 predicate 的资源；不依赖 networkidle2（避免长连接永不 idle 卡死）
async function waitForHydration(page, predicate, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const vals = await page.evaluate(() => {
      const r = (window._$HY && window._$HY.r) || {};
      return Object.values(r).map((e) => (e && e.v !== undefined ? e.v : e));
    }).catch(() => []);
    if (predicate(vals)) return;
    await new Promise((r) => setTimeout(r, 300));
  }
}

export async function getWorkspaceId(authCookie, { page } = {}) {
  if (!page) throw new Error('getWorkspaceId 需注入 puppeteer page');
  await page.goto('https://opencode.ai/auth', { waitUntil: 'domcontentloaded', timeout: 60000 });
  // /auth 302 跳 /workspace/<id>；等 URL 变化
  const start = Date.now();
  while (Date.now() - start < 10000) {
    const m = page.url().match(/\/workspace\/([^/?#]+)/);
    if (m) return m[1];
    await new Promise((r) => setTimeout(r, 300));
  }
  return null;
}
