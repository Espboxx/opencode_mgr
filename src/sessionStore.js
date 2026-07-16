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
 * 发给 renderer 的公开视图：剥离 password / session 敏感字段。
 * dashboard.keys 只保留展示字段，不带完整 sk- key。
 * @param {AccountRecord} record
 */
export function toPublicRecord(record) {
  if (!record) return record;
  const { password, session, dashboard, ...rest } = record;
  let publicDash = dashboard;
  if (dashboard && Array.isArray(dashboard.keys)) {
    publicDash = {
      ...dashboard,
      keys: dashboard.keys.map(({ key, ...k }) => k),
    };
  }
  return {
    ...rest,
    dashboard: publicDash,
    hasSession: !!(session && session.authCookie),
    sessionExpiresAt: session?.expiresAt,
  };
}
