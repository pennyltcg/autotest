const TOKEN_KEY = 'quick_vis_ui_token';

function getToken() {
  return document.getElementById('token').value.trim();
}

function authHeaders() {
  const t = getToken();
  const h = { Accept: 'application/json' };
  if (t) h.Authorization = `Bearer ${t}`;
  return h;
}

async function api(path, opts = {}) {
  const r = await fetch(path, {
    ...opts,
    headers: { ...authHeaders(), ...opts.headers },
  });
  const ct = r.headers.get('content-type') || '';
  if (ct.includes('application/json')) {
    const j = await r.json();
    if (!r.ok) throw new Error(j.error || r.statusText);
    return j;
  }
  if (!r.ok) throw new Error(await r.text());
  return r;
}

function sensitiveKey(k) {
  return /password|token|secret/i.test(k);
}

/** Postman env 中明確為數字的欄位（Fund Transfer 測試金額） */
function numericAmountKey(k) {
  return k === 'testAddAmount' || k === 'testDeductAmount';
}

/** 14.Game_Logout：collection 以字串 "ON" / 其他 分支 */
function gameLogOutSupportedKey(k) {
  return k === 'gameLogOutSupported';
}

let currentRunnerId = null;
let templateObj = null;

async function refreshRunners() {
  const data = await api('/api/config');
  const sel = document.getElementById('runner');
  sel.innerHTML = '';
  for (const r of data.runners) {
    const o = document.createElement('option');
    o.value = r.id;
    o.textContent = r.label || r.id;
    sel.appendChild(o);
  }
  if (data.runners.length) {
    currentRunnerId = data.runners[0].id;
    sel.value = currentRunnerId;
  }
}

function renderForm() {
  const root = document.getElementById('formRoot');
  root.innerHTML = '';
  if (!templateObj || !Array.isArray(templateObj.values)) return;
  for (const v of templateObj.values) {
    const div = document.createElement('div');
    div.className = 'field';
    const lab = document.createElement('label');
    lab.textContent = v.key;
    const inp = document.createElement('input');
    inp.name = v.key;
    inp.value = v.value != null ? String(v.value) : '';
    if (gameLogOutSupportedKey(v.key)) {
      const sel = document.createElement('select');
      sel.name = v.key;
      for (const opt of ['OFF', 'ON']) {
        const o = document.createElement('option');
        o.value = opt;
        o.textContent = opt;
        sel.appendChild(o);
      }
      sel.value = String(v.value || 'OFF').toUpperCase() === 'ON' ? 'ON' : 'OFF';
      div.appendChild(lab);
      div.appendChild(sel);
      root.appendChild(div);
      continue;
    }
    if (sensitiveKey(v.key)) {
      inp.type = 'password';
    } else if (numericAmountKey(v.key)) {
      inp.type = 'number';
      inp.step = 'any';
      inp.inputMode = 'decimal';
    } else {
      inp.type = 'text';
    }
    div.appendChild(lab);
    div.appendChild(inp);
    root.appendChild(div);
  }
  root.querySelectorAll('input, select').forEach((el) => {
    el.addEventListener('input', updateSummary);
    el.addEventListener('change', updateSummary);
  });
  updateSummary();
}

function collectOverrides() {
  const o = {};
  document.querySelectorAll('#formRoot input, #formRoot select').forEach((el) => {
    o[el.name] = el.value;
  });
  return o;
}

function updateSummary() {
  const flat = collectOverrides();
  const masked = {};
  for (const [k, v] of Object.entries(flat)) {
    masked[k] = sensitiveKey(k) ? '***' : v;
  }
  document.getElementById('summary').textContent = JSON.stringify(masked, null, 2);
}

async function loadTemplate() {
  const id = document.getElementById('runner').value;
  currentRunnerId = id;
  const r = await fetch(`/api/runners/${encodeURIComponent(id)}/template`, { headers: authHeaders() });
  if (!r.ok) {
    const j = await r.json().catch(() => ({}));
    throw new Error(j.error || r.statusText);
  }
  templateObj = await r.json();
  renderForm();
}

async function saveTemplate() {
  const id = document.getElementById('runner').value;
  const overrides = collectOverrides();
  const values = templateObj.values.map((row) => ({
    ...row,
    value: Object.prototype.hasOwnProperty.call(overrides, row.key) ? overrides[row.key] : row.value,
  }));
  const body = { ...templateObj, values };
  await api(`/api/runners/${encodeURIComponent(id)}/template`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  alert('範本已儲存');
}

async function blobUrl(path) {
  const r = await fetch(path, { headers: authHeaders() });
  if (!r.ok) return null;
  const blob = await r.blob();
  return URL.createObjectURL(blob);
}

async function refreshArtifacts() {
  const id = currentRunnerId;
  if (!id) return;
  const base = `/api/runners/${encodeURIComponent(id)}/artifacts/`;
  const reportA = document.getElementById('linkReport');
  const old = reportA.dataset.blobUrl;
  if (old) URL.revokeObjectURL(old);
  const reportUrl = await blobUrl(`${base}newman-report.html`);
  if (reportUrl) {
    reportA.href = reportUrl;
    reportA.dataset.blobUrl = reportUrl;
    reportA.style.display = '';
  } else {
    reportA.style.display = 'none';
  }
  for (const [slug, elId] of [
    ['1', 'img1'],
    ['15', 'img15'],
    ['16', 'img16'],
  ]) {
    const img = document.getElementById(elId);
    const prev = img.dataset.blobUrl;
    if (prev) URL.revokeObjectURL(prev);
    const u = await blobUrl(`${base}game-launch-${slug}-snapshot.png`);
    img.src = u || '';
    img.dataset.blobUrl = u || '';
  }
}

async function pollRun(runId) {
  const statusEl = document.getElementById('runStatus');
  const logBox = document.getElementById('logBox');
  const tick = async () => {
    const data = await api(`/api/runs/${encodeURIComponent(runId)}`);
    statusEl.textContent = `狀態: ${data.status} exit=${data.exitCode}`;
    logBox.textContent = data.log || '';
    if (data.status === 'running') {
      setTimeout(tick, 800);
    } else {
      await refreshArtifacts();
    }
  };
  await tick();
}

async function runExecute() {
  const id = document.getElementById('runner').value;
  currentRunnerId = id;
  const values = collectOverrides();
  document.getElementById('runStatus').textContent = '送出中…';
  document.getElementById('logBox').textContent = '';
  const { runId } = await api(`/api/runners/${encodeURIComponent(id)}/run`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ values }),
  });
  await pollRun(runId);
}

document.getElementById('runner').addEventListener('change', () => {
  currentRunnerId = document.getElementById('runner').value;
});

document.getElementById('loadTpl').addEventListener('click', () => {
  loadTemplate().catch((e) => alert(e.message));
});
document.getElementById('saveTpl').addEventListener('click', () => {
  saveTemplate().catch((e) => alert(e.message));
});
document.getElementById('runBtn').addEventListener('click', () => {
  runExecute().catch((e) => alert(e.message));
});

const saved = localStorage.getItem(TOKEN_KEY);
if (saved) document.getElementById('token').value = saved;
document.getElementById('token').addEventListener('change', () => {
  localStorage.setItem(TOKEN_KEY, document.getElementById('token').value);
});

refreshRunners()
  .then(() => loadTemplate())
  .catch((e) => console.error(e));
