/**
 * 解析 _$HY.r 资源对象，按 value 结构归类。
 * @param {Record<string,{v:any}>} hydr
 */
export function parseResources(hydr) {
  const out = { email:null, workspaces:[], goLimits:null, balance:null, keys:[], session:null };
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
      if ('customerID' in v && 'balance' in v) { out.balance = v.balance; continue; }
      if ('isAdmin' in v && 'isBeta' in v) { out.session = v; continue; }
    }
  }
  return out;
}

export function mapDashboard(raw) {
  const g = raw.goLimits;
  const lim = (u) => u ? { usedPercent: u.usagePercent ?? null, resetInSec: u.resetInSec ?? null, status: u.status ?? null } : null;
  return {
    email: raw.email ?? null,
    balance: raw.balance ?? null,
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
  await page.goto(goUrl, { waitUntil: 'networkidle2', timeout: 60000 });
  await new Promise(r => setTimeout(r, 1500));
  const values = await page.evaluate(() => {
    const r = (window._$HY && window._$HY.r) || {};
    const out = {};
    for (const k of Object.keys(r)) out[k] = r[k];
    return out;
  });
  const raw = parseResources(values);

  const keysUrl = `https://opencode.ai/workspace/${workspaceId}/keys`;
  await page.goto(keysUrl, { waitUntil: 'networkidle2', timeout: 60000 });
  await new Promise(r => setTimeout(r, 1500));
  const values2 = await page.evaluate(() => {
    const r = (window._$HY && window._$HY.r) || {};
    const out = {};
    for (const k of Object.keys(r)) out[k] = r[k];
    return out;
  });
  const raw2 = parseResources(values2);
  if (raw2.keys.length) raw.keys = raw2.keys;

  return mapDashboard(raw);
}

export async function getWorkspaceId(authCookie, { page } = {}) {
  if (!page) throw new Error('getWorkspaceId 需注入 puppeteer page');
  await page.goto('https://opencode.ai/auth', { waitUntil: 'networkidle2', timeout: 60000 });
  const m = page.url().match(/\/workspace\/([^/?#]+)/);
  return m ? m[1] : null;
}
