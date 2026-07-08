// renderer/app.js — 纯前端逻辑 + ipc 编排
// window.api 由 src/preload.js 注入，renderer 无需 import。
// 数据形状见 docs/api-discovery.md "统一数据结构"：
//   AccountRecord = { email, status, lastError?, dashboard?: DashboardData, lastFetchAt? }
//   DashboardData = { email, balance, limits:{fiveHour,week,month:{usedPercent,resetInSec,status}|null}, keys:[{id,name,keyDisplay,key,timeUsed,email}] }

const tbody = document.getElementById('tbody');
const keyPanel = document.getElementById('key-panel');
let records = [];

// 余额单位选择：balance 按"分→元"(/100) 转换后格式化两位小数。
// 理由：Stripe 风格余额常以分存储；opencode billing.balance:0→$0.00 两种单位都成立，
// 但若 balance 实际是元则 /100 会把 $5 显示成 $0.05，e2e (Task 8) 核对真实 dashboard 后定。
// 如需切回"直接美元"，把 `(b / 100).toFixed(2)` 改为 `b.toFixed(2)`。
function fmtBalance(b) {
  if (b == null) return '<span class="muted">—</span>';
  return `$${(b / 100).toFixed(2)}`;
}

// 限额显示选择：直接显示 usedPercent（"已用%"），不转 100-usedPercent（"剩余%"）。
// 理由：opencode 自身 dashboard 显示已用%；spec 提"剩余额度"由余额($) 列覆盖。
// e2e 时据真实 dashboard 页面文字确认；如需"剩余"改为 `(100 - l.usedPercent)`。
function fmtLimit(l) {
  if (!l) return '<span class="muted">—</span>';
  return `${l.usedPercent ?? '?'}%<span class="reset">${fmtReset(l.resetInSec)}</span>`;
}

function fmtReset(sec) {
  if (sec == null) return '';
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  return `重置 ${h}h${m}m`;
}

function rowClass(r) {
  if (r.status === '在线') return 'online';
  if (r.status === '失败' || (r.status || '').startsWith('需')) return 'failed';
  if (r.status === '需手动验证') return 'manual';
  return '';
}

// 注：本应用为本地 Electron 桌面工具，数据来自本地账号文件 + 同源 opencode SSR，
// 故 email/key 等通过 innerHTML 注入。trusted 本地上下文，可接受。
// 如需更强 XSS 防护，可改用 textContent 逐列构建 td。
function esc(s) {
  if (s == null) return '';
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function render() {
  tbody.innerHTML = '';
  for (const r of records) {
    const d = r.dashboard || {};
    const limits = d.limits || {};
    // subscribed 来自 dashboard（fetch 后才有）；false=无 Go 订阅，undefined=未抓取
    const noSub = d.subscribed === false;
    const tr = document.createElement('tr');
    tr.className = rowClass(r);
    tr.innerHTML = `
      <td>${esc(r.email)}</td>
      <td title="${esc(r.lastError || '')}">${esc(r.status || '—')}${noSub ? ' <span class="muted">(未订阅)</span>' : ''}</td>
      <td>${fmtBalance(d.balance)}</td>
      <td>${noSub ? '<span class="muted">未订阅</span>' : fmtLimit(limits.fiveHour)}</td>
      <td>${noSub ? '<span class="muted">未订阅</span>' : fmtLimit(limits.week)}</td>
      <td>${noSub ? '<span class="muted">未订阅</span>' : fmtLimit(limits.month)}</td>
      <td class="ops">
        <button data-act="login" data-email="${esc(r.email)}">重登</button>
        <button data-act="refresh" data-email="${esc(r.email)}">刷新</button>
        <button data-act="keys" data-email="${esc(r.email)}">Keys</button>
        <button data-act="note" data-email="${esc(r.email)}">${r.note ? '备注●' : '备注'}</button>
        <button data-act="delete" data-email="${esc(r.email)}">删除</button>
      </td>`;
    tbody.appendChild(tr);
  }
}

function upsert(rec) {
  const i = records.findIndex(x => x.email === rec.email);
  if (i >= 0) records[i] = { ...records[i], ...rec };
  else records.push(rec);
  render();
}

document.getElementById('btn-add-account').onclick = () => window.api.addAccount();
document.getElementById('btn-refresh-all').onclick = () => window.api.refreshAll();

tbody.addEventListener('click', async (e) => {
  const b = e.target.closest('button[data-act]');
  if (!b) return;
  const email = b.dataset.email;
  const act = b.dataset.act;
  if (act === 'login') window.api.loginOne(email);
  else if (act === 'refresh') window.api.refreshOne(email);
  else if (act === 'keys') showKeys(email);
  else if (act === 'note') {
    // 浏览器原生 prompt：预填当前备注，空串则清除。Electron renderer 支持 window.prompt
    const r = records.find(x => x.email === email);
    const cur = (r && r.note) || '';
    const v = window.prompt(`编辑备注 — ${email}`, cur);
    if (v !== null) {
      window.api.setNote(email, v);
      // upsert 由 onUpdate 推送处理；此处乐观更新避免等回推
      if (r) { r.note = v || undefined; render(); }
    }
  }
  else if (act === 'delete') {
    records = await window.api.deleteOne(email);
    render();
  }
});

function showKeys(email) {
  const r = records.find(x => x.email === email);
  const keys = (r && r.dashboard && r.dashboard.keys) || [];
  keyPanel.innerHTML = `<div class="key-list">
    <h3>${esc(email)} — API Keys</h3>
    ${keys.length ? `<table><thead><tr><th>ID</th><th>名称</th><th>显示</th><th>最后使用</th></tr></thead><tbody>
      ${keys.map(k => `<tr><td>${esc(k.id ?? '—')}</td><td>${esc(k.name ?? '—')}</td><td>${esc(k.keyDisplay ?? '—')}</td><td>${esc(k.timeUsed ?? '—')}</td></tr>`).join('')}
    </tbody></table>` : '<p class="muted">无 key</p>'}
  </div>`;
}

(async () => {
  records = await window.api.getAccounts();
  render();
  window.api.onUpdate(upsert);
  // 删除/取消添加后整列表替换（单条 update 无法表达删除）
  window.api.onUpdateAll((list) => { records = list; render(); });
})();
