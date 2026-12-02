import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { openDatabase, ShelfStore, ENTRY_TYPES, ENTRY_STATUSES } from '@harnessshelf/core';
import type { EntryType, EntryStatus } from '@harnessshelf/core';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.resolve(__dirname, '..', 'public');

const dbPath = process.env.HARNESSSHELF_DB ?? path.resolve(process.cwd(), 'harnessshelf.db');
const port = Number(process.env.PORT ?? 4317);

const db = openDatabase(dbPath);
const store = new ShelfStore(db);

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
};

function sendJson(res: http.ServerResponse, status: number, body: unknown): void {
  const data = JSON.stringify(body);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(data);
}

function readBody(req: http.IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', c => { data += c; if (data.length > 1_000_000) reject(new Error('body too large')); });
    req.on('end', () => resolve(data));
    req.on('error', reject);
  });
}

async function handleApi(req: http.IncomingMessage, res: http.ServerResponse, url: URL): Promise<boolean> {
  const parts = url.pathname.split('/').filter(Boolean); // ['api', ...]
  if (parts[0] !== 'api') return false;

  try {
    // GET /api/entries?type=&status=&tag=&q=
    if (req.method === 'GET' && parts[1] === 'entries' && parts.length === 2) {
      const q = url.searchParams;
      const filter: any = {};
      if (q.get('type')) filter.type = q.get('type') as EntryType;
      if (q.get('status')) filter.status = q.get('status') as EntryStatus;
      if (q.get('tag')) filter.tag = q.get('tag')!;
      if (q.get('q')) filter.query = q.get('q')!;
      sendJson(res, 200, store.listEntries(filter));
      return true;
    }
    // GET /api/entries/:id
    if (req.method === 'GET' && parts[1] === 'entries' && parts.length === 3) {
      const entry = store.getEntry(parts[2]);
      if (!entry) { sendJson(res, 404, { error: 'not found' }); return true; }
      sendJson(res, 200, {
        ...entry,
        sessions: store.sessionsForEntry(entry.id),
        history: store.historyForEntry(entry.id),
      });
      return true;
    }
    // POST /api/entries
    if (req.method === 'POST' && parts[1] === 'entries' && parts.length === 2) {
      const body = JSON.parse(await readBody(req) || '{}');
      const entry = store.addEntry({
        type: body.type,
        name: body.name,
        status: body.status,
        reason: body.reason,
        tags: Array.isArray(body.tags) ? body.tags : (body.tags ? String(body.tags).split(',') : []),
      });
      sendJson(res, 201, entry);
      return true;
    }
    // PATCH /api/entries/:id
    if (req.method === 'PATCH' && parts[1] === 'entries' && parts.length === 3) {
      const body = JSON.parse(await readBody(req) || '{}');
      const entry = store.updateEntry(parts[2], {
        name: body.name,
        status: body.status,
        reason: body.reason,
        tags: Array.isArray(body.tags) ? body.tags : (body.tags !== undefined ? String(body.tags).split(',') : undefined),
        actor: body.actor ?? 'web',
        historyReason: body.historyReason,
      });
      sendJson(res, 200, entry);
      return true;
    }
    // DELETE /api/entries/:id
    if (req.method === 'DELETE' && parts[1] === 'entries' && parts.length === 3) {
      const ok = store.deleteEntry(parts[2]);
      sendJson(res, ok ? 200 : 404, { deleted: ok });
      return true;
    }
    // GET /api/sessions
    if (req.method === 'GET' && parts[1] === 'sessions' && parts.length === 2) {
      sendJson(res, 200, store.listSessions());
      return true;
    }
    // POST /api/sessions  { name, notes?, startedAt?, entryIds? }
    if (req.method === 'POST' && parts[1] === 'sessions' && parts.length === 2) {
      const body = JSON.parse(await readBody(req) || '{}');
      const session = store.recordSession({
        name: body.name, notes: body.notes, startedAt: body.startedAt,
        entryIds: Array.isArray(body.entryIds) ? body.entryIds : (body.entryIds ? [body.entryIds] : []),
      });
      sendJson(res, 201, session);
      return true;
    }
    // GET /api/sessions/:id
    if (req.method === 'GET' && parts[1] === 'sessions' && parts.length === 3) {
      const session = store.getSession(parts[2]);
      if (!session) { sendJson(res, 404, { error: 'not found' }); return true; }
      sendJson(res, 200, { ...session, entries: store.entriesForSession(session.id) });
      return true;
    }
    // POST /api/sessions/:id/entries  { entryId }
    if (req.method === 'POST' && parts[1] === 'sessions' && parts.length === 4 && parts[3] === 'entries') {
      const body = JSON.parse(await readBody(req) || '{}');
      const link = store.linkSession(body.entryId, parts[2], body.note);
      sendJson(res, 201, link);
      return true;
    }
    // GET /api/tags
    if (req.method === 'GET' && parts[1] === 'tags') {
      const tags = new Set<string>();
      for (const e of store.listEntries()) for (const t of e.tags) tags.add(t);
      sendJson(res, 200, [...tags].sort());
      return true;
    }
    // GET /api/meta
    if (req.method === 'GET' && parts[1] === 'meta') {
      sendJson(res, 200, { types: ENTRY_TYPES, statuses: ENTRY_STATUSES });
      return true;
    }
    sendJson(res, 404, { error: 'unknown api route' });
    return true;
  } catch (err: any) {
    sendJson(res, 400, { error: err?.message ?? String(err) });
    return true;
  }
}

async function serveStatic(req: http.IncomingMessage, res: http.ServerResponse, url: URL): Promise<void> {
  let rel = url.pathname === '/' ? '/index.html' : url.pathname;
  const filePath = path.resolve(PUBLIC_DIR, '.' + rel);
  if (!filePath.startsWith(PUBLIC_DIR)) { res.writeHead(403); res.end('Forbidden'); return; }
  try {
    const data = await readFile(filePath);
    res.writeHead(200, { 'Content-Type': MIME[path.extname(filePath)] ?? 'application/octet-stream' });
    res.end(data);
  } catch {
    res.writeHead(404); res.end('Not found');
  }
}

export function createServer(): http.Server {
  return http.createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    try {
      if (await handleApi(req, res, url)) return;
      await serveStatic(req, res, url);
    } catch (err: any) {
      if (!res.headersSent) sendJson(res, 500, { error: err?.message ?? String(err) });
    }
  });
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);
if (isMain) {
  createServer().listen(port, () => {
    console.log(`HarnessShelf web UI on http://localhost:${port}`);
    console.log(`Database: ${dbPath}`);
  });
}
