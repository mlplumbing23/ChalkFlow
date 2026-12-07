/**
 * ChalkFlow project storage.
 * - When served by server.js, projects are JSON files in ./data on disk (via /api).
 * - When the page is opened directly (file://) or the server is down, falls back to localStorage.
 *
 * Project shape:
 *   { id, name, color, template, isExample, createdAt, updatedAt, board, history: [{ id, at, label, board }] }
 * Workspace shape:
 *   { openTabs: [projectId], activeId, recentlyClosed: [{ id, name, color, closedAt }] }
 */
const Store = (() => {
  const LS_PREFIX = 'chalkflow:';
  let mode = 'local'; // 'server' | 'local'

  function lsGet(key, fallback) {
    try { const v = localStorage.getItem(LS_PREFIX + key); return v ? JSON.parse(v) : fallback; } catch { return fallback; }
  }
  function lsSet(key, value) { localStorage.setItem(LS_PREFIX + key, JSON.stringify(value)); }

  function meta(p) {
    return {
      id: p.id, name: p.name, color: p.color, template: p.template, isExample: !!p.isExample,
      createdAt: p.createdAt, updatedAt: p.updatedAt, historyCount: (p.history || []).length
    };
  }

  async function api(path, options = {}) {
    const res = await fetch('/api' + path, {
      headers: { 'Content-Type': 'application/json' },
      ...options,
      body: options.body ? JSON.stringify(options.body) : undefined
    });
    if (!res.ok) throw new Error(`${options.method || 'GET'} ${path} → ${res.status}`);
    return res.status === 204 ? null : res.json();
  }

  return {
    get mode() { return mode; },

    async init() {
      if (location.protocol.startsWith('http')) {
        try {
          const health = await api('/health');
          if (health && health.ok) mode = 'server';
        } catch { mode = 'local'; }
      }
      return mode;
    },

    async listProjects() {
      if (mode === 'server') return api('/projects');
      const ids = lsGet('index', []);
      return ids.map(id => lsGet('project:' + id, null)).filter(Boolean).map(meta);
    },

    async getProject(id) {
      if (mode === 'server') {
        try { return await api('/projects/' + encodeURIComponent(id)); } catch { return null; }
      }
      return lsGet('project:' + id, null);
    },

    async saveProject(project) {
      if (mode === 'server') {
        await api('/projects/' + encodeURIComponent(project.id), { method: 'PUT', body: project });
        return;
      }
      lsSet('project:' + project.id, project);
      const ids = lsGet('index', []);
      if (!ids.includes(project.id)) { ids.push(project.id); lsSet('index', ids); }
    },

    // Moves the project to trash (server: data/trash/, local: a trash key). Nothing is hard-deleted.
    async trashProject(id) {
      if (mode === 'server') {
        await api('/projects/' + encodeURIComponent(id), { method: 'DELETE' });
        return;
      }
      const p = lsGet('project:' + id, null);
      if (p) {
        const trash = lsGet('trash', []);
        trash.push({ ...p, trashedAt: Date.now() });
        lsSet('trash', trash.slice(-20));
      }
      localStorage.removeItem(LS_PREFIX + 'project:' + id);
      lsSet('index', lsGet('index', []).filter(x => x !== id));
    },

    async getWorkspace() {
      const fallback = { openTabs: [], activeId: null, recentlyClosed: [] };
      if (mode === 'server') {
        try { return { ...fallback, ...(await api('/workspace')) }; } catch { return fallback; }
      }
      return { ...fallback, ...lsGet('workspace', {}) };
    },

    async saveWorkspace(ws) {
      if (mode === 'server') {
        await api('/workspace', { method: 'PUT', body: ws });
        return;
      }
      lsSet('workspace', ws);
    }
  };
})();
window.Store = Store;
