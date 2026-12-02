import type { ShelfStore } from './store.js';
import type { Entry, Session, EntrySessionLink, HistoryEntry } from './types.js';

export const EXPORT_VERSION = 1;

export interface ShelfExport {
  version: number;
  exportedAt: string;
  entries: Entry[];
  sessions: Session[];
  links: EntrySessionLink[];
  history: HistoryEntry[];
}

export interface ImportBackupResult {
  entriesCreated: number;
  sessionsCreated: number;
  linksCreated: number;
  historyCreated: number;
  skipped: { kind: string; id: string }[];
}

/** Serialize the whole shelf to a portable JSON-compatible object. */
export function exportShelf(store: ShelfStore): ShelfExport {
  return {
    version: EXPORT_VERSION,
    exportedAt: new Date().toISOString(),
    entries: store.listEntries(),
    sessions: store.listSessions(),
    links: store.listLinks(),
    history: store.listHistory(),
  };
}

/** Serialize the shelf to a JSON string. */
export function exportShelfJson(store: ShelfStore): string {
  return JSON.stringify(exportShelf(store), null, 2);
}

/** Parse a backup JSON string into a ShelfExport, validating shape. */
export function parseBackup(text: string): ShelfExport {
  let data: any;
  try { data = JSON.parse(text); } catch (e: any) { throw new Error(`invalid JSON: ${e.message}`); }
  if (!data || typeof data !== 'object') throw new Error('backup must be a JSON object');
  if (typeof data.version !== 'number') throw new Error('backup missing numeric version');
  for (const k of ['entries', 'sessions', 'links', 'history'] as const) {
    if (!Array.isArray(data[k])) throw new Error(`backup missing array field: ${k}`);
  }
  return data as ShelfExport;
}

/**
 * Import a backup into the store. Existing entries/sessions with the same id are skipped;
 * links and history referencing existing entries/sessions are re-inserted idempotently.
 */
export function importBackup(store: ShelfStore, backup: ShelfExport): ImportBackupResult {
  const result: ImportBackupResult = { entriesCreated: 0, sessionsCreated: 0, linksCreated: 0, historyCreated: 0, skipped: [] };
  const tx = (store as any).db?.transaction?.bind((store as any).db);
  // Use store public API; wrap in a transaction via the db handle if available.
  const run = () => {
    for (const e of backup.entries) {
      if (store.getEntry(e.id)) { result.skipped.push({ kind: 'entry', id: e.id }); continue; }
      insertEntryWithId(store, e);
      result.entriesCreated++;
    }
    for (const s of backup.sessions) {
      if (store.getSession(s.id)) { result.skipped.push({ kind: 'session', id: s.id }); continue; }
      insertSessionWithId(store, s);
      result.sessionsCreated++;
    }
    for (const l of backup.links) {
      if (!store.getEntry(l.entryId) || !store.getSession(l.sessionId)) { result.skipped.push({ kind: 'link', id: `${l.entryId}->${l.sessionId}` }); continue; }
      const existing = store.sessionsForEntry(l.entryId).find(x => x.id === l.sessionId);
      if (existing) { result.skipped.push({ kind: 'link', id: `${l.entryId}->${l.sessionId}` }); continue; }
      store.linkSession(l.entryId, l.sessionId, l.note ?? undefined, l.usedAt);
      result.linksCreated++;
    }
    for (const h of backup.history) {
      if (!store.getEntry(h.entryId)) { result.skipped.push({ kind: 'history', id: h.id }); continue; }
      insertHistoryWithId(store, h);
      result.historyCreated++;
    }
  };
  if (tx) tx(run)(); else run();
  return result;
}

function insertEntryWithId(store: ShelfStore, e: Entry): void {
  const db = (store as any).db as import('./db.js').DatabaseHandle;
  db.prepare('INSERT INTO entries (id,type,name,status,reason,created_at,updated_at) VALUES (?,?,?,?,?,?,?)')
    .run(e.id, e.type, e.name, e.status, e.reason, e.createdAt, e.updatedAt);
  const insTag = db.prepare('INSERT OR IGNORE INTO entry_tags (entry_id, tag) VALUES (?, ?)');
  for (const t of e.tags) insTag.run(e.id, t);
}

function insertSessionWithId(store: ShelfStore, s: Session): void {
  const db = (store as any).db as import('./db.js').DatabaseHandle;
  db.prepare('INSERT INTO sessions (id,name,started_at,ended_at,notes,created_at) VALUES (?,?,?,?,?,?)')
    .run(s.id, s.name, s.startedAt, s.endedAt, s.notes, s.createdAt);
}

function insertHistoryWithId(store: ShelfStore, h: HistoryEntry): void {
  const db = (store as any).db as import('./db.js').DatabaseHandle;
  const exists = db.prepare('SELECT 1 FROM history WHERE id = ?').get(h.id);
  if (exists) return;
  db.prepare('INSERT INTO history (id,entry_id,action,field,old_value,new_value,reason,actor,created_at) VALUES (?,?,?,?,?,?,?,?,?)')
    .run(h.id, h.entryId, h.action, h.field, h.oldValue, h.newValue, h.reason, h.actor, h.createdAt);
}
