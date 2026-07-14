// renderer/app.js — 纯前端逻辑 + ipc 编排
// window.api 由 src/preload.js 注入。公开记录含 id，无 password/authCookie/完整 sk- key。

const tbody = document.getElementById('tbody');
const keyPanel = document.getElementById('key-panel');
const statusBar = document.getElementById('status-bar');
let records = [];
let busy = false;

function setBusy(v) {
  busy = v;
  document.getElementById('btn-refresh-all').disabled = v;
  if (statusBar) {
    if (v) {
      statusBar.hidden = false;
      statusBar.textContent = '全部刷新中…';
    } else {
      updateStatusBar();
    }
  }
}

function updateStatusBar() {
  if (!statusBar || busy) return;
  const n = records.length;
  const online = records.filter((r) => r.status === '在线').length;
  const failed = records.filter((r) => r.status === '失败' || r.status === '在线(数据失败)').length;
  statusBar.hidden = false;
  if (!n) {
    statusBar.textContent = '暂无账号，点击「添加账号」';
  } else {
    statusBar.textContent = `${n} 个账号 · ${online} 在线${failed ? ` · ${failed} 异常` : ''}`;
  }
}

function fmtBalance(b) {
  if (b == null) return '<span class="muted">—</span>';
  return `$${(b / 100).toFixed(2)}`;
}

function fmtLimit(l) {
  if (!l) return '<span class="muted">—</span>';
  const status =
    l.status && l.status !== 'ok' ? ` <span class="warn">${esc(l.status)}</span>` : '';
  return `${l.usedPercent ?? '?'}%${status}<span class="reset">${fmtReset(l.resetInSec)}</span>`;
}

function fmtReset(sec) {
  if (sec == null) return '';
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  return `重置 ${h}h${m}m`;
}

function fmtTime(ts) {
  if (!ts) return '<span class="muted">—</span>';
  const d = new Date(ts);
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function rowClass(r) {
  if (r.status === '在线') return 'online';
  if (r.status === '刷新中' || r.status === '登录中') return 'busy';
  if (r.status === '失败' || (r.status || '').startsWith('需')) return 'failed';
  if (r.status === '在线(数据失败)') return 'warn-row';
  if (r.status === '需手动验证') return 'manual';
  return '';
}

function esc(s) {
  if (s == null) return '';
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function rowKey(r) {
  return r.id || r.email;
}

function render() {
  tbody.innerHTML = '';
  for (const r of records) {
    const d = r.dashboard || {};
    const limits = d.limits || {};
    const noSub = d.subscribed === false;
    const errTitle = r.lastError ? esc(r.lastError) : '';
    const key = esc(rowKey(r));
    const tr = document.createElement('tr');
    tr.className = rowClass(r);
    tr.dataset.key = rowKey(r);
    tr.innerHTML = `
      <td class="email" title="${esc(r.email)}">${esc(r.email)}</td>
      <td class="note-cell" title="${esc(r.note || '')}">${r.note ? esc(r.note) : '<span class="muted">—</span>'}</td>
      <td title="${errTitle}">${esc(r.status || '—')}${noSub ? ' <span class="muted">(未订阅)</span>' : ''}${
        r.lastError && r.status !== '在线'
          ? `<span class="err-hint" title="${errTitle}">⚠</span>`
          : ''
      }</td>
      <td>${fmtBalance(d.balance)}</td>
      <td>${noSub ? '<span class="muted">未订阅</span>' : fmtLimit(limits.fiveHour)}</td>
      <td>${noSub ? '<span class="muted">未订阅</span>' : fmtLimit(limits.week)}</td>
      <td>${noSub ? '<span class="muted">未订阅</span>' : fmtLimit(limits.month)}</td>
      <td class="time">${fmtTime(r.lastFetchAt)}</td>
      <td class="ops">
        <button data-act="login" data-key="${key}" ${r.status === '登录中' ? 'disabled' : ''}>重登</button>
        <button data-act="refresh" data-key="${key}" ${r.status === '刷新中' ? 'disabled' : ''}>刷新</button>
        <button data-act="keys" data-key="${key}">Keys</button>
        <button data-act="note" data-key="${key}">${r.note ? '备注●' : '备注'}</button>
        <button data-act="delete" data-key="${key}" class="danger">删除</button>
      </td>`;
    tbody.appendChild(tr);
  }
  updateStatusBar();
}

function findByKey(key) {
  return records.find((x) => x.id === key || x.email === key);
}

function upsert(rec) {
  let i = -1;
  if (rec.id) i = records.findIndex((x) => x.id === rec.id);
  if (i < 0 && rec.email) i = records.findIndex((x) => x.email === rec.email);
  if (i >= 0) records[i] = { ...records[i], ...rec };
  else records.push(rec);
  render();
}

document.getElementById('btn-add-account').onclick = () => window.api.addAccount();
document.getElementById('btn-add-protocol').onclick = async () => {
  const email = window.prompt('Google 邮箱');
  if (!email) return;
  const password = window.prompt('密码');
  if (!password) return;
  setBusy(true);
  try {
    records = (await window.api.addAccount({ email: email.trim(), password })) || records;
    render();
  } finally {
    setBusy(false);
  }
};
document.getElementById('btn-import-txt').onclick = async () => {
  if (!window.confirm('从 测试账号.txt 批量协议登录？\n（headless，需本机代理可访问 Google）')) return;
  setBusy(true);
  if (statusBar) {
    statusBar.hidden = false;
    statusBar.textContent = '协议导入登录中…';
  }
  try {
    records = (await window.api.importAccountsTxt()) || records;
    render();
  } catch (e) {
    window.alert(e.message || String(e));
  } finally {
    setBusy(false);
  }
};
document.getElementById('btn-refresh-all').onclick = async () => {
  setBusy(true);
  try {
    await window.api.refreshAll();
  } finally {
    setBusy(false);
    render();
  }
};

tbody.addEventListener('click', async (e) => {
  const b = e.target.closest('button[data-act]');
  if (!b || b.disabled) return;
  const key = b.dataset.key;
  const act = b.dataset.act;
  const r = findByKey(key);
  if (act === 'login') window.api.loginOne(key);
  else if (act === 'refresh') window.api.refreshOne(key);
  else if (act === 'keys') showKeys(key);
  else if (act === 'note') {
    const cur = (r && r.note) || '';
    const label = (r && r.email) || key;
    const v = window.prompt(`编辑备注 — ${label}`, cur);
    if (v !== null) {
      window.api.setNote(key, v);
      if (r) {
        r.note = v || undefined;
        render();
      }
    }
  } else if (act === 'delete') {
    const label = (r && r.email) || key;
    if (!window.confirm(`确定删除账号？\n${label}`)) return;
    records = await window.api.deleteOne(key);
    render();
    if (keyPanel.dataset.key === key) {
      keyPanel.innerHTML = '';
      delete keyPanel.dataset.key;
    }
  }
});

function showKeys(key) {
  const r = findByKey(key);
  const email = (r && r.email) || key;
  const keys = (r && r.dashboard && r.dashboard.keys) || [];
  keyPanel.dataset.key = key;
  keyPanel.innerHTML = `<div class="key-list">
    <div class="key-list-head">
      <h3>${esc(email)} — API Keys</h3>
      <button type="button" id="btn-close-keys" class="ghost">关闭</button>
    </div>
    ${
      keys.length
        ? `<table><thead><tr><th>ID</th><th>名称</th><th>显示</th><th>最后使用</th></tr></thead><tbody>
      ${keys
        .map(
          (k) =>
            `<tr><td>${esc(k.id ?? '—')}</td><td>${esc(k.name ?? '—')}</td><td><code>${esc(k.keyDisplay ?? '—')}</code></td><td>${esc(k.timeUsed ?? '—')}</td></tr>`
        )
        .join('')}
    </tbody></table>`
        : '<p class="muted">无 key</p>'
    }
  </div>`;
  document.getElementById('btn-close-keys')?.addEventListener('click', () => {
    keyPanel.innerHTML = '';
    delete keyPanel.dataset.key;
  });
}

(async () => {
  records = await window.api.getAccounts();
  render();
  window.api.onUpdate(upsert);
  window.api.onUpdateAll((list) => {
    records = list;
    render();
  });
})();
