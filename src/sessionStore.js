import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

/**
 * @typedef {Object} Session
 * @property {string} authCookie   // opencode auth cookie 值
 * @property {number} [expiresAt]  // epoch ms
 *
 * @typedef {Object} AccountRecord
 * @property {string} email
 * @property {string} password
 * @property {Session} [session]
 * @property {string} [workspaceId]
 * @property {string} [status]
 * @property {string} [lastError]
 * @property {number} [lastFetchAt]
 * @property {object} [dashboard]
 * @property {string} [note]          // 用户自定义备注（存 accounts.json）
 */

export function loadSessions(filePath) {
  if (!existsSync(filePath)) return [];
  try {
    return JSON.parse(readFileSync(filePath, 'utf8'));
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
