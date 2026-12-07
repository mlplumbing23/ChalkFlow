/**
 * ChalkFlow workspace: projects, open tabs, recently closed tabs, and per-project history (checkpoints).
 * Depends on: Store (store.js), Templates (templates.js), ChalkBoard (board.js).
 */
const Workspace = (() => {
  const AUTOSAVE_MS = 1500;
  const AUTO_CHECKPOINT_MS = 10 * 60 * 1000; // add an automatic checkpoint at most every 10 minutes of edits
  const MAX_HISTORY = 40;
  const MAX_RECENTLY_CLOSED = 12;
  const TAB_COLORS = ['#86efac', '#fde047', '#7dd3fc', '#fda4af', '#d8b4fe', '#fdba74', '#67e8f9'];

  let ws = { openTabs: [], activeId: null, recentlyClosed: [] };
  let projects = [];          // metadata of every project
  let active = null;          // full project object that is loaded into the board
  let lastSavedJson = '';
  let saveChain = Promise.resolve();
  let drawerTab = 'projects';
  let drawerOpen = false;
  let projectFilter = '';

  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const uid = p => `${p}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  const clone = o => JSON.parse(JSON.stringify(o));

  function timeAgo(ts) {
    if (!ts) return '';
    const s = Math.round((Date.now() - ts) / 1000);
    if (s < 45) return 'just now';
    if (s < 3600) return `${Math.round(s / 60)} min ago`;
    if (s < 86400) return `${Math.round(s / 3600)} h ago`;
    if (s < 86400 * 7) return `${Math.round(s / 86400)} d ago`;
    return new Date(ts).toLocaleDateString();
  }
  const fmtTime = ts => new Date(ts).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

  function setStatus(text) { const el = $('saveStatus'); if (el) el.textContent = text; }

  // ---------------------------------------------------------------- boot
  async function init() {
    const mode = await Store.init();
    $('storageMode').textContent = mode === 'server' ? 'Saved to disk (data/)' : 'Saved in this browser';
    ws = await Store.getWorkspace();
    projects = await Store.listProjects();

    const known = new Set(projects.map(p => p.id));
    ws.openTabs = ws.openTabs.filter(id => known.has(id));
    ws.recentlyClosed = (ws.recentlyClosed || []).filter(r => known.has(r.id));

    if (!projects.length) {
      await createProject({ templateId: 'blank', name: 'Untitled project' });
    } else if (!ws.openTabs.length) {
      const latest = [...projects].sort((a, b) => b.updatedAt - a.updatedAt)[0];
      await openProject(latest.id);
    } else {
      await openProject(ws.activeId && ws.openTabs.includes(ws.activeId) ? ws.activeId : ws.openTabs[0]);
    }

    setInterval(autosaveTick, AUTOSAVE_MS);
    setInterval(() => { if (drawerOpen) renderDrawer(); }, 30000);
    document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });
    window.addEventListener('beforeunload', () => { flush(); });
    window.addEventListener('keydown', e => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); checkpoint('Saved checkpoint', true); }
    });
  }

  // ---------------------------------------------------------------- saving
  function queueSave(fn) {
    saveChain = saveChain.then(fn).catch(err => { console.error(err); setStatus('Save failed — retrying'); lastSavedJson = ''; });
    return saveChain;
  }

  function autosaveTick() {
    if (!active) return;
    const json = JSON.stringify(ChalkBoard.serialize());
    if (json === lastSavedJson) return;
    persist(json);
  }

  function persist(json) {
    if (!active) return saveChain;
    json = json || JSON.stringify(ChalkBoard.serialize());
    lastSavedJson = json;
    active.board = JSON.parse(json);
    active.updatedAt = Date.now();
    maybeAutoCheckpoint();
    const snapshot = active;
    setStatus('Saving…');
    return queueSave(async () => {
      await Store.saveProject(snapshot);
      updateMeta(snapshot);
      setStatus(`Saved ${new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`);
    });
  }

  function flush() {
    if (!active) return saveChain;
    const json = JSON.stringify(ChalkBoard.serialize());
    if (json !== lastSavedJson) return persist(json);
    return saveChain;
  }

  function updateMeta(p) {
    const m = { id: p.id, name: p.name, color: p.color, template: p.template, isExample: !!p.isExample, createdAt: p.createdAt, updatedAt: p.updatedAt, historyCount: (p.history || []).length };
    const i = projects.findIndex(x => x.id === p.id);
    if (i >= 0) projects[i] = m; else projects.push(m);
    if (drawerOpen) renderDrawer();
  }

  async function saveWorkspace() {
    ws.activeId = active ? active.id : null;
    await queueSave(() => Store.saveWorkspace(ws));
  }

  // ---------------------------------------------------------------- history / checkpoints
  function boardChangedSince(cp) {
    return !cp || JSON.stringify(cp.board) !== JSON.stringify(active.board);
  }

  function pushCheckpoint(label, kind = 'auto') {
    active.history = active.history || [];
    const board = clone(active.board || ChalkBoard.serialize());
    active.history.push({ id: uid('cp'), at: Date.now(), label, kind, board, stats: ChalkBoard.stats(board) });
    if (active.history.length > MAX_HISTORY) active.history.splice(0, active.history.length - MAX_HISTORY);
  }

  function maybeAutoCheckpoint() {
    const h = active.history || [];
    const last = h[h.length - 1];
    if (!last || Date.now() - last.at > AUTO_CHECKPOINT_MS) {
      if (boardChangedSince(last)) pushCheckpoint('Auto checkpoint', 'auto');
    }
  }

  async function checkpoint(label = 'Saved checkpoint', announce = false) {
    if (!active) return;
    active.board = ChalkBoard.serialize();
    pushCheckpoint(label, 'manual');
    await persist(JSON.stringify(active.board));
    if (announce) showToast(`Checkpoint saved in "${active.name}" history`, 'success');
    if (drawerOpen) renderDrawer();
  }

  async function restoreCheckpoint(cpId) {
    const cp = (active.history || []).find(c => c.id === cpId);
    if (!cp) return;
    active.board = ChalkBoard.serialize();
    pushCheckpoint('Before restore', 'system');
    ChalkBoard.load(cp.board);
    await persist();
    showToast(`Restored checkpoint from ${fmtTime(cp.at)}`, 'success');
    renderDrawer();
  }

  async function openCheckpointAsCopy(cpId) {
    const cp = (active.history || []).find(c => c.id === cpId);
    if (!cp) return;
    await createProject({ templateId: active.template, name: `${active.name} — ${fmtTime(cp.at)}`, board: cp.board });
  }

  // ---------------------------------------------------------------- projects & tabs
  async function createProject({ templateId = 'blank', name, board, isExample = false, id } = {}) {
    const tpl = Templates.get(templateId);
    const now = Date.now();
    const project = {
      id: id || uid('p'),
      name: (name || '').trim() || 'Untitled project',
      color: tpl.example ? tpl.color : TAB_COLORS[projects.length % TAB_COLORS.length],
      template: tpl.id,
      isExample,
      createdAt: now,
      updatedAt: now,
      board: board ? clone(board) : tpl.build(),
      history: []
    };
    await queueSave(() => Store.saveProject(project));
    updateMeta(project);
    await openProject(project.id, project);
    return project;
  }

  async function openProject(id, preloaded) {
    if (active && active.id === id) { renderTabs(); return; }
    if (active) await flush();
    const project = preloaded || await Store.getProject(id);
    if (!project) { showToast('That project could not be found', 'info'); return; }
    active = project;
    if (!ws.openTabs.includes(id)) ws.openTabs.push(id);
    ws.recentlyClosed = ws.recentlyClosed.filter(r => r.id !== id);

    ChalkBoard.load(project.board);
    lastSavedJson = JSON.stringify(ChalkBoard.serialize());
    $('projectNameInput').value = project.name;
    $('exampleBadge').classList.toggle('hidden', !project.isExample);
    $('emptyState').classList.add('hidden');
    document.title = `${project.name} — ChalkFlow`;
    setStatus(`Last edited ${timeAgo(project.updatedAt)}`);
    renderTabs();
    if (drawerOpen) renderDrawer();
    await saveWorkspace();
  }

  async function closeTab(id, ev) {
    if (ev) ev.stopPropagation();
    const idx = ws.openTabs.indexOf(id);
    if (idx < 0) return;
    const meta = projects.find(p => p.id === id);

    if (active && active.id === id) {
      await flush();
      const h = active.history || [];
      if (boardChangedSince(h[h.length - 1])) { pushCheckpoint('Tab closed', 'system'); await queueSave(() => Store.saveProject(active)); updateMeta(active); }
    }

    ws.openTabs.splice(idx, 1);
    if (meta) {
      ws.recentlyClosed = [{ id, name: meta.name, color: meta.color, closedAt: Date.now() }, ...ws.recentlyClosed.filter(r => r.id !== id)].slice(0, MAX_RECENTLY_CLOSED);
    }

    if (active && active.id === id) {
      active = null;
      const next = ws.openTabs[Math.min(idx, ws.openTabs.length - 1)];
      if (next) await openProject(next);
      else showEmptyState();
    }
    renderTabs();
    if (drawerOpen) renderDrawer();
    await saveWorkspace();
  }

  function showEmptyState() {
    $('emptyState').classList.remove('hidden');
    $('projectNameInput').value = '';
    $('exampleBadge').classList.add('hidden');
    document.title = 'ChalkFlow';
    setStatus('No project open');
    ChalkBoard.load(ChalkBoard.empty());
    lastSavedJson = '';
  }

  async function renameActive(name) {
    if (!active) return;
    const clean = name.trim() || 'Untitled project';
    if (clean === active.name) return;
    active.name = clean;
    $('projectNameInput').value = clean;
    document.title = `${clean} — ChalkFlow`;
    active.updatedAt = Date.now();
    await queueSave(() => Store.saveProject(active));
    updateMeta(active);
    renderTabs();
  }

  async function duplicateProject(id) {
    if (active && active.id === id) await flush();
    const src = await Store.getProject(id);
    if (!src) return;
    await createProject({ templateId: src.template, name: `Copy of ${src.name}`, board: src.board });
    showToast(`Duplicated "${src.name}"`, 'success');
  }

  async function trashProject(id) {
    const meta = projects.find(p => p.id === id);
    if (!meta) return;
    const where = Store.mode === 'server' ? 'data/trash folder' : 'browser trash';
    if (!confirm(`Move "${meta.name}" to the ${where}? It will disappear from your projects list.`)) return;
    if (ws.openTabs.includes(id)) await closeTab(id);
    ws.recentlyClosed = ws.recentlyClosed.filter(r => r.id !== id);
    await queueSave(() => Store.trashProject(id));
    projects = projects.filter(p => p.id !== id);
    await saveWorkspace();
    renderTabs();
    renderDrawer();
    showToast(`Moved "${meta.name}" to trash`, 'info');
  }

  async function openExample(templateId) {
    const tpl = Templates.get(templateId);
    const id = `example-${tpl.id}`;
    const existing = projects.find(p => p.id === id);
    if (existing) return openProject(id);
    await createProject({ templateId: tpl.id, name: `${tpl.name} (example)`, isExample: true, id });
  }

  async function resetExample(id) {
    const meta = projects.find(p => p.id === id);
    if (!meta || !meta.isExample) return;
    if (!confirm(`Reset "${meta.name}" to its original content? Your edits stay in its history.`)) return;
    if (!active || active.id !== id) await openProject(id);
    active.board = ChalkBoard.serialize();
    pushCheckpoint('Before reset', 'system');
    ChalkBoard.load(Templates.get(meta.template).build());
    await persist();
    showToast('Example reset', 'success');
  }

  function exportActive() {
    if (!active) return;
    flush();
    const data = { ...clone(active), exportedAt: Date.now(), app: 'ChalkFlow' };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${active.name.replace(/[^\w\- ]+/g, '').trim() || 'project'}.chalkflow.json`;
    document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  function importProject() {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json';
    input.onchange = async () => {
      const file = input.files[0];
      if (!file) return;
      try {
        const data = JSON.parse(await file.text());
        if (!data.board) throw new Error('No board in file');
        await createProject({ templateId: data.template || 'blank', name: data.name || file.name, board: data.board });
        showToast(`Imported "${data.name || file.name}"`, 'success');
      } catch (err) {
        showToast(`Could not import: ${err.message}`, 'info');
      }
    };
    input.click();
  }

  // ---------------------------------------------------------------- rendering: tabs
  function renderTabs() {
    const bar = $('projectTabs');
    const byId = Object.fromEntries(projects.map(p => [p.id, p]));
    bar.innerHTML = ws.openTabs.map(id => {
      const p = byId[id] || { name: 'Loading…', color: '#78716c' };
      const isActive = active && active.id === id;
      return `
        <div class="cf-tab ${isActive ? 'is-active' : ''}" onclick="Workspace.openProject('${id}')" onauxclick="if(event.button===1)Workspace.closeTab('${id}', event)" title="${esc(p.name)}">
          <span class="cf-tab__dot" style="background:${esc(p.color)}"></span>
          <span class="cf-tab__label">${esc(p.name)}</span>
          ${p.isExample ? '<span class="cf-tag cf-tag--muted" style="font-size:9px;padding:0 4px">Example</span>' : ''}
          <span class="cf-tab__close" onclick="Workspace.closeTab('${id}', event)" title="Close tab">×</span>
        </div>`;
    }).join('') + `<button class="cf-tab cf-tab--new" onclick="Workspace.showNewProject()" title="New project">+</button>`;
  }

  // ---------------------------------------------------------------- rendering: drawer
  function toggleDrawer(tab) {
    if (drawerOpen && (!tab || tab === drawerTab)) { closeDrawer(); return; }
    drawerTab = tab || drawerTab;
    drawerOpen = true;
    $('projectsDrawer').classList.remove('hidden');
    renderDrawer();
  }

  function closeDrawer() {
    drawerOpen = false;
    $('projectsDrawer').classList.add('hidden');
  }

  function renderDrawer() {
    document.querySelectorAll('[data-drawer-tab]').forEach(b => b.classList.toggle('is-active', b.dataset.drawerTab === drawerTab));
    $('drawerBody').innerHTML = drawerTab === 'history' ? historyHtml() : projectsHtml();
    const search = $('projectSearch');
    if (search) {
      search.value = projectFilter;
      search.oninput = () => { projectFilter = search.value; $('projectList').innerHTML = projectRowsHtml(); };
    }
  }

  function projectRowsHtml() {
    const q = projectFilter.trim().toLowerCase();
    const list = projects
      .filter(p => !p.isExample)
      .filter(p => !q || p.name.toLowerCase().includes(q))
      .sort((a, b) => b.updatedAt - a.updatedAt);
    if (!list.length) return `<p class="cf-hint" style="padding:8px 4px">${q ? 'No projects match.' : 'No projects yet.'}</p>`;
    return list.map(p => projectRowHtml(p)).join('');
  }

  function projectRowHtml(p) {
    const isOpen = ws.openTabs.includes(p.id);
    const isActive = active && active.id === p.id;
    return `
      <div class="cf-card ${isActive ? 'is-active' : ''} group" style="cursor:pointer" onclick="Workspace.openProject('${p.id}')">
        <div class="flex items-center gap-2">
          <span class="cf-tab__dot" style="background:${esc(p.color)}"></span>
          <span class="text-xs font-semibold text-stone-100 truncate flex-1">${esc(p.name)}</span>
          ${isOpen ? `<span class="text-[10px] font-mono text-emerald-300">${isActive ? 'active' : 'open'}</span>` : ''}
        </div>
        <div class="flex items-center justify-between mt-1.5">
          <span class="text-[10px] text-stone-500">Edited ${timeAgo(p.updatedAt)} · ${p.historyCount || 0} checkpoints</span>
          <span class="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
            ${p.isExample ? `<button class="cf-btn cf-btn--ghost cf-btn--sm" onclick="event.stopPropagation();Workspace.resetExample('${p.id}')" title="Reset to original">Reset</button>` : ''}
            <button class="cf-btn cf-btn--ghost cf-btn--sm" onclick="event.stopPropagation();Workspace.duplicateProject('${p.id}')" title="Duplicate">Duplicate</button>
            <button class="cf-btn cf-btn--ghost cf-btn--sm" style="color:#fda4af" onclick="event.stopPropagation();Workspace.trashProject('${p.id}')" title="Move to trash">Trash</button>
          </span>
        </div>
      </div>`;
  }

  function projectsHtml() {
    const openRows = ws.openTabs.map(id => projects.find(p => p.id === id)).filter(Boolean);
    const examples = Templates.examples();
    const exampleRows = examples.map(t => {
      const existing = projects.find(p => p.id === `example-${t.id}`);
      if (existing) return projectRowHtml(existing);
      return `
        <div class="cf-card" style="cursor:pointer" onclick="Workspace.openExample('${t.id}')">
          <div class="flex items-center gap-2">
            <span class="cf-tab__dot" style="background:${esc(t.color)}"></span>
            <span class="text-xs font-semibold text-stone-100 flex-1">${esc(t.name)}</span>
            <span class="cf-tag cf-tag--muted">Example</span>
          </div>
          <p class="text-[10px] text-stone-500 mt-1">${esc(t.description)}</p>
        </div>`;
    }).join('');

    return `
      <div class="flex gap-2 mb-3">
        <button class="cf-btn cf-btn--primary flex-1 justify-center" onclick="Workspace.showNewProject()">+ New project</button>
        <button class="cf-btn" onclick="Workspace.importProject()" title="Import a .chalkflow.json file">Import</button>
      </div>
      <input id="projectSearch" class="cf-input mb-3" placeholder="Search projects…">

      <div class="cf-eyebrow mb-1.5">Open tabs · ${openRows.length}</div>
      <div class="space-y-1 mb-4">
        ${openRows.length ? openRows.map(p => `
          <div class="flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-white/5 cursor-pointer ${active && active.id === p.id ? 'bg-white/5' : ''}" onclick="Workspace.openProject('${p.id}')">
            <span class="cf-tab__dot" style="background:${esc(p.color)}"></span>
            <span class="text-xs text-stone-200 truncate flex-1">${esc(p.name)}</span>
            <span class="cf-tab__close" onclick="event.stopPropagation();Workspace.closeTab('${p.id}', event)" title="Close tab">×</span>
          </div>`).join('') : '<p class="cf-hint px-1">No open tabs.</p>'}
      </div>

      <div class="cf-eyebrow mb-1.5">All projects</div>
      <div id="projectList" class="space-y-2 mb-4">${projectRowsHtml()}</div>

      ${ws.recentlyClosed.length ? `
        <div class="cf-eyebrow mb-1.5 flex items-center justify-between">
          <span>Recently closed</span>
          <button class="text-[10px] text-stone-500 hover:text-stone-300 normal-case tracking-normal" onclick="Workspace.clearRecentlyClosed()">Clear</button>
        </div>
        <div class="space-y-1 mb-4">
          ${ws.recentlyClosed.map(r => `
            <div class="flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-white/5 cursor-pointer" onclick="Workspace.openProject('${r.id}')" title="Reopen">
              <span class="cf-tab__dot" style="background:${esc(r.color)};opacity:.6"></span>
              <span class="text-xs text-stone-400 truncate flex-1">${esc(r.name)}</span>
              <span class="text-[10px] text-stone-500">${timeAgo(r.closedAt)} ↺</span>
            </div>`).join('')}
        </div>` : ''}

      ${examples.length ? `
        <div class="cf-eyebrow mb-1.5">Examples (for reference)</div>
        <div class="space-y-2">${exampleRows}</div>` : ''}
    `;
  }

  function historyHtml() {
    if (!active) return '<p class="cf-hint">Open a project to see its history.</p>';
    const h = [...(active.history || [])].reverse();
    const kindLabel = { manual: 'cf-tag', auto: 'cf-tag cf-tag--muted', system: 'cf-tag cf-tag--muted' };
    return `
      <div class="mb-3">
        <div class="text-xs font-semibold text-stone-100 truncate">${esc(active.name)}</div>
        <div class="text-[10px] text-stone-500 mt-0.5">Created ${fmtTime(active.createdAt)} · edited ${timeAgo(active.updatedAt)}</div>
      </div>
      <div class="flex gap-2 mb-4">
        <button class="cf-btn cf-btn--accent flex-1 justify-center" onclick="Workspace.promptCheckpoint()">Save checkpoint <span class="font-mono text-[10px] opacity-70">Ctrl+S</span></button>
        <button class="cf-btn" onclick="Workspace.exportActive()" title="Download this project as a file">Export</button>
      </div>
      <p class="cf-hint mb-3">Checkpoints are saved automatically every 10 minutes of edits, when you close a tab, and before a restore. Restoring first saves the current state, so nothing is lost.</p>
      <div class="cf-eyebrow mb-1.5">Checkpoints · ${h.length}</div>
      <div class="space-y-2">
        ${h.length ? h.map(cp => `
          <div class="cf-card group">
            <div class="flex items-center justify-between gap-2">
              <span class="text-xs font-semibold text-stone-100 truncate">${esc(cp.label)}</span>
              <span class="${kindLabel[cp.kind] || 'cf-tag cf-tag--muted'}">${cp.kind || 'auto'}</span>
            </div>
            <div class="text-[10px] text-stone-500 mt-1 font-mono">${fmtTime(cp.at)} · ${cp.stats ? `${cp.stats.items} items · ${cp.stats.arrows} arrows · ${cp.stats.strokes} strokes` : ''}</div>
            <div class="flex gap-1 mt-2">
              <button class="cf-btn cf-btn--sm" onclick="Workspace.restoreCheckpoint('${cp.id}')">Restore</button>
              <button class="cf-btn cf-btn--ghost cf-btn--sm" onclick="Workspace.openCheckpointAsCopy('${cp.id}')">Open as copy</button>
            </div>
          </div>`).join('') : '<p class="cf-hint">No checkpoints yet. Press Ctrl+S or "Save checkpoint" to mark a version.</p>'}
      </div>
    `;
  }

  // ---------------------------------------------------------------- new project modal
  let selectedTemplate = 'blank';

  function showNewProject() {
    selectedTemplate = 'blank';
    $('newProjectName').value = '';
    renderTemplatePicker();
    $('newProjectModal').classList.remove('hidden');
    setTimeout(() => $('newProjectName').focus(), 30);
  }

  function hideNewProject() { $('newProjectModal').classList.add('hidden'); }

  function renderTemplatePicker() {
    $('templatePicker').innerHTML = Templates.list.map(t => `
      <button class="cf-card text-left ${t.id === selectedTemplate ? 'is-active' : ''}" onclick="Workspace.pickTemplate('${t.id}')">
        <div class="flex items-center gap-2">
          <span class="cf-tab__dot" style="background:${esc(t.color)}"></span>
          <span class="text-xs font-semibold text-stone-100">${esc(t.name)}</span>
          ${t.example ? '<span class="cf-tag cf-tag--muted">Example</span>' : ''}
        </div>
        <p class="text-[11px] text-stone-400 mt-1 leading-snug">${esc(t.description)}</p>
      </button>`).join('');
  }

  function pickTemplate(id) { selectedTemplate = id; renderTemplatePicker(); }

  async function confirmNewProject() {
    const name = $('newProjectName').value.trim() || (selectedTemplate === 'blank' ? 'Untitled project' : `${Templates.get(selectedTemplate).name} copy`);
    hideNewProject();
    await createProject({ templateId: selectedTemplate, name });
    closeDrawer();
  }

  function promptCheckpoint() {
    const label = prompt('Name this checkpoint:', `Checkpoint ${new Date().toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}`);
    if (label !== null) checkpoint(label.trim() || 'Saved checkpoint', true);
  }

  async function clearRecentlyClosed() {
    ws.recentlyClosed = [];
    await saveWorkspace();
    renderDrawer();
  }

  return {
    init, openProject, closeTab, createProject, renameActive, duplicateProject, trashProject,
    openExample, resetExample, exportActive, importProject, checkpoint, promptCheckpoint,
    restoreCheckpoint, openCheckpointAsCopy, toggleDrawer, closeDrawer, showNewProject, hideNewProject,
    pickTemplate, confirmNewProject, clearRecentlyClosed,
    activeName: () => (active ? active.name : null)
  };
})();
window.Workspace = Workspace;
