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
        <button data-act="login" data-key="${key}" title="优先复用有效会话；失效时自动重新认证" ${r.status === '登录中' ? 'disabled' : ''}>快速登录</button>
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

/** Electron sandbox: window.prompt/confirm often no-op. Custom modal instead. */
function showModal({ title, message, fields, okText, cancelText }) {
  return new Promise((resolve) => {
    const root = document.getElementById('modal-root');
    const titleEl = document.getElementById('modal-title');
    const msgEl = document.getElementById('modal-msg');
    const fieldsEl = document.getElementById('modal-fields');
    const okBtn = document.getElementById('modal-ok');
    const cancelBtn = document.getElementById('modal-cancel');
    if (!root || !titleEl || !fieldsEl || !okBtn || !cancelBtn) {
      resolve(null);
      return;
    }
    titleEl.textContent = title || '';
    if (message) {
      msgEl.hidden = false;
      msgEl.textContent = message;
    } else {
      msgEl.hidden = true;
      msgEl.textContent = '';
    }
    fieldsEl.innerHTML = '';
    const inputs = [];
    for (const f of fields || []) {
      const lab = document.createElement('label');
      lab.textContent = f.label || '';
      let inp;
      if (f.type === 'textarea') {
        inp = document.createElement('textarea');
        inp.rows = f.rows || 8;
        inp.spellcheck = false;
        if (f.placeholder) inp.placeholder = f.placeholder;
        if (f.value != null) inp.value = String(f.value);
      } else {
        inp = document.createElement('input');
        inp.type = f.type || 'text';
        if (f.placeholder) inp.placeholder = f.placeholder;
        if (f.value != null) inp.value = String(f.value);
        if (f.autocomplete) inp.autocomplete = f.autocomplete;
      }
      inp.name = f.name || '';
      if (f.className) inp.className = f.className;
      lab.appendChild(inp);
      fieldsEl.appendChild(lab);
      inputs.push({ name: f.name, el: inp, kind: f.type || 'text' });
    }
    okBtn.textContent = okText || '确定';
    cancelBtn.textContent = cancelText || '取消';
    root.hidden = false;

    const cleanup = () => {
      root.hidden = true;
      okBtn.onclick = null;
      cancelBtn.onclick = null;
      root.querySelector('[data-modal-dismiss]')?.removeEventListener(
        'click',
        onCancel
      );
      document.removeEventListener('keydown', onKey);
    };
    const onCancel = () => {
      cleanup();
      resolve(null);
    };
    const onOk = () => {
      const out = {};
      for (const { name, el } of inputs) out[name] = el.value;
      cleanup();
      resolve(out);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') onCancel();
      // Enter submits single-line inputs only; textarea keeps newlines
      if (
        e.key === 'Enter' &&
        !e.shiftKey &&
        e.target?.tagName === 'INPUT'
      ) {
        e.preventDefault();
        onOk();
      }
    };
    okBtn.onclick = onOk;
    cancelBtn.onclick = onCancel;
    root.querySelector('[data-modal-dismiss]')?.addEventListener('click', onCancel);
    document.addEventListener('keydown', onKey);
    // focus first field
    queueMicrotask(() => inputs[0]?.el?.focus?.());
  });
}

function showAlert(message) {
  return showModal({
    title: '提示',
    message: String(message || ''),
    fields: [],
    okText: '知道了',
    cancelText: '关闭',
  });
}

function showConfirm(message) {
  return showModal({
    title: '确认',
    message: String(message || ''),
    fields: [],
    okText: '确定',
    cancelText: '取消',
  }).then((v) => v !== null);
}

document.getElementById('btn-add-protocol').onclick = async () => {
  const mode = (loginConfig && loginConfig.mode) || 'purecalc';
  const form = await showModal({
    title: '协议添加账号',
    message:
      `模式：${mode}\n一行一个：email----password\n可粘贴多行同时登录（4 个短横线分隔）`,
    fields: [
      {
        name: 'bulk',
        label: '账号列表',
        type: 'textarea',
        rows: 10,
        className: 'bulk-accounts',
        placeholder:
          'user1@gmail.com----pass1\nuser2@gmail.com----pass2\nuser3@gmail.com----pass3',
      },
    ],
    okText: '开始登录',
  });
  if (!form) return;
  const text = (form.bulk || '').trim();
  if (!text) {
    await showAlert('请粘贴账号，格式：email----password（一行一个）');
    return;
  }
  // 单行也走 bulk（主进程解析）；无 ---- 时按「整行邮箱 + 空密码」会失败并提示
  const lineCount = text.split(/\r?\n/).filter((l) => l.trim()).length;
  setBusy(
    true,
    lineCount > 1
      ? `粘贴批量登录 · ${mode} · ${lineCount} 行…`
      : `协议登录 · ${mode}`
  );
  try {
    if (typeof window.api.addAccountsBulk === 'function') {
      records = (await window.api.addAccountsBulk(text)) || records;
    } else {
      // 旧 preload 兜底：仅支持单行 user----pass
      const m = text.match(/^(.+?)----+(.*)$/m);
      if (!m) throw new Error('格式：email----password');
      records =
        (await window.api.addAccount({
          email: m[1].trim(),
          password: m[2].trim(),
        })) || records;
    }
    render();
  } catch (e) {
    await showAlert(e.message || String(e));
  } finally {
    setBusy(false);
  }
};
document.getElementById('btn-import-txt').onclick = async () => {
  const mode = (loginConfig && loginConfig.label) || 'purecalc（jsdom 纯算 + undici）';
  const ok = await showConfirm(
    `从 测试账号.txt 批量协议登录？\n\n模式：${mode}\n需本机代理可访问 Google（默认 127.0.0.1:7897）`
  );
  if (!ok) return;
  setBusy(true, '批量协议登录…');
  try {
    records = (await window.api.importAccountsTxt()) || records;
    render();
  } catch (e) {
    await showAlert(e.message || String(e));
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
    setBusy(true, `快速登录 · ${mode} · ${(r && r.email) || key}`);
    try {
      records = (await window.api.loginOne(key)) || records;
      render();
    } catch (err) {
      await showAlert(err.message || String(err));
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
    const form = await showModal({
      title: `编辑备注 — ${label}`,
      fields: [
        {
          name: 'note',
          label: '备注',
          type: 'text',
          value: cur,
          placeholder: '可选备注',
        },
      ],
      okText: '保存',
    });
    if (form !== null) {
      const v = form.note || '';
      window.api.setNote(key, v);
      if (r) {
        r.note = v || undefined;
        render();
      }
    }
  } else if (act === 'delete') {
    const label = (r && r.email) || key;
    const ok = await showConfirm(`确定删除账号？\n${label}`);
    if (!ok) return;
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
