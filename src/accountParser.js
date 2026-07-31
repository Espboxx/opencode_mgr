/**
 * 解析账号文本为 {email, password}[]。
 *
 * 支持两种格式（可混用）：
 * 1) 行格式（推荐粘贴）：一行一个
 *      user@gmail.com----password
 *    分隔符为连续 4 个及以上短横线 `----`
 * 2) 块格式（测试账号.txt）：
 *      ID: email
 *      Pass: password
 *    空行分隔块
 *
 * GitHub 批量卡密请用 parseGithubAccountLines：
 *   login----password----totpSecret
 *   email----password----emailPassword
 *
 * @param {string} text
 * @returns {Array<{email: string, password: string}>}
 */
export function parseAccounts(text) {
  if (!text) return [];
  const accounts = [];
  const seen = new Set();

  const push = (email, password) => {
    const e = String(email || '').trim();
    const p = String(password ?? '');
    if (!e || !p) return;
    const key = e.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    accounts.push({ email: e, password: p });
  };

  // ── 1) 行格式：email----password ─────────────────────────────
  // 允许 4+ 个 `-` 作为分隔，密码内可含 `-`（只在第一个分隔处切开）
  for (const raw of String(text).split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#') || line.startsWith('//')) continue;
    // skip pure block-format field lines here (handled below)
    if (/^(ID|Pass)\s*:/i.test(line)) continue;
    const m = line.match(/^(.+?)----+(.*)$/);
    if (!m) continue;
    const email = m[1].trim();
    const password = m[2]; // keep trailing spaces intentional? trim ends only
    if (email.includes('@') || email.length > 2) {
      push(email, password.trim());
    }
  }

  // ── 2) 块格式：ID: / Pass: ───────────────────────────────────
  const blocks = String(text).split(/\n\s*\n/);
  for (const block of blocks) {
    const email = extractField(block, 'ID');
    const password = extractField(block, 'Pass');
    if (email && password) push(email, password);
  }

  return accounts;
}

/**
 * 只解析 user----pass 行格式（忽略块格式）。
 * @param {string} text
 * @returns {Array<{email: string, password: string}>}
 */
export function parseAccountLines(text) {
  if (!text) return [];
  const accounts = [];
  const seen = new Set();
  for (const raw of String(text).split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#') || line.startsWith('//')) continue;
    const m = line.match(/^(.+?)----+(.*)$/);
    if (!m) continue;
    const email = m[1].trim();
    const password = m[2].trim();
    if (!email || !password) continue;
    const key = email.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    accounts.push({ email, password });
  }
  return accounts;
}

/**
 * 去掉卡密列表常见前缀，例如：
 *   `1. 卡密：user----pass----secret`
 *   `卡密: user----pass----secret`
 * @param {string} line
 * @returns {string}
 */
export function stripGithubCardPrefix(line) {
  return String(line || '')
    .trim()
    .replace(/^(?:\d+[\.\)、]\s*)?(?:卡密\s*[:：]\s*)?/u, '')
    .trim();
}

/**
 * 判断第三段是 TOTP Base32 密钥还是邮箱密码。
 * Base32 仅含 A-Z / 2-7，常见 authenticator secret 至少 8 位。
 * @param {string} raw
 * @returns {{ totpSecret?: string, emailPassword?: string }}
 */
export function classifyGithubThirdField(raw) {
  const value = String(raw || '').trim();
  if (!value) return {};
  const cleaned = value.replace(/[\s\-]/g, '');
  if (/^[A-Za-z2-7]{8,}$/.test(cleaned)) {
    return { totpSecret: cleaned.toUpperCase() };
  }
  return { emailPassword: value };
}

/**
 * 解析 GitHub 批量卡密行：
 *   login----password----totpSecret     （2FA 密钥，Base32）
 *   email----password----emailPassword  （邮箱登录，第三段为邮箱密码）
 *   login----password
 *
 * 兼容「卡密列表」编号前缀。第三段按 Base32 形态分流：
 * 合法 Base32 → totpSecret；否则 → emailPassword。
 *
 * @param {string} text
 * @returns {Array<{login: string, email: string, password: string, totpSecret?: string, emailPassword?: string}>}
 */
export function parseGithubAccountLines(text) {
  if (!text) return [];
  const accounts = [];
  const seen = new Set();
  for (const raw of String(text).split(/\r?\n/)) {
    let line = raw.trim();
    if (!line || line.startsWith('#') || line.startsWith('//')) continue;
    // 跳过说明行（无 ---- 分隔）
    if (!/----/.test(line)) continue;
    line = stripGithubCardPrefix(line);
    if (!line || !/----/.test(line)) continue;

    const parts = line.split(/----+/).map((p) => p.trim());
    const login = parts[0] || '';
    const password = parts[1] || '';
    const third = parts.slice(2).join('----').trim();
    if (!login || !password) continue;

    const key = login.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);

    accounts.push({
      login,
      email: login,
      password,
      ...classifyGithubThirdField(third),
    });
  }
  return accounts;
}

function extractField(block, fieldName) {
  const re = new RegExp(`^${fieldName}:\\s?(.*)$`, 'm');
  const m = block.match(re);
  return m ? m[1].trim() : null;
}
