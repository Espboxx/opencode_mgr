import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

/**
 * @typedef {Object} Session
 * @property {string} authCookie   // opencode auth cookie 值
 * @property {number} [expiresAt]  // epoch ms
 *
 * @typedef {Object} AccountRecord
 * @property {string} [id]           // 稳定主键（email 可能被纠正）
 * @property {string} email
 * @property {string} [password]
 * @property {Session} [session]
 * @property {string} [workspaceId]
 * @property {string} [status]
 * @property {string} [lastError]
 * @property {number} [lastFetchAt]
 * @property {object} [dashboard]
 * @property {string} [note]          // 用户自定义备注（存 accounts.json）
 * @property {string} [loginMode]     // pure | zero
 * @property {object} [lastLoginMeta] // 上次协议登录摘要（mi/b4/cb，无敏感字段）
 */

/** @returns {string} */
export function newRecordId() {
  return `acc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;
}

export function loadSessions(filePath) {
  if (!existsSync(filePath)) return [];
  try {
    const list = JSON.parse(readFileSync(filePath, 'utf8'));
    if (!Array.isArray(list)) return [];
    // 兼容旧数据：补齐稳定 id
    let dirty = false;
    for (const r of list) {
      if (r && !r.id) {
        r.id = newRecordId();
        dirty = true;
      }
    }
    if (dirty) {
      try {
        saveSessions(filePath, list);
      } catch {
        /* 只读目录时忽略，内存仍有 id */
      }
    }
    return list;
  } catch {
    return [];
  }
}

export function saveSessions(filePath, records) {
  mkdirSync(dirname(filePath), { recursive: true });
  writeFileSync(filePath, JSON.stringify(records, null, 2), 'utf8');
}

export function isExpired(session) {
  if (!session || !session.expiresAt) return true;
  return session.expiresAt <= Date.now();
}

/**
 * Resolve a full API key from a private account record for main-process use.
 * The returned object must never be sent to the renderer.
 * @param {AccountRecord} record
 * @param {string} [keyId]
 */
export function getCopyableKey(record, keyId) {
  if (!record) throw new Error('账号不存在');
  const keys = record.dashboard?.keys;
  if (!Array.isArray(keys) || keys.length === 0) {
    throw new Error('该账号没有可复制的 API Key，请先刷新账号');
  }

  const item = keyId
    ? keys.find((key) => String(key.id) === String(keyId))
    : keys.find((key) => key.name === 'Default API Key') || keys[0];
  if (!item) throw new Error('API Key 不存在，请刷新账号后重试');
  if (typeof item.key !== 'string' || item.key.length === 0) {
    throw new Error('完整 API Key 不可用，请刷新账号后重试');
  }
  return item;
}

/**
 * 发给 renderer 的公开视图：剥离 password / session 敏感字段。
 * dashboard.keys 只保留展示字段，不带完整 sk- key。
 * @param {AccountRecord} record
 */
export function toPublicRecord(record) {
  if (!record) return record;
  const { password, totpSecret, emailPassword, otp, session, dashboard, ...rest } =
    record;
  let publicDash = dashboard;
  if (dashboard && Array.isArray(dashboard.keys)) {
    publicDash = {
      ...dashboard,
      keys: dashboard.keys.map(({ key, ...k }) => k),
    };
  }
  return {
    ...rest,
    provider:
      rest.provider ||
      (rest.loginMode === 'cookie-import' ? 'cookie' : 'google'),
    dashboard: publicDash,
    hasSession: !!(session && session.authCookie),
    sessionExpiresAt: session?.expiresAt,
  };
}

/**
 * 从用户粘贴文本中提取 opencode `auth` cookie 值。
 *
 * 支持：
 * - 纯 cookie 值（Fe26.2**…）
 * - Cookie 头片段：`auth=Fe26.2**…` / `auth="…"`
 * - 多 cookie 串：`oc_locale=zh; auth=Fe26.2**…; other=…`
 * - 整行 Cookie 请求头：`Cookie: auth=…`
 *
 * @param {string} raw
 * @returns {string} 纯 auth 值（不含 `auth=` 前缀）
 */
export function parseAuthCookieInput(raw) {
  if (raw == null) throw new Error('请粘贴 cookie');
  let s = String(raw).trim();
  if (!s) throw new Error('请粘贴 cookie');

  // 去掉常见前缀
  s = s.replace(/^cookie\s*:\s*/i, '').trim();

  // Cookie 串 / 头里取 auth=
  const named = s.match(/(?:^|[;\s])auth\s*=\s*("?)([^;"\s]+)\1/i);
  if (named) {
    s = named[2].trim();
  } else if (/[;\s]/.test(s) && !/^Fe26\./i.test(s)) {
    // 多 cookie 但没 auth= → 明确报错
    throw new Error('未找到 auth cookie（需 auth=… 或纯 Fe26.2** 值）');
  }

  // 去掉残留引号
  if (
    (s.startsWith('"') && s.endsWith('"')) ||
    (s.startsWith("'") && s.endsWith("'"))
  ) {
    s = s.slice(1, -1).trim();
  }

  if (!s || /\s/.test(s) || s.includes(';')) {
    throw new Error('cookie 格式无效');
  }
  // opencode iron 会话常见前缀；也允许其它非空 token（兼容未来）
  if (s.length < 16) {
    throw new Error('cookie 过短，请确认粘贴完整 auth 值');
  }
  return s;
}

/**
 * 从 iron cookie 值里尽量解析 expiresAt（epoch ms）。
 * Fe26.2 格式中倒数第二段常为过期时间戳（ms）。
 * 解析失败则返回 now + defaultTtlMs。
 *
 * @param {string} authCookie
 * @param {{ now?: number, defaultTtlMs?: number }} [opts]
 * @returns {number}
 */
export function inferAuthCookieExpiresAt(authCookie, opts = {}) {
  const now = opts.now ?? Date.now();
  const defaultTtlMs = opts.defaultTtlMs ?? 365 * 86400 * 1000;
  const parts = String(authCookie || '').split('*');
  // Fe26.2**…*ts*hmac*… → 找看起来像 epoch ms 的段
  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i];
    if (/^\d{13}$/.test(p)) {
      const ts = Number(p);
      if (ts > 1e12 && ts < 2e13) return ts;
    }
  }
  return now + defaultTtlMs;
}
