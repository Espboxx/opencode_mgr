/**
 * 解析 测试账号.txt 块格式文本为账号数组。
 * 块格式：每块含一行 ID: <email> 和一行 Pass: <password>，空行分隔。
 * @param {string} text
 * @returns {Array<{email: string, password: string}>}
 */
export function parseAccounts(text) {
  if (!text) return [];
  const blocks = text.split(/\n\s*\n/);
  const accounts = [];
  for (const block of blocks) {
    const email = extractField(block, 'ID');
    const password = extractField(block, 'Pass');
    if (email && password) {
      accounts.push({ email: email.trim(), password });
    }
  }
  return accounts;
}

function extractField(block, fieldName) {
  const re = new RegExp(`^${fieldName}:\\s?(.*)$`, 'm');
  const m = block.match(re);
  return m ? m[1].trim() : null;
}
