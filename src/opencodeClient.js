/**
 * 解析 _$HY.r 资源对象，按 value 结构归类。
 * @param {Record<string,{v:any}>} hydr
 */
export function parseResources(hydr) {
  const out = {
    email: null,
    workspaces: [],
    goLimits: null,
    billing: null,
    keys: [],
    session: null,
    referral: null,
  };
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
      if ('referralCode' in v && Array.isArray(v.rewards)) { out.referral = v; continue; }
    }
  }
  return out;
}

function mapReferral(raw) {
  const rewards = Array.isArray(raw?.rewards)
    ? raw.rewards.map((reward) => ({
        id: reward.id ?? null,
        source: reward.source ?? null,
        status: reward.status ?? null,
        email: reward.email ?? null,
        amount: reward.amount ?? null,
        timeCreated:
          reward.timeCreated instanceof Date
            ? reward.timeCreated.toISOString()
            : reward.timeCreated ?? null,
        timeApplied:
          reward.timeApplied instanceof Date
            ? reward.timeApplied.toISOString()
            : reward.timeApplied ?? null,
      }))
    : [];
  const available = rewards.filter((reward) => reward.status === 'available');
  return {
    code: raw?.referralCode ?? null,
    rewardAmount: raw?.rewardAmount ?? null,
    hasReferral:
      raw?.hasReferral != null
        ? Boolean(raw.hasReferral)
        : raw?.hasActiveGo != null
          ? Boolean(raw.hasActiveGo)
          : null,
    rewards,
    availableCount: available.length,
    availableAmount: available.reduce(
      (sum, reward) => sum + (Number(reward.amount) || 0),
      0
    ),
  };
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
    referral: mapReferral(raw.referral),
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

// ===== 纯 HTTP 路径（不依赖 puppeteer，单账号 ~400ms） =====
// opencode.ai 数据在 SSR HTML 的 _$HY.r 字面量里，纯 GET + 提取即可，无需浏览器 hydrate。
// 详见 memory opencode-ssr-data-extraction。

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.0.0 Safari/537.36';

function cookieHeader(authCookie) {
  return `oc_locale=zh; auth=${authCookie}`;
}

// JS 字面量值 → JS 值（!0/!1/null/数字/字符串/$R[n] 引用）
function litVal(s) {
  s = s.trim();
  if (s === '!0' || s === 'true') return true;
  if (s === '!1' || s === 'false') return false;
  if (s === 'null') return null;
  if (/^-?\d+$/.test(s)) return +s;
  if (s.startsWith('"') || s.startsWith("'")) return s.slice(1, -1);
  if (s.startsWith('$R[')) return {}; // 引用对象，非 null 即视为有值（订阅判定用）
  return s;
}

// 从 goLimits 块提取三个 usage 对象。
// goLimits 对象 = rollingUsage:...,weeklyUsage:...,monthlyUsage:... 三连块。
// 必须限定在此块内提取，否则 monthlyUsage: 会撞到 billing 对象的 monthlyUsage:null。
function extractLimits(html) {
  // rollingUsage: 后跟 $R[n]={...} 或 null；抓到 monthlyUsage 对象的 } 结束
  // 整块正则：rollingUsage: 到 monthlyUsage 的 } （最短匹配，不含 billing）
  const blockM = html.match(/rollingUsage:(?:\$R\[\d+\]=)?(\{[^}]*\}|null),weeklyUsage:(?:\$R\[\d+\]=)?(\{[^}]*\}|null),monthlyUsage:(?:\$R\[\d+\]=)?(\{[^}]*\}|null)/);
  if (!blockM) return { fiveHour: null, week: null, month: null };
  const parse = (s) => {
    if (!s || s === 'null') return null;
    const sm = s.match(/status:"([^"]*)"/);
    const rm = s.match(/resetInSec:(\d+)/);
    const um = s.match(/usagePercent:(\d+)/);
    // 输出 usedPercent 对齐 mapDashboard（puppeteer 路径）与 UI（fmtLimit 读 usedPercent）
    return {
      status: sm ? sm[1] : null,
      resetInSec: rm ? +rm[1] : null,
      usedPercent: um ? +um[1] : null,
    };
  };
  return { fiveHour: parse(blockM[1]), week: parse(blockM[2]), month: parse(blockM[3]) };
}

/**
 * 从 /go SSR HTML 提取 go.referral.get 邀请奖励。
 * amount 单位与 billing.balance 一致（美分）。
 * status: available | applied | pending
 */
export function extractReferral(html) {
  const text = String(html || '');
  const codeM = text.match(/referralCode:"([^"]*)"/);
  const amountM = text.match(/rewardAmount:(\d+)/);
  const hasM = text.match(/hasReferral:(!0|!1|true|false)/);
  const rewards = [];
  const rewardRe =
    /\{id:"([^"]+)",source:"(inviter|invitee)",status:"(available|applied|pending)",email:"([^"]*)",amount:(\d+),timeCreated:(?:\$R\[\d+\]=)?new Date\("([^"]+)"\),timeApplied:(null|(?:\$R\[\d+\]=)?new Date\("([^"]+)"\))\}/g;
  let match;
  while ((match = rewardRe.exec(text)) !== null) {
    rewards.push({
      id: match[1],
      source: match[2],
      status: match[3],
      email: match[4],
      amount: Number(match[5]),
      timeCreated: match[6],
      timeApplied: match[7] === 'null' ? null : match[8] || null,
    });
  }
  return mapReferral({
    referralCode: codeM?.[1] ?? null,
    rewardAmount: amountM ? Number(amountM[1]) : null,
    hasReferral:
      hasM?.[1] === '!0' || hasM?.[1] === 'true'
        ? true
        : hasM?.[1] === '!1' || hasM?.[1] === 'false'
          ? false
          : null,
    rewards,
  });
}

function extractDashboardRaw(goHtml, keysHtml) {
  const emailM = goHtml.match(/\$R\[\d+\]\([^,]+,"([a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,})"/i);
  const balanceM = goHtml.match(/balance:(\d+)/);
  // lite: 后跟 $R[n]={}（订阅）或 null（无订阅）
  const liteM = goHtml.match(/lite:([^,]*),/);
  const lite = liteM ? litVal(liteM[1]) : null;
  const keys = [];
  // key 对象：id:"key_..."...name:"..."...key:"sk-..."...keyDisplay:"sk-..."
  const keyRe = /id:"(key_[^"]+)"[^}]*?name:"([^"]*)"[^}]*?key:"(sk-[^"]+)"[^}]*?keyDisplay:"(sk-[^"]+?)"/g;
  let km;
  while ((km = keyRe.exec(keysHtml)) !== null) {
    keys.push({ id: km[1], name: km[2], key: km[3], keyDisplay: km[4], timeUsed: null, email: emailM?.[1] ?? null });
  }
  return {
    email: emailM?.[1] ?? null,
    balance: balanceM ? +balanceM[1] : null,
    subscribed: lite != null,
    limits: extractLimits(goHtml),
    keys,
    referral: extractReferral(goHtml),
  };
}

/**
 * 纯 HTTP 取 dashboard（/go + /keys 并行 GET，提取 SSR 字面量）。
 * 不依赖 puppeteer。返回 mapDashboard 兼容的 DashboardData。
 */
export async function fetchDashboardHttp(authCookie, workspaceId, opts = {}) {
  if (!workspaceId) throw new Error('fetchDashboardHttp 需 workspaceId');
  const hdr = { cookie: cookieHeader(authCookie), 'user-agent': UA, accept: 'text/html' };
  const [goR, keysR] = await Promise.all([
    fetch(`https://opencode.ai/workspace/${workspaceId}/go`, {
      headers: hdr,
      signal: opts.signal,
    }),
    fetch(`https://opencode.ai/workspace/${workspaceId}/keys`, {
      headers: hdr,
      signal: opts.signal,
    }),
  ]);
  if (!goR.ok) throw new Error(`HTTP ${goR.status} on /go`);
  const [goHtml, keysHtml] = await Promise.all([goR.text(), keysR.ok ? keysR.text() : Promise.resolve('')]);
  return extractDashboardRaw(goHtml, keysHtml);
}

/**
 * 纯 HTTP 取 workspaceId（/auth 302 → /workspace/<id>，fetch follow redirect）。
 */
export async function getWorkspaceIdHttp(authCookie, opts = {}) {
  const r = await fetch('https://opencode.ai/auth', {
    headers: { cookie: cookieHeader(authCookie), 'user-agent': UA },
    redirect: 'follow',
    signal: opts.signal,
  });
  const m = r.url.match(/\/workspace\/([^/?#]+)/);
  return m ? m[1] : null;
}

/**
 * SolidStart seroval JSON 编码（字符串参数数组）。
 * 实抓浏览器：数组节点需含 l=length，features f=31。
 */
export function encodeSolidServerArgs(args) {
  const list = Array.from(args || [], (value) => String(value));
  return {
    t: {
      t: 9,
      i: 0,
      l: list.length,
      a: list.map((s) => ({ t: 1, s })),
      o: 0,
    },
    f: 31,
    m: [],
  };
}

/** go.referral.reward.apply 的 SolidStart hash；部署变更时会自动从 /go 资源重探。 */
let cachedReferralApplyServerId =
  'f386778c1b78eade3e6acff87c9284e02fcd86826463c080526143c4fe8fff23';

export function getCachedReferralApplyServerId() {
  return cachedReferralApplyServerId;
}

export async function resolveReferralApplyServerId(
  authCookie,
  workspaceId,
  opts = {}
) {
  if (cachedReferralApplyServerId && !opts.force) {
    return cachedReferralApplyServerId;
  }
  const goR = await fetch(`https://opencode.ai/workspace/${workspaceId}/go`, {
    headers: {
      cookie: cookieHeader(authCookie),
      'user-agent': UA,
      accept: 'text/html',
    },
    signal: opts.signal,
  });
  if (!goR.ok) throw new Error(`HTTP ${goR.status} on /go（解析 apply id）`);
  const html = await goR.text();
  const assets = [
    ...new Set(
      [...html.matchAll(/\/_build\/assets\/[^"' )]+/g)].map((m) => m[0])
    ),
  ].filter((path) => path.endsWith('.js'));
  for (const path of assets) {
    const text = await (
      await fetch(`https://opencode.ai${path}`, { signal: opts.signal })
    ).text();
    const m = text.match(
      /createServerReference\("([a-f0-9]{64})"\)[\s\S]{0,120}?go\.referral\.reward\.apply/
    );
    if (m) {
      cachedReferralApplyServerId = m[1];
      return cachedReferralApplyServerId;
    }
  }
  throw new Error('未能从 /go 资源解析 go.referral.reward.apply');
}

/**
 * 使用一笔可用邀请奖励（抵扣 Go 用量，不是充余额）。
 * @returns {Promise<{amount:number|null, referralId:string}>}
 */
export async function applyReferralRewardHttp(
  authCookie,
  workspaceId,
  referralId,
  opts = {}
) {
  if (!workspaceId) throw new Error('applyReferralRewardHttp 需 workspaceId');
  if (!referralId) throw new Error('applyReferralRewardHttp 需 referralId');

  const tryApply = async (serverId) => {
    const res = await fetch('https://opencode.ai/_server', {
      method: 'POST',
      headers: {
        cookie: cookieHeader(authCookie),
        'user-agent': UA,
        origin: 'https://opencode.ai',
        referer: `https://opencode.ai/workspace/${workspaceId}/go`,
        accept: '*/*',
        'content-type': 'application/json',
        'x-server-id': serverId,
        'x-server-instance': `server-fn:mgr-${Date.now().toString(36)}`,
        'x-single-flight': 'true',
      },
      body: JSON.stringify(
        encodeSolidServerArgs([workspaceId, referralId])
      ),
      signal: opts.signal,
      redirect: 'manual',
    });
    const text = await res.text();
    const err = res.headers.get('x-error');
    return { res, text, err };
  };

  let serverId =
    opts.serverId ||
    (await resolveReferralApplyServerId(authCookie, workspaceId, opts));
  let result = await tryApply(serverId);
  if (
    result.res.status === 404 ||
    /Server function not found/i.test(result.text || '')
  ) {
    serverId = await resolveReferralApplyServerId(authCookie, workspaceId, {
      ...opts,
      force: true,
    });
    result = await tryApply(serverId);
  }

  if (result.err) {
    throw new Error(`使用邀请奖励失败：${result.err}`);
  }
  if (!result.res.ok && result.res.status !== 200) {
    throw new Error(`使用邀请奖励失败：HTTP ${result.res.status}`);
  }
  const amountM = result.text.match(/amount:(\d+)/);
  const revalidate = result.res.headers.get('x-revalidate') || '';
  if (!amountM && !/go\.referral/.test(revalidate)) {
    throw new Error(
      `使用邀请奖励未确认成功：${result.text.slice(0, 180) || `HTTP ${result.res.status}`}`
    );
  }
  return {
    amount: amountM ? Number(amountM[1]) : null,
    referralId,
  };
}

/**
 * 使用账号下全部 available 邀请奖励。
 * @returns {Promise<{applied:number, totalAmount:number, results:object[]}>}
 */
export async function applyAvailableReferralRewardsHttp(
  authCookie,
  workspaceId,
  opts = {}
) {
  const dashboard =
    opts.dashboard ||
    (await fetchDashboardHttp(authCookie, workspaceId, opts));
  const available = (dashboard.referral?.rewards || []).filter(
    (reward) => reward.status === 'available' && reward.id
  );
  const results = [];
  let totalAmount = 0;
  for (const reward of available) {
    const applied = await applyReferralRewardHttp(
      authCookie,
      workspaceId,
      reward.id,
      opts
    );
    totalAmount += Number(applied.amount || reward.amount || 0);
    results.push(applied);
  }
  return {
    applied: results.length,
    totalAmount,
    results,
  };
}
