// renderer/app.js — 纯前端逻辑 + ipc 编排
// window.api 由 src/preload.js 注入。公开记录含 id，无 password/authCookie/完整 sk- key。

const tbody = document.getElementById('tbody');
const keyPanel = document.getElementById('key-panel');
const statusBar = document.getElementById('status-bar');
const modeBadge = document.getElementById('login-mode-badge');
const modeDesc = document.getElementById('login-mode-desc');
let records = [];
let busy = false;
let liveStatus = '';
/** @type {{mode:string,label:string,fallback:boolean}|null} */
let loginConfig = null;

function setBusy(v, msg) {
  busy = v;
  const btns = ['btn-refresh-all', 'btn-add-protocol', 'btn-import-txt'];
  for (const id of btns) {
    const el = document.getElementById(id);
    if (el) el.disabled = v;
  }
  if (statusBar) {
    if (v) {
      statusBar.hidden = false;
      statusBar.classList.add('live');
      statusBar.textContent = msg || liveStatus || '处理中…';
    } else {
      statusBar.classList.remove('live');
      liveStatus = '';
      updateStatusBar();
    }
  }
}

function setLiveStatus(text) {
  liveStatus = text || '';
  if (!statusBar) return;
  if (liveStatus) {
    statusBar.hidden = false;
    statusBar.classList.add('live');
    statusBar.textContent = liveStatus;
  } else if (!busy) {
    statusBar.classList.remove('live');
    updateStatusBar();
  }
}

function applyLoginConfig(cfg) {
  loginConfig = cfg || null;
  if (!cfg) return;
  if (modeBadge) {
    modeBadge.textContent = cfg.mode || 'purecalc';
    modeBadge.className = 'mode-badge mode-' + (cfg.mode || 'purecalc');
    const k = cfg.knobs || {};
    modeBadge.title =
      'OPENCODE_LOGIN_MODE=' +
      (cfg.mode || 'purecalc') +
      (cfg.fallback ? ' · FALLBACK=1' : ' · NO_FALLBACK') +
      (k.SNAP
        ? ` · snap=${k.SNAP} c=${k.COLLECT} st0ms=${k.ST0_MS} multi=${k.MULTI}`
        : '');
  }
  if (modeDesc) {
    const k = cfg.knobs;
    modeDesc.textContent = k
      ? `${cfg.label || 'purecalc'} · snap${k.SNAP}/c${k.COLLECT} · ST0_MS=${k.ST0_MS} · TL×${k.TL_TRIES}∥${k.PARALLEL}`
      : cfg.label || '';
  }
  updateStatusBar();
}

function updateStatusBar() {
  if (!statusBar || busy || liveStatus) return;
  const n = records.length;
  const online = records.filter((r) => r.status === '在线').length;
  const failed = records.filter(
    (r) => r.status === '失败' || r.status === '在线(数据失败)'
  ).length;
  const mode = (loginConfig && loginConfig.mode) || 'purecalc';
  statusBar.hidden = false;
  statusBar.classList.remove('live');
  if (!n) {
    statusBar.textContent = `暂无账号 · 协议模式 ${mode} · 点「协议添加」或「导入测试账号」`;
  } else {
    statusBar.textContent = `${n} 个账号 · ${online} 在线${
      failed ? ` · ${failed} 异常` : ''
    } · 登录模式 ${mode}`;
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

document.getElementById('btn-add-protocol').onclick = async () => {
  const mode = (loginConfig && loginConfig.mode) || 'purecalc';
  const email = window.prompt('Google 邮箱（协议自动登录）');
  if (!email) return;
  const password = window.prompt('密码');
  if (!password) return;
  setBusy(true, `协议登录 · ${mode} · ${email.trim()}`);
  try {
    records =
      (await window.api.addAccount({
        email: email.trim(),
        password,
      })) || records;
    render();
  } catch (e) {
    window.alert(e.message || String(e));
  } finally {
    setBusy(false);
  }
};
document.getElementById('btn-import-txt').onclick = async () => {
  const mode = (loginConfig && loginConfig.label) || 'purecalc（jsdom 纯算 + undici）';
  if (
    !window.confirm(
      `从 测试账号.txt 批量协议登录？\n\n模式：${mode}\n需本机代理可访问 Google（默认 127.0.0.1:7897）`
    )
  ) {
    return;
  }
  setBusy(true, '批量协议登录…');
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
  setBusy(true, '全部刷新中…');
  try {
    records = (await window.api.refreshAll()) || records;
    render();
  } finally {
    setBusy(false);
  }
};

tbody.addEventListener('click', async (e) => {
  const b = e.target.closest('button[data-act]');
  if (!b || b.disabled) return;
  const key = b.dataset.key;
  const act = b.dataset.act;
  const r = findByKey(key);
  if (act === 'login') {
    const mode = (loginConfig && loginConfig.mode) || 'purecalc';
    setBusy(true, `重登 · ${mode} · ${(r && r.email) || key}`);
    try {
      records = (await window.api.loginOne(key)) || records;
      render();
    } catch (err) {
      window.alert(err.message || String(err));
    } finally {
      setBusy(false);
    }
  } else if (act === 'refresh') {
    setBusy(true, `刷新 · ${(r && r.email) || key}`);
    try {
      records = (await window.api.refreshOne(key)) || records;
      render();
    } finally {
      setBusy(false);
    }
  }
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
  try {
    if (typeof window.api.getLoginConfig === 'function') {
      applyLoginConfig(await window.api.getLoginConfig());
    } else {
      applyLoginConfig({
        mode: 'purecalc',
        label: 'purecalc（s100/c300 ST0_MS · 无 Chromium）',
        knobs: {
          SNAP: '100',
          COLLECT: '300',
          MULTI: '0',
          ST0_MS: '1',
          TIMER_PAD: '0',
          COLLECT_PAD: '1',
          FULL_HTML: '0',
          TL_TRIES: '4',
          PARALLEL: '1',
          MI_CANDS: '1',
        },
        fallback: false,
      });
    }
  } catch {
    applyLoginConfig({
      mode: 'purecalc',
      label: 'purecalc（shell mint · s100/c300 · 无 Chromium）',
      knobs: {
        SNAP: '100',
        COLLECT: '300',
        MULTI: '0',
        ST0_MS: '1',
        TIMER_PAD: '0',
        COLLECT_PAD: '1',
        FULL_HTML: '0',
        TL_TRIES: '4',
        PARALLEL: '1',
        MI_CANDS: '1',
      },
      fallback: false,
    });
  }
  records = await window.api.getAccounts();
  render();
  window.api.onUpdate(upsert);
  window.api.onUpdateAll((list) => {
    records = list;
    render();
  });
  if (typeof window.api.onStatus === 'function') {
    window.api.onStatus((text) => setLiveStatus(text));
  }
})();
