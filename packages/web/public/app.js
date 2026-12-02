const state = { entries: [], selectedId: null, tags: [] };
const $ = id => document.getElementById(id);

async function api(path, opts) {
  const res = await fetch(path, { headers: { 'Content-Type': 'application/json' }, ...opts });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || res.statusText);
  return data;
}

async function loadMeta() {
  const meta = await api('/api/meta');
  $('type-filter').innerHTML = '<option value="">All types</option>' + meta.types.map(t => `<option>${t}</option>`).join('');
  $('status-filter').innerHTML = '<option value="">All statuses</option>' + meta.statuses.map(s => `<option>${s}</option>`).join('');
}

async function loadTags() {
  state.tags = await api('/api/tags');
  $('tag-filter').innerHTML = '<option value="">All tags</option>' + state.tags.map(t => `<option>${escapeHtml(t)}</option>`).join('');
}

async function loadEntries() {
  const params = new URLSearchParams();
  const q = $('q').value.trim();
  if (q) params.set('q', q);
  if ($('type-filter').value) params.set('type', $('type-filter').value);
  if ($('status-filter').value) params.set('status', $('status-filter').value);
  if ($('tag-filter').value) params.set('tag', $('tag-filter').value);
  state.entries = await api('/api/entries?' + params);
  renderList();
}

function escapeHtml(s) { return String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }

function renderList() {
  const ul = $('entry-list');
  if (!state.entries.length) { ul.innerHTML = '<li class="empty">No entries match.</li>'; return; }
  ul.innerHTML = state.entries.map(e => `
    <li class="entry-item ${e.id === state.selectedId ? 'active' : ''}" data-id="${e.id}">
      <div><span class="badge ${e.status}">${e.status}</span><span class="badge">${e.type}</span><span class="name">${escapeHtml(e.name)}</span></div>
      <div class="reason">${escapeHtml(e.reason || '(no reason recorded)')}</div>
      <div>${e.tags.map(t => `<span class="tag">#${escapeHtml(t)}</span>`).join(' ')}</div>
    </li>`).join('');
  ul.querySelectorAll('.entry-item').forEach(li => li.addEventListener('click', () => selectEntry(li.dataset.id)));
}

async function selectEntry(id) {
  state.selectedId = id;
  renderList();
  const e = await api('/api/entries/' + id);
  const d = $('detail');
  $('detail-empty').classList.add('hidden');
  d.classList.remove('hidden');
  d.innerHTML = `
    <h2>${escapeHtml(e.name)}</h2>
    <div class="field"><span class="badge ${e.status}">${e.status}</span> <span class="badge">${e.type}</span>
      ${e.tags.map(t => `<span class="tag">#${escapeHtml(t)}</span>`).join(' ')}</div>
    <div class="field"><label>Reason</label><div>${escapeHtml(e.reason || '(none)')}</div></div>
    <div class="field"><label>Created</label><div>${escapeHtml(e.createdAt)}</div></div>
    <div class="field"><label>Updated</label><div>${escapeHtml(e.updatedAt)}</div></div>
    <div class="field"><label>Linked sessions (${e.sessions.length})</label>
      ${e.sessions.length ? e.sessions.map(s => `<div class="history-item"><strong>${escapeHtml(s.name)}</strong><div class="when">${escapeHtml(s.startedAt)}${s.endedAt ? ' → ' + escapeHtml(s.endedAt) : ''}</div>${s.notes ? '<div>' + escapeHtml(s.notes) + '</div>' : ''}</div>`).join('') : '<div class="empty">No sessions linked.</div>'}
    </div>
    <div class="field"><label>History (${e.history.length})</label>
      ${e.history.length ? e.history.map(h => `<div class="history-item"><strong>${escapeHtml(h.action)}</strong>${h.field ? ' · ' + escapeHtml(h.field) : ''}${h.oldValue || h.newValue ? `<div>${escapeHtml(h.oldValue ?? '')} → ${escapeHtml(h.newValue ?? '')}</div>` : ''}${h.reason ? '<div>“' + escapeHtml(h.reason) + '”</div>' : ''}<div class="when">${escapeHtml(h.createdAt)} · ${escapeHtml(h.actor ?? 'system')}</div></div>`).join('') : '<div class="empty">No history.</div>'}
    </div>
    <div class="actions" style="display:flex;gap:0.5rem;margin-top:1rem">
      <button id="edit-btn">Edit</button>
      <button id="delete-btn" class="secondary">Delete</button>
    </div>`;
  $('edit-btn').addEventListener('click', () => openEditModal(e));
  $('delete-btn').addEventListener('click', async () => {
    if (!confirm(`Delete "${e.name}"?`)) return;
    await api('/api/entries/' + e.id, { method: 'DELETE' });
    state.selectedId = null;
    $('detail').classList.add('hidden'); $('detail-empty').classList.remove('hidden');
    await loadTags(); await loadEntries();
  });
}

function openModal(html) {
  $('modal').innerHTML = html;
  $('modal-backdrop').classList.remove('hidden');
}
function closeModal() { $('modal-backdrop').classList.add('hidden'); }
$('modal-backdrop').addEventListener('click', e => { if (e.target === $('modal-backdrop')) closeModal(); });

function openNewModal() {
  openModal(`
    <h3>New entry</h3>
    <label>Type</label><select id="m-type"><option>model</option><option>tool</option><option>prompt</option><option>config</option></select></label>
    <label>Name</label><input id="m-name" required>
    <label>Status</label><select id="m-status"><option>enabled</option><option>disabled</option><option>deprecated</option></select></label>
    <label>Reason</label><textarea id="m-reason" rows="3"></textarea>
    <label>Tags (comma separated)</label><input id="m-tags">
    <div class="error" id="m-error"></div>
    <div class="actions"><button class="secondary" id="m-cancel">Cancel</button><button id="m-save">Save</button></div>`);
  $('m-cancel').addEventListener('click', closeModal);
  $('m-save').addEventListener('click', async () => {
    try {
      await api('/api/entries', { method: 'POST', body: JSON.stringify({
        type: $('m-type').value, name: $('m-name').value, status: $('m-status').value,
        reason: $('m-reason').value, tags: $('m-tags').value.split(',').map(s => s.trim()).filter(Boolean),
      })});
      closeModal(); await loadTags(); await loadEntries();
    } catch (err) { $('m-error').textContent = err.message; }
  });
}

function openEditModal(e) {
  openModal(`
    <h3>Edit entry</h3>
    <label>Name</label><input id="m-name" value="${escapeHtml(e.name)}">
    <label>Status</label><select id="m-status">${['enabled','disabled','deprecated'].map(s => `<option ${s === e.status ? 'selected' : ''}>${s}</option>`).join('')}</select></label>
    <label>Reason</label><textarea id="m-reason" rows="3">${escapeHtml(e.reason)}</textarea></label>
    <label>Tags (comma separated)</label><input id="m-tags" value="${escapeHtml(e.tags.join(', '))}">
    <label>Change reason (for history)</label><input id="m-hreason">
    <div class="error" id="m-error"></div>
    <div class="actions"><button class="secondary" id="m-cancel">Cancel</button><button id="m-save">Save</button></div>`);
  $('m-cancel').addEventListener('click', closeModal);
  $('m-save').addEventListener('click', async () => {
    try {
      await api('/api/entries/' + e.id, { method: 'PATCH', body: JSON.stringify({
        name: $('m-name').value, status: $('m-status').value, reason: $('m-reason').value,
        tags: $('m-tags').value.split(',').map(s => s.trim()).filter(Boolean),
        historyReason: $('m-hreason').value || undefined,
      })});
      closeModal(); await loadTags(); await loadEntries(); await selectEntry(e.id);
    } catch (err) { $('m-error').textContent = err.message; }
  });
}

async function loadSessions() {
  const sessions = await api('/api/sessions');
  const ul = $('session-list');
  if (!sessions.length) { ul.innerHTML = '<li class="empty">No sessions yet.</li>'; return; }
  ul.innerHTML = sessions.map(s => `
    <li class="session-item" data-id="${s.id}">
      <div><strong>${escapeHtml(s.name)}</strong></div>
      <div class="when">${escapeHtml(s.startedAt)}${s.endedAt ? ' → ' + escapeHtml(s.endedAt) : ''}</div>
    </li>`).join('');
  ul.querySelectorAll('.session-item').forEach(li => li.addEventListener('click', () => selectSession(li.dataset.id)));
}

async function selectSession(id) {
  const s = await api('/api/sessions/' + id);
  const d = $('detail');
  $('detail-empty').classList.add('hidden');
  d.classList.remove('hidden');
  d.innerHTML = `
    <h2>${escapeHtml(s.name)}</h2>
    <div class="field"><span class="badge">session</span></div>
    <div class="field"><label>Started</label><div>${escapeHtml(s.startedAt)}</div></div>
    ${s.endedAt ? `<div class="field"><label>Ended</label><div>${escapeHtml(s.endedAt)}</div></div>` : ''}
    ${s.notes ? `<div class="field"><label>Notes</label><div>${escapeHtml(s.notes)}</div></div>` : ''}
    <div class="field"><label>Active entries (${s.entries.length})</label>
      ${s.entries.length ? s.entries.map(e => `<div class="history-item"><strong>${escapeHtml(e.name)}</strong> <span class="badge ${e.status}">${e.status}</span> <span class="badge">${e.type}</span></div>`).join('') : '<div class="empty">No entries attached.</div>'}
    </div>`;
  document.querySelectorAll('.session-item').forEach(li => li.classList.toggle('active', li.dataset.id === id));
}

function openNewSessionModal() {
  openModal(`
    <h3>New session</h3>
    <label>Name</label><input id="s-name" required>
    <label>Notes</label><textarea id="s-notes" rows="2"></textarea>
    <label>Active entries (comma separated ids)</label><input id="s-entries" placeholder="entry-id, entry-id…">
    <div class="error" id="m-error"></div>
    <div class="actions"><button class="secondary" id="m-cancel">Cancel</button><button id="m-save">Save</button></div>`);
  $('m-cancel').addEventListener('click', closeModal);
  $('m-save').addEventListener('click', async () => {
    try {
      const entryIds = $('s-entries').value.split(',').map(x => x.trim()).filter(Boolean);
      await api('/api/sessions', { method: 'POST', body: JSON.stringify({ name: $('s-name').value, notes: $('s-notes').value || undefined, entryIds }) });
      closeModal(); await loadSessions();
    } catch (err) { $('m-error').textContent = err.message; }
  });
}

$('new-session-btn').addEventListener('click', openNewSessionModal);
$('new-btn').addEventListener('click', openNewModal);
$('q').addEventListener('input', () => loadEntries());
$('type-filter').addEventListener('change', loadEntries);
$('status-filter').addEventListener('change', loadEntries);
$('tag-filter').addEventListener('change', loadEntries);

(async () => { await loadMeta(); await loadTags(); await loadEntries(); await loadSessions(); })();
