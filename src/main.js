import { app, BrowserWindow, clipboard, ipcMain, session } from 'electron';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
  getCopyableKey,
  inferAuthCookieExpiresAt,
  isExpired,
  loadSessions,
  newRecordId,
  parseAuthCookieInput,
  saveSessions,
  toPublicRecord,
} from './sessionStore.js';
import { loginAccount } from './puppeteerLogin.js';
import {
  applyAvailableReferralRewardsHttp,
  fetchDashboardHttp,
  getWorkspaceIdHttp,
} from './opencodeClient.js';
import { mapPool } from './processUtil.js';
import {
  parseAccounts,
  parseAccountLines,
  parseGithubAccountLines,
} from './accountParser.js';
import { readFileSync, existsSync } from 'node:fs';
import { resolveLoginSession } from './loginSession.js';

// Electron GUI: Google purecalc/zero or GitHub pure HTTP. No Chromium mint.
if (!process.env.OPENCODE_LOGIN_MODE) {
  process.env.OPENCODE_LOGIN_MODE = 'purecalc';
}
// Reject legacy pure/chrome mode if user still has it in env
{
  const m = (process.env.OPENCODE_LOGIN_MODE || '').toLowerCase();
  if (m === 'pure' || m === 'browser' || m === 'manual' || m === 'chrome') {
    process.env.OPENCODE_LOGIN_MODE = 'purecalc';
  }
}
if (!process.env.OPENCODE_MINT_ENGINE) {
  process.env.OPENCODE_MINT_ENGINE = 'purecalc';
}
// No Chromium fallback path remains.
process.env.OPENCODE_LOGIN_NO_FALLBACK = '1';
delete process.env.OPENCODE_LOGIN_FALLBACK;

// ── Login defaults (product purecalc LIVE 2026-07-17) ──
// Research path: single snap @100, COLLECT=300, MULTI=0, ST0_MS=1 → dual bothFull
// + mint-MI ≥80% stable. Do NOT force MULTI=1 / long COLLECT (layout thrash).
// OPENCODE_MINT_FAST=1 restores sub-second single-try path.
const _fast =
  process.env.OPENCODE_MINT_FAST === '1' ||
  process.env.OPENCODE_MINT_FAST === 'true';
if (process.env.OPENCODE_MINT_TL_TRIES === undefined) {
  // First-try TL often high under product knobs; serial path is wall-optimal.
  // Retry budget for residual uicd (not parallel multi-OAuth thrash).
  process.env.OPENCODE_MINT_TL_TRIES = _fast ? '1' : '4';
}
// LIVE hop A/B: PARALLEL=1 vs 2 vs 3 same ~10.5s wall (first-try TL path).
// Serial default avoids N× OAuth bandwidth; opt-in OPENCODE_MINT_PARALLEL>1.
if (process.env.OPENCODE_MINT_PARALLEL === undefined) {
  process.env.OPENCODE_MINT_PARALLEL = '1';
}
// Single-snap product: 1 MI cand is enough (ranked primary is the seal).
if (process.env.OPENCODE_MI_CANDIDATES === undefined) {
  process.env.OPENCODE_MI_CANDIDATES = '1';
}
// Product framing band. LIVE 2026-07-17: s100/c300 n5 TL=5/5, mint~240ms
// (s150/c550 same TL, mint often ~1.1s). Prefer tighter snap for wall clock.
if (process.env.OPENCODE_MINT_SNAP_OFFSETS === undefined) {
  process.env.OPENCODE_MINT_SNAP_OFFSETS = '100';
}
if (process.env.BOTGUARD_COLLECT_MS === undefined) {
  process.env.BOTGUARD_COLLECT_MS = '300';
}
if (process.env.OPENCODE_MINT_SNAP_AFTER_15_MS === undefined) {
  process.env.OPENCODE_MINT_SNAP_AFTER_15_MS = '60';
}
// Multi-snap thrash kills layout (product default OFF). Opt-in research only.
if (process.env.OPENCODE_MINT_MULTI === undefined) {
  process.env.OPENCODE_MINT_MULTI = '0';
}
if (process.env.OPENCODE_MINT_ALL_CANDIDATES === undefined) {
  process.env.OPENCODE_MINT_ALL_CANDIDATES = '0';
}
if (process.env.OPENCODE_MINT_FIRST_SNAP_ONLY === undefined) {
  process.env.OPENCODE_MINT_FIRST_SNAP_ONLY = '1';
}
if (process.env.OPENCODE_MINT_COLLECT_PAD === undefined) {
  process.env.OPENCODE_MINT_COLLECT_PAD = '1';
}
if (process.env.OPENCODE_MINT_TIMER_PAD === undefined) {
  process.env.OPENCODE_MINT_TIMER_PAD = '0';
}
// setTimeout.0→1 (chrome st0×0); ST0_RIC kills fullGate — keep off.
if (process.env.OPENCODE_ST0_MS === undefined) {
  process.env.OPENCODE_ST0_MS = '1';
}
if (process.env.OPENCODE_ST0_RIC === undefined) {
  process.env.OPENCODE_ST0_RIC = '0';
}
if (process.env.OPENCODE_BSC_LOAD_MS === undefined) {
  process.env.OPENCODE_BSC_LOAD_MS = '80';
}
// Minimal shell default (LIVE n20 TL=20/20, mean mint ~270ms). Full 1.2MB
// identifier HTML is research opt-in only (OPENCODE_MINT_FULL_HTML=1).
if (process.env.OPENCODE_MINT_FULL_HTML === undefined) {
  process.env.OPENCODE_MINT_FULL_HTML = '0';
}
if (process.env.OPENCODE_PURECALC_POST_EXPAND === undefined) {
  process.env.OPENCODE_PURECALC_POST_EXPAND = '0'; // post-mint XOR kills TL
}
// In-VM afterR52 PRNG pad hits length metrics but usually invalidates seal content.
// Chrome cold TL can be compact (afterR52~1100, prev~43, body~30). Prefer real seal.
if (process.env.OPENCODE_PURECALC_INVM === undefined) {
  process.env.OPENCODE_PURECALC_INVM = '0';
}
// Password-page second BotGuard mint: off by default (identifier TL token for B4).
// Opt-in OPENCODE_MINT_PWD_RETOKEN=1 if B4 rejects without pwd-view token.
if (process.env.OPENCODE_MINT_PWD_RETOKEN === undefined) {
  process.env.OPENCODE_MINT_PWD_RETOKEN = '0';
}
// Skip 1.2MB password HTML: B4 works with identifier wiz + pwd referer (LIVE n3).
// Opt-out OPENCODE_SKIP_PWD_PAGE=0.
if (process.env.OPENCODE_SKIP_PWD_PAGE === undefined) {
  process.env.OPENCODE_SKIP_PWD_PAGE = '1';
}

const __dirname = dirname(fileURLToPath(import.meta.url));
const SESSIONS_FILE = join(__dirname, '..', 'accounts.json');
const ACCOUNTS_TXT = join(__dirname, '..', '测试账号.txt');
/** 全部刷新时的并发上限：纯 HTTP 约 400ms/账号，3 路兼顾速度与对端压力 */
const REFRESH_CONCURRENCY = 3;
/** 协议登录并发：purecalc 无 Chromium；批量导入默认 3 路（设 OPENCODE_LOGIN_CONCURRENCY） */
const LOGIN_CONCURRENCY = Math.max(
  1,
  Number(process.env.OPENCODE_LOGIN_CONCURRENCY || 3)
);
/** Cached-session validation stays bounded so the fast path remains seconds-level. */
const sessionReuseTimeout = Number(
  process.env.OPENCODE_SESSION_REUSE_TIMEOUT_MS || 2500
);
const SESSION_REUSE_TIMEOUT_MS = Number.isFinite(sessionReuseTimeout)
  ? Math.max(500, sessionReuseTimeout)
  : 2500;

let records = []; // AccountRecord[]
let isRefreshing = false;
let isLoggingIn = false;

function normalizeLoginProvider(value) {
  const raw = String(value || 'google').trim().toLowerCase();
  if (raw === 'github' || raw === 'gh') return 'github';
  if (raw === 'google') return 'google';
  if (raw === 'cookie' || raw === 'cookie-import') return 'cookie';
  return raw;
}

function resolveDefaultProvider() {
  const raw = String(
    process.env.OPENCODE_LOGIN_PROVIDER ||
      (String(process.env.OPENCODE_LOGIN_MODE || '').toLowerCase() === 'github'
        ? 'github'
        : 'google')
  );
  return normalizeLoginProvider(raw);
}

/** Active Google protocol mode shown in GUI. purecalc | zero */
function resolveLoginMode() {
  const raw = (process.env.OPENCODE_LOGIN_MODE || 'purecalc').toLowerCase();
  if (raw === 'zero' || raw === 'zero-browser') return 'zero';
  return 'purecalc';
}

function loginModeLabel(mode = resolveLoginMode()) {
  if (mode === 'github') return 'github（动态表单 + OAuth · 纯 HTTP）';
  if (mode === 'cookie') return 'cookie（仅会话复用）';
  if (mode === 'zero') return 'zero（jsdom compact，无浏览器进程）';
  if (mode !== 'purecalc') return `${mode}（未知 provider）`;
  return 'purecalc（shell mint · s100/c300 · 无 Chromium）';
}

function getLoginConfig() {
  const mode = resolveLoginMode();
  return {
    mode,
    provider: resolveDefaultProvider(),
    label: loginModeLabel(mode),
    githubEnabled: true,
    githubLabel: loginModeLabel('github'),
    fallback: false,
    accountsTxt: ACCOUNTS_TXT,
    accountsTxtExists: existsSync(ACCOUNTS_TXT),
    // product mint knobs (read-only for UI / debug)
    knobs: {
      SNAP: process.env.OPENCODE_MINT_SNAP_OFFSETS || '100',
      COLLECT: process.env.BOTGUARD_COLLECT_MS || '300',
      MULTI: process.env.OPENCODE_MINT_MULTI || '0',
      ST0_MS: process.env.OPENCODE_ST0_MS || '1',
      TIMER_PAD: process.env.OPENCODE_MINT_TIMER_PAD || '0',
      COLLECT_PAD: process.env.OPENCODE_MINT_COLLECT_PAD || '1',
      FULL_HTML: process.env.OPENCODE_MINT_FULL_HTML || '0',
      TL_TRIES: process.env.OPENCODE_MINT_TL_TRIES || '4',
      PARALLEL: process.env.OPENCODE_MINT_PARALLEL || '1',
      MI_CANDS: process.env.OPENCODE_MI_CANDIDATES || '1',
    },
  };
}

function providerForRecord(record) {
  if (record?.provider) return normalizeLoginProvider(record.provider);
  if (record?.loginMode === 'cookie-import') return 'cookie';
  return 'google';
}

function loginForRecord(record) {
  return String(record?.login || record?.email || '').trim();
}

function pushStatus(text) {
  win()?.webContents.send('status', String(text || ''));
}

function loadAll() {
  records = loadSessions(SESSIONS_FILE);
}

function persist() {
  saveSessions(SESSIONS_FILE, records);
}

function win() {
  return BrowserWindow.getAllWindows()[0];
}

function publicList() {
  return records.map(toPublicRecord);
}

function push(record) {
  win()?.webContents.send('update', toPublicRecord(record));
}

function pushAll() {
  win()?.webContents.send('update-all', publicList());
}

/**
 * 纯 HTTP 抓取单账号（主进程内，~400ms）。
 * 自动重试 1 次：瞬时失败重试；session 失效不重试。
 */
async function fetchOneHttp(authCookie, workspaceId, opts = {}) {
  const run = async () => {
    try {
      const signal =
        opts.timeoutMs &&
        typeof AbortSignal !== 'undefined' &&
        typeof AbortSignal.timeout === 'function'
          ? AbortSignal.timeout(opts.timeoutMs)
          : undefined;
      let wid = workspaceId || null;
      if (!wid) wid = await getWorkspaceIdHttp(authCookie, { signal });
      const dashboard = await fetchDashboardHttp(authCookie, wid, { signal });
      const authDead =
        wid == null ||
        (dashboard.email === null &&
          dashboard.limits.fiveHour === null &&
          dashboard.balance === null);
      if (authDead) {
        return {
          ok: false,
          kind: 'auth',
          error: 'session expired or invalid',
        };
      }
      return { ok: true, workspaceId: wid, dashboard };
    } catch (e) {
      return {
        ok: false,
        kind: 'network',
        error: e.message || String(e),
      };
    }
  };

  let res = await run();
  if (!res.ok && res.kind !== 'auth' && opts.retry !== false) {
    res = await run();
    if (!res.ok) res.error = (res.error || '') + '（重试后仍失败）';
  }
  return res;
}

/**
 * 按账号 provider 自动登录。Google 使用 email，GitHub 使用 login/email。
 * @param {object} record
 * @param {{ force?: boolean, otp?: string }} [opts]
 */
async function ensureSession(record, opts = {}) {
  if (!opts.force && record.session && !isExpired(record.session)) {
    return record.session;
  }
  const provider = providerForRecord(record);
  const login = loginForRecord(record);
  if (!['google', 'github'].includes(provider)) {
    throw new Error(`${provider} 账号只有已保存会话，无法重新认证`);
  }
  if (!login || !record.password || /^\(添加中|^\(未知/.test(login)) {
    throw new Error(
      provider === 'github'
        ? 'GitHub 登录需要已保存的 login/email 与 password'
        : 'Google 协议登录需要已保存的 email 与 password'
    );
  }
  const mode = provider === 'github' ? 'github' : resolveLoginMode();
  record.provider = provider;
  if (provider === 'github' && !record.login) record.login = login;
  pushStatus(`登录中 · ${loginModeLabel(mode)} · ${login}`);
  const result = await loginAccount(
    {
      email: record.email || login,
      login: provider === 'github' ? login : undefined,
      password: record.password,
      provider,
      totpSecret: provider === 'github' ? record.totpSecret : undefined,
      emailPassword:
        provider === 'github' ? record.emailPassword : undefined,
    },
    {
      mode,
      provider,
      otp: opts.otp,
      totpSecret: provider === 'github' ? record.totpSecret : undefined,
      emailPassword:
        provider === 'github' ? record.emailPassword : undefined,
      showEmailBrowser:
        process.env.OPENCODE_SHOW_EMAIL_BROWSER === '1' ||
        process.env.OPENCODE_SHOW_EMAIL_BROWSER === 'true',
      mintTlTries: Number(process.env.OPENCODE_MINT_TL_TRIES || 4),
      mintParallel: Number(process.env.OPENCODE_MINT_PARALLEL || 1),
      onProgress: (p) => {
        const par =
          p?.parallel && p.parallel > 1 ? ` ×${p.parallel}` : '';
        if (p?.phase === 'mint') {
          pushStatus(
            `铸 token · ${p.try}/${p.tries}${par} · ${record.email}` +
              (p.afterR52 != null ? ` · afterR52=${p.afterR52}` : '')
          );
        } else if (p?.phase === 'mi') {
          pushStatus(
            `MI613e · ${p.try}/${p.tries}${par}` +
              (p.TL ? ' · TL' : p.uicd ? ' · uicd' : '') +
              ` · ${record.email}`
          );
        } else if (p?.phase === 'github-oauth') {
          pushStatus(`GitHub OAuth · ${login}`);
        } else if (p?.phase === 'github-credentials') {
          pushStatus(`GitHub 验证账号 · ${login}`);
        } else if (p?.phase === 'github-two-factor') {
          pushStatus(`GitHub 二次验证 · ${login}`);
        } else if (p?.phase === 'github-email-otp') {
          pushStatus(`Outlook 读取 GitHub 验证码 · ${login}`);
        } else if (p?.phase === 'github-consent') {
          pushStatus(`GitHub 授权 OpenCode · ${login}`);
        } else if (p?.phase === 'opencode-callback') {
          pushStatus(`OpenCode 回调 · ${login}`);
        }
      },
    }
  );
  const { authCookie, expiresAt, meta } = result;
  record.session = { authCookie, expiresAt };
  record.loginMode = meta?.mode || mode;
  if (meta && typeof meta === 'object') {
    record.lastLoginMeta = {
      mode: meta.mode || mode,
      mintEngine: meta.mintEngine || meta.mode,
      miStatus: meta.miStatus,
      b4Status: meta.b4Status,
      cbStatus: meta.cbStatus,
      ms: meta.ms,
      mintParallel: meta.mintParallel,
      mint: meta.mint
        ? {
            engine: meta.mint.engine,
            len: meta.mint.len,
            try: meta.mint.try,
            afterR52: meta.mint.afterR52,
          }
        : undefined,
    };
  }
  persist();
  return record.session;
}

function applyFetchSuccess(record, res) {
  if (res.workspaceId) record.workspaceId = res.workspaceId;
  record.dashboard = res.dashboard;
  record.lastFetchAt = Date.now();
  record.status = '在线';
  record.lastError = undefined;
  const realEmail = res.dashboard && res.dashboard.email;
  if (
    realEmail &&
    record.email !== realEmail &&
    !/^\(添加中/.test(record.email || '')
  ) {
    record.email = realEmail;
  }
  persist();
}

function applyFetchFailure(record, res) {
  record.status = '在线(数据失败)';
  record.lastError = res?.error || '未知错误';
  persist();
}

async function doFetchOne(record, { announce = true } = {}) {
  if (!record.session) {
    return { ok: false, kind: 'auth', error: 'session missing' };
  }
  if (announce) {
    record.status = '刷新中';
    record.lastError = undefined;
    push(record);
  }
  const res = await fetchOneHttp(
    record.session.authCookie,
    record.workspaceId
  );
  if (res.ok) applyFetchSuccess(record, res);
  else applyFetchFailure(record, res);
  push(record);
  return res;
}

/**
 * 使用账号下全部 available 邀请奖励，然后刷新 dashboard。
 */
async function doApplyInviteRewards(record) {
  if (!record?.session?.authCookie) {
    throw new Error('无有效会话，请先登录/刷新');
  }
  if (!record.workspaceId) {
    record.workspaceId = await getWorkspaceIdHttp(record.session.authCookie);
  }
  if (!record.workspaceId) throw new Error('无法解析 workspaceId');

  const available = (record.dashboard?.referral?.rewards || []).filter(
    (reward) => reward.status === 'available'
  );
  if (!available.length) {
    // 先刷新再看一次
    await doFetchOne(record, { announce: false });
  }
  const latestAvailable = (record.dashboard?.referral?.rewards || []).filter(
    (reward) => reward.status === 'available'
  );
  if (!latestAvailable.length) {
    throw new Error('没有可用的邀请奖励');
  }

  record.status = '使用奖励中';
  record.lastError = undefined;
  push(record);
  pushStatus(
    `使用邀请奖励 · ${record.email} · ${latestAvailable.length} 笔`
  );
  try {
    const result = await applyAvailableReferralRewardsHttp(
      record.session.authCookie,
      record.workspaceId,
      { dashboard: record.dashboard }
    );
    await doFetchOne(record, { announce: false });
    pushStatus(
      `已使用邀请奖励 · ${record.email} · ${result.applied} 笔 · $${(
        result.totalAmount / 100
      ).toFixed(2)}`
    );
    return result;
  } catch (error) {
    record.status = '失败';
    record.lastError = error.message || String(error);
    push(record);
    persist();
    throw error;
  } finally {
    pushStatus('');
  }
}

async function loginRecordSessionFirst(record, { force = false, otp } = {}) {
  const startedAt = Date.now();
  const outcome = await resolveLoginSession({
    session: record.session,
    force,
    validateCached: (session) =>
      fetchOneHttp(session.authCookie, record.workspaceId, {
        timeoutMs: SESSION_REUSE_TIMEOUT_MS,
        retry: false,
      }),
    loginFresh: async (reason) => {
      if (reason?.kind === 'auth') {
        pushStatus(`会话失效 · 自动协议重登 · ${record.email || ''}`);
      }
      const hadSession = Boolean(record.session);
      record.session = undefined;
      if (hadSession) persist();
      return ensureSession(record, { force: true, otp });
    },
  });

  if (outcome.source === 'session') {
    record.lastSessionReuseAt = Date.now();
    record.lastSessionReuseMs = Date.now() - startedAt;
    applyFetchSuccess(record, outcome.validation);
    push(record);
    pushStatus(
      `登录成功 · 会话复用 · ${record.lastSessionReuseMs}ms · ${record.email || ''}`
    );
    return outcome;
  }

  if (outcome.source === 'session-unavailable') {
    applyFetchFailure(record, outcome.validation);
    push(record);
    pushStatus(
      `会话已保留 · 校验暂不可用 · ${record.email || ''} · ${outcome.validation?.error || '网络错误'}`
    );
    return outcome;
  }

  record.status = '在线';
  record.lastError = undefined;
  push(record);
  const loginMs = record.lastLoginMeta?.ms;
  pushStatus(
    `登录成功 · ${record.email || ''}${
      typeof loginMs === 'number' ? ` · ${Math.round(loginMs)}ms` : ''
    } · 拉取额度…`
  );
  await doFetchOne(record);
  pushStatus('');
  return outcome;
}

async function doLoginOne(record, { force = false } = {}) {
  record.status = '登录中';
  record.lastError = undefined;
  push(record);
  try {
    await loginRecordSessionFirst(record, { force });
  } catch (e) {
    record.status = '失败';
    record.lastError = e.message;
    persist();
    push(record);
    pushStatus(`登录失败 · ${record.email || ''} · ${e.message || e}`);
  }
}

async function refreshAll() {
  if (isRefreshing) return;
  isRefreshing = true;
  try {
    const targets = records.filter((r) => r.session);
    await mapPool(targets, REFRESH_CONCURRENCY, (r) => doFetchOne(r));
  } finally {
    isRefreshing = false;
  }
}

function findRecord(idOrEmail) {
  if (!idOrEmail) return undefined;
  return records.find(
    (x) =>
      x.id === idOrEmail ||
      x.email === idOrEmail ||
      x.login === idOrEmail
  );
}

/**
 * 添加账号：
 * - Google: {provider:'google', email, password}
 * - GitHub: {provider:'github', login, password, totpSecret?, emailPassword?, otp?}
 * - ipc `import-accounts-txt` → 从 测试账号.txt 批量协议登录
 */
async function addAccount(account) {
  const provider = normalizeLoginProvider(
    account?.provider || resolveDefaultProvider()
  );
  const login = String(account?.login || account?.email || '').trim();
  if (!['google', 'github'].includes(provider)) {
    throw new Error(`不支持的登录 provider "${provider}"`);
  }
  if (!login || !account?.password) {
    throw new Error(
      provider === 'github'
        ? 'GitHub 登录需要 login/email 与 password'
        : 'Google 协议登录需要 email 与 password'
    );
  }
  const rec = {
    id: newRecordId(),
    email: provider === 'google' ? login : String(account.email || login),
    login: provider === 'github' ? login : undefined,
    provider,
    password: account.password,
    totpSecret:
      provider === 'github' && account.totpSecret
        ? String(account.totpSecret).trim()
        : undefined,
    emailPassword:
      provider === 'github' && account.emailPassword
        ? String(account.emailPassword)
        : undefined,
    note: String(account.note || '').trim() || undefined,
    status: '登录中',
  };
  const loginKey = login.toLowerCase();
  const existing =
    records.find((r) => {
      if (providerForRecord(r) !== provider) return false;
      const existingKey =
        provider === 'github' ? loginForRecord(r) : String(r.email || '');
      return existingKey.toLowerCase() === loginKey;
    }) || null;
  const samePassword = Boolean(
    existing && existing.password === account.password
  );
  const sameTotp = Boolean(
    existing &&
      String(existing.totpSecret || '') === String(rec.totpSecret || '')
  );
  const sameEmailPassword = Boolean(
    existing &&
      String(existing.emailPassword || '') === String(rec.emailPassword || '')
  );
  const target = existing || rec;
  if (!existing) {
    records.push(rec);
    push(rec);
  } else {
    target.provider = provider;
    if (provider === 'github') target.login = login;
    else target.email = login;
    target.password = account.password;
    if (provider === 'github') {
      target.totpSecret = rec.totpSecret;
      target.emailPassword = rec.emailPassword;
    } else if (rec.totpSecret) {
      target.totpSecret = rec.totpSecret;
    }
    if (rec.note) target.note = rec.note;
    target.status = '登录中';
    target.lastError = undefined;
    push(target);
  }
  try {
    await loginRecordSessionFirst(target, {
      force: Boolean(
        existing && (!samePassword || !sameTotp || !sameEmailPassword)
      ),
      otp: String(account.otp || '').trim() || undefined,
    });
  } catch (e) {
    if (!existing) {
      records = records.filter((r) => r !== target);
      persist();
      pushAll();
    } else {
      target.status = '失败';
      target.lastError = e.message;
      push(target);
      persist();
    }
    const detail =
      e?.cause != null
        ? String(e.message || e) +
          (e.cause?.code ? ' · ' + e.cause.code : '') +
          (e.cause?.message && e.cause.message !== e.message
            ? ' · ' + e.cause.message
            : '')
        : String(e.message || e);
    pushStatus(`登录失败 · ${detail}`);
    console.error('addAccount 失败:', detail);
    if (e?.cause) console.error('addAccount cause:', e.cause);
    throw e;
  }
}

/**
 * 批量协议登录账号列表（并发 LOGIN_CONCURRENCY）。
 * @param {Array<{email?:string,login?:string,password:string,totpSecret?:string}>} list
 * @param {{label?: string, provider?: 'google'|'github'}} [opts]
 */
async function importAccountList(list, opts = {}) {
  if (!list?.length) throw new Error('无有效账号');
  const provider = normalizeLoginProvider(opts.provider || 'google');
  const mode = provider === 'github' ? 'github' : resolveLoginMode();
  const label = opts.label || '批量协议登录';
  isLoggingIn = true;
  pushStatus(`${label} · ${loginModeLabel(mode)} · ${list.length} 个账号`);
  try {
    let done = 0;
    await mapPool(list, LOGIN_CONCURRENCY, async (acc) => {
      const labelId = acc.login || acc.email || '?';
      try {
        pushStatus(
          `${label} · ${loginModeLabel(mode)} · ${++done}/${list.length} · ${labelId}`
        );
        await addAccount({ ...acc, provider });
      } catch (e) {
        console.error('import', labelId, e.message);
      }
    });
  } finally {
    isLoggingIn = false;
    pushStatus('');
  }
  return publicList();
}

async function importFromTxt() {
  if (!existsSync(ACCOUNTS_TXT)) {
    throw new Error('未找到 测试账号.txt');
  }
  const list = parseAccounts(readFileSync(ACCOUNTS_TXT, 'utf8'));
  if (!list.length) throw new Error('测试账号.txt 无有效账号');
  return importAccountList(list, { label: '批量协议登录' });
}

/**
 * 粘贴 user----pass 多行文本批量添加。
 * @param {string} text
 */
async function importFromPaste(text) {
  // 先试行格式，再回退到通用 parseAccounts（兼容块格式粘贴）
  let list = parseAccountLines(text);
  if (!list.length) list = parseAccounts(text);
  if (!list.length) {
    throw new Error(
      '未解析到账号。格式：一行一个 email----password（4 个短横线）'
    );
  }
  return importAccountList(list, { label: '粘贴批量登录' });
}

/**
 * 粘贴 GitHub 卡密批量登录：
 *   login----password----totpSecret
 *   email----password----emailPassword
 * @param {string} text
 */
async function importGithubFromPaste(text) {
  const list = parseGithubAccountLines(text);
  if (!list.length) {
    throw new Error(
      '未解析到 GitHub 账号。格式：账号----密码----密钥 或 邮箱----密码----邮箱密码'
    );
  }
  return importAccountList(list, {
    label: 'GitHub 批量登录',
    provider: 'github',
  });
}

/**
 * 手动导入 auth cookie：跳过协议登录，直接写入 session 并拉 dashboard。
 * @param {{ cookie: string, email?: string, note?: string }} input
 */
async function importCookieAccount(input) {
  const authCookie = parseAuthCookieInput(input?.cookie);
  const expiresAt = inferAuthCookieExpiresAt(authCookie);
  const hintEmail = String(input?.email || '').trim();
  const note = String(input?.note || '').trim() || undefined;

  const rec = {
    id: newRecordId(),
    email: hintEmail || `(导入中 ${Date.now().toString(36)})`,
    provider: 'cookie',
    status: '刷新中',
    session: { authCookie, expiresAt },
    loginMode: 'cookie-import',
    lastLoginMeta: {
      mode: 'cookie-import',
      ms: 0,
    },
    note,
  };

  // 同 email 已存在则覆盖 session
  const existing = hintEmail
    ? records.find((r) => r.email === hintEmail) || null
    : null;
  const target = existing || rec;
  if (!existing) {
    records.push(rec);
    push(rec);
  } else {
    target.session = rec.session;
    target.provider = 'cookie';
    target.loginMode = 'cookie-import';
    target.lastLoginMeta = rec.lastLoginMeta;
    if (note) target.note = note;
    target.status = '刷新中';
    target.lastError = undefined;
    push(target);
  }
  persist();

  pushStatus(`导入 cookie · 校验中 · ${target.email}`);
  try {
    const res = await fetchOneHttp(authCookie, target.workspaceId);
    if (!res.ok) {
      if (res.kind === 'auth') {
        target.session = undefined;
        target.status = '失败';
        target.lastError = res.error || 'cookie 无效或已过期';
      } else {
        // 网络抖动：保留 cookie，标为数据失败
        target.status = '在线(数据失败)';
        target.lastError = res.error || '网络错误';
      }
      persist();
      push(target);
      if (res.kind === 'auth' && !existing) {
        // 全新行 + 无效 cookie：移除占位行，避免污染列表
        records = records.filter((r) => r !== target);
        persist();
        pushAll();
      }
      throw new Error(target.lastError || '导入失败');
    }
    applyFetchSuccess(target, res);
    // applyFetchSuccess 可能纠正 email；若纠正后撞上已有账号，合并到已有行
    if (!existing && target.email && target.email !== rec.email) {
      const clash = records.find(
        (r) => r !== target && r.email === target.email
      );
      if (clash) {
        clash.session = target.session;
        clash.provider = 'cookie';
        clash.workspaceId = target.workspaceId;
        clash.dashboard = target.dashboard;
        clash.lastFetchAt = target.lastFetchAt;
        clash.status = target.status;
        clash.lastError = undefined;
        clash.loginMode = 'cookie-import';
        clash.lastLoginMeta = target.lastLoginMeta;
        if (note) clash.note = note;
        records = records.filter((r) => r !== target);
        persist();
        pushAll();
        pushStatus(`导入 cookie · 已合并 · ${clash.email}`);
        return publicList();
      }
    }
    push(target);
    pushStatus(`导入 cookie · 成功 · ${target.email}`);
    return publicList();
  } catch (e) {
    if (e && e.message) throw e;
    throw new Error(String(e));
  } finally {
    pushStatus('');
  }
}

ipcMain.handle('get-accounts', () => publicList());
ipcMain.handle('get-login-config', () => getLoginConfig());
ipcMain.handle('login-one', async (_e, idOrEmail) => {
  const r = findRecord(idOrEmail);
  if (r) await doLoginOne(r, { force: true });
  return publicList();
});
ipcMain.handle('refresh-all', async () => {
  await refreshAll();
  return publicList();
});
ipcMain.handle('refresh-one', async (_e, idOrEmail) => {
  const r = findRecord(idOrEmail);
  if (r) await doFetchOne(r);
  return publicList();
});
ipcMain.handle('apply-invite-rewards', async (_e, idOrEmail) => {
  const r = findRecord(idOrEmail);
  if (!r) throw new Error('账号不存在');
  await doApplyInviteRewards(r);
  return publicList();
});
/** 用账号 auth cookie 打开独立浏览器窗口访问 OpenCode */
ipcMain.handle('open-account-browser', async (_e, idOrEmail) => {
  const r = findRecord(idOrEmail);
  if (!r) throw new Error('账号不存在');
  if (!r.session?.authCookie) {
    throw new Error('无有效会话，请先重新登录');
  }
  let workspaceId = r.workspaceId;
  if (!workspaceId) {
    workspaceId = await getWorkspaceIdHttp(r.session.authCookie);
    if (workspaceId) {
      r.workspaceId = workspaceId;
      persist();
    }
  }
  const partition = `persist:opencode-account-${r.id || r.email}`;
  const ses = session.fromPartition(partition);
  await ses.cookies.set({
    url: 'https://opencode.ai/',
    name: 'auth',
    value: r.session.authCookie,
    domain: 'opencode.ai',
    path: '/',
    secure: true,
    httpOnly: true,
    expirationDate: Math.floor(
      (r.session.expiresAt || Date.now() + 365 * 86400 * 1000) / 1000
    ),
  });
  await ses.cookies.set({
    url: 'https://opencode.ai/',
    name: 'oc_locale',
    value: 'zh',
    domain: 'opencode.ai',
    path: '/',
    secure: true,
  });
  const targetUrl = workspaceId
    ? `https://opencode.ai/workspace/${workspaceId}/go`
    : 'https://opencode.ai/auth';
  const child = new BrowserWindow({
    width: 1280,
    height: 860,
    title: `OpenCode · ${r.email || r.login || 'account'}`,
    webPreferences: {
      session: ses,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  await child.loadURL(targetUrl);
  return { ok: true, url: targetUrl };
});
ipcMain.handle('copy-key', (_e, idOrEmail, keyId) => {
  const item = getCopyableKey(findRecord(idOrEmail), keyId || undefined);
  clipboard.writeText(item.key);
  return { ok: true };
});
/** 返回账号下全部 API Key（含完整 sk- 值），供 GUI Keys 面板完整展示。 */
ipcMain.handle('get-account-keys', (_e, idOrEmail) => {
  const r = findRecord(idOrEmail);
  if (!r) throw new Error('账号不存在');
  const keys = Array.isArray(r.dashboard?.keys) ? r.dashboard.keys : [];
  return {
    email: r.email || r.login || idOrEmail,
    keys: keys.map((k) => ({
      id: k.id ?? null,
      name: k.name ?? null,
      key: typeof k.key === 'string' && k.key.length ? k.key : null,
      keyDisplay: k.keyDisplay ?? null,
      timeUsed: k.timeUsed ?? null,
    })),
  };
});
ipcMain.handle('add-account', async (_e, account) => {
  try {
    await addAccount(account);
  } catch (e) {
    // Surface error to renderer so the modal/alert path can show it.
    // (Previously swallowed → UI looked like "no response".)
    throw e;
  }
  return publicList();
});
/** 粘贴多行 user----pass 批量协议登录 */
ipcMain.handle('add-accounts-bulk', async (_e, text) => {
  return importFromPaste(String(text || ''));
});
/** 粘贴多行 login----password----totpSecret 批量 GitHub 登录 */
ipcMain.handle('add-github-accounts-bulk', async (_e, text) => {
  return importGithubFromPaste(String(text || ''));
});
ipcMain.handle('import-accounts-txt', async () => {
  return importFromTxt();
});
/** 手动粘贴 auth cookie 导入账号 */
ipcMain.handle('import-cookie', async (_e, input) => {
  return importCookieAccount(input || {});
});
ipcMain.handle('login-protocol', async (_e, idOrEmail) => {
  const r = findRecord(idOrEmail);
  if (!r) return publicList();
  if (!r.password) {
    r.status = '失败';
    r.lastError = '无保存密码，无法协议登录（请 import 或带 password 添加）';
    push(r);
    return publicList();
  }
  await doLoginOne(r, { force: true });
  return publicList();
});
ipcMain.handle('delete-one', async (_e, idOrEmail) => {
  const r = findRecord(idOrEmail);
  if (r) records = records.filter((x) => x !== r);
  else records = records.filter((x) => x.email !== idOrEmail);
  persist();
  return publicList();
});
ipcMain.handle('set-note', (_e, idOrEmail, note) => {
  const r = findRecord(idOrEmail);
  if (r) {
    r.note = note || undefined;
    persist();
    push(r);
  }
});

app.whenReady().then(() => {
  loadAll();
  const bw = new BrowserWindow({
    width: 1180,
    height: 720,
    webPreferences: {
      preload: join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  bw.loadFile(join(__dirname, '..', 'renderer', 'index.html'));
  // Warm jsdom / fingerprint stack once so first purecalc mint is not cold (~1.4s→~0.2s).
  (async () => {
    try {
      const { createFingerprintEnv } = await import('./env.js');
      const { window: w } = await createFingerprintEnv({
        html: '<!doctype html><html><body></body></html>',
      });
      try {
        w.close?.();
      } catch {
        /* ignore */
      }
    } catch {
      /* ignore warm failures */
    }
  })();
  // 启动即用已有 session 有限并发抓数据
  (async () => {
    const targets = records.filter((r) => r.session && !isExpired(r.session));
    await mapPool(targets, REFRESH_CONCURRENCY, (r) => doFetchOne(r, { announce: false }));
  })();
  // 每 5 分钟自动刷新所有在线账号额度
  setInterval(() => {
    refreshAll();
  }, 5 * 60 * 1000);
});

app.on('window-all-closed', () => {
  app.quit();
});
