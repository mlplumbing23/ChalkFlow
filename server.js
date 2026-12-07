#!/usr/bin/env node
/**
 * ChalkFlow local server — zero dependencies.
 *   node server.js            start on http://localhost:4317
 *   node server.js --open     start and open the app in an app-style browser window
 *   PORT=5000 node server.js  use another port
 *
 * Serves the repo as static files and stores projects as JSON in ./data:
 *   data/projects/<id>.json   one file per project (board + checkpoint history)
 *   data/workspace.json       open tabs, active tab, recently closed
 *   data/trash/               projects you trash are moved here, never deleted
 * Listens on 127.0.0.1 only, so nothing is reachable from other machines.
 */
const http = require('http');
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const { exec } = require('child_process');

const ROOT = __dirname;
const DATA = process.env.CHALKFLOW_DATA || path.join(ROOT, 'data');
const PROJECTS = path.join(DATA, 'projects');
const TRASH = path.join(DATA, 'trash');
const WORKSPACE = path.join(DATA, 'workspace.json');
const PORT = Number(process.env.PORT) || 4317;
const HOST = '127.0.0.1';
const MAX_BODY = 50 * 1024 * 1024;

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.md': 'text/markdown; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json'
};

for (const dir of [DATA, PROJECTS, TRASH]) fs.mkdirSync(dir, { recursive: true });

const validId = id => /^[A-Za-z0-9_-]{1,80}$/.test(id);

function send(res, status, body, type = 'application/json; charset=utf-8') {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(body === undefined ? '' : (typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body)));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', c => {
      size += c.length;
      if (size > MAX_BODY) { reject(new Error('Body too large')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); } catch (e) { reject(e); }
    });
    req.on('error', reject);
  });
}

// Write to a temp file then rename, so a crash mid-save never leaves a half-written project.
async function writeJsonAtomic(file, data) {
  const tmp = `${file}.${process.pid}.tmp`;
  await fsp.writeFile(tmp, JSON.stringify(data));
  await fsp.rename(tmp, file);
}

async function readJson(file, fallback) {
  try { return JSON.parse(await fsp.readFile(file, 'utf8')); } catch { return fallback; }
}

async function listProjects() {
  const files = (await fsp.readdir(PROJECTS)).filter(f => f.endsWith('.json'));
  const out = [];
  for (const f of files) {
    const p = await readJson(path.join(PROJECTS, f), null);
    if (!p) continue;
    out.push({
      id: p.id, name: p.name, color: p.color, template: p.template, isExample: !!p.isExample,
      createdAt: p.createdAt, updatedAt: p.updatedAt, historyCount: (p.history || []).length
    });
  }
  return out;
}

async function handleApi(req, res, pathname) {
  const parts = pathname.replace(/^\/api\/?/, '').split('/').filter(Boolean);

  if (parts[0] === 'health') return send(res, 200, { ok: true, app: 'chalkflow', data: DATA });

  if (parts[0] === 'workspace') {
    if (req.method === 'GET') return send(res, 200, await readJson(WORKSPACE, {}));
    if (req.method === 'PUT') { await writeJsonAtomic(WORKSPACE, await readBody(req)); return send(res, 204); }
  }

  if (parts[0] === 'projects') {
    if (parts.length === 1 && req.method === 'GET') return send(res, 200, await listProjects());
    const id = decodeURIComponent(parts[1] || '');
    if (!validId(id)) return send(res, 400, { error: 'Invalid project id' });
    const file = path.join(PROJECTS, `${id}.json`);

    if (req.method === 'GET') {
      const p = await readJson(file, null);
      return p ? send(res, 200, p) : send(res, 404, { error: 'Not found' });
    }
    if (req.method === 'PUT') {
      const body = await readBody(req);
      if (body.id !== id) return send(res, 400, { error: 'id mismatch' });
      await writeJsonAtomic(file, body);
      return send(res, 204);
    }
    if (req.method === 'DELETE') {
      if (fs.existsSync(file)) await fsp.rename(file, path.join(TRASH, `${id}.${Date.now()}.json`));
      return send(res, 204);
    }
  }
  return send(res, 404, { error: 'Unknown endpoint' });
}

async function serveStatic(req, res, pathname) {
  if (pathname === '/') { res.writeHead(302, { Location: '/app/' }); return res.end(); }
  let rel = decodeURIComponent(pathname);
  if (rel.endsWith('/')) rel += 'index.html';
  const file = path.normalize(path.join(ROOT, rel));
  if (!file.startsWith(ROOT + path.sep) || file.startsWith(DATA) || rel.includes('/.git')) return send(res, 403, 'Forbidden', 'text/plain');
  try {
    const stat = await fsp.stat(file);
    if (stat.isDirectory()) { res.writeHead(302, { Location: pathname + '/' }); return res.end(); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    fs.createReadStream(file).pipe(res);
  } catch {
    send(res, 404, 'Not found', 'text/plain');
  }
}

const server = http.createServer(async (req, res) => {
  const { pathname } = new URL(req.url, `http://${HOST}`);
  try {
    if (pathname.startsWith('/api/')) await handleApi(req, res, pathname);
    else if (req.method === 'GET' || req.method === 'HEAD') await serveStatic(req, res, pathname);
    else send(res, 405, { error: 'Method not allowed' });
  } catch (err) {
    console.error(err);
    if (!res.headersSent) send(res, 500, { error: err.message });
  }
});

function openApp(url) {
  // Prefer a chromeless app window (Edge / Chrome --app), fall back to the default browser.
  if (process.platform === 'win32') {
    exec(`start "" msedge --app=${url}`, err => { if (err) exec(`start "" chrome --app=${url}`, e2 => { if (e2) exec(`start "" ${url}`); }); });
  } else if (process.platform === 'darwin') {
    exec(`open -na "Google Chrome" --args --app=${url}`, err => { if (err) exec(`open ${url}`); });
  } else {
    exec(`xdg-open ${url}`);
  }
}

server.on('error', err => {
  if (err.code === 'EADDRINUSE') {
    // Already running (e.g. launched twice): just open the window.
    const url = `http://localhost:${PORT}/app/`;
    console.log(`ChalkFlow is already running at ${url}`);
    if (process.argv.includes('--open')) openApp(url);
    setTimeout(() => process.exit(0), 500);
  } else {
    throw err;
  }
});

server.listen(PORT, HOST, () => {
  const url = `http://localhost:${PORT}/app/`;
  console.log(`ChalkFlow running at ${url}`);
  console.log(`Projects are saved in ${DATA}`);
  console.log('Press Ctrl+C to stop.');
  if (process.argv.includes('--open')) openApp(url);
});
