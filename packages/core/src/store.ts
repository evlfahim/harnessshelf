import { randomUUID } from 'node:crypto';
import type { DatabaseHandle } from './db.js';
import type {
  Entry, EntryType, EntryStatus, Session, HistoryEntry, EntrySessionLink,
} from './types.js';
import { ENTRY_TYPES, ENTRY_STATUSES } from './types.js';

export interface EntryFilter {
  type?: EntryType;
  status?: EntryStatus;
  tag?: string;
  query?: string; // searches name, reason, tags
}

export interface NewEntry {
  type: EntryType;
  name: string;
  status?: EntryStatus;
  reason?: string;
  tags?: string[];
}

export interface UpdateEntry {
  name?: string;
  status?: EntryStatus;
  reason?: string;
  tags?: string[];
  actor?: string;
  historyReason?: string;
}

export interface NewSession {
  name: string;
  startedAt?: string;
  endedAt?: string | null;
  notes?: string | null;
}

interface EntryRow {
  id: string; type: EntryType; name: string; status: EntryStatus;
  reason: string; created_at: string; updated_at: string;
}

function rowToEntry(db: DatabaseHandle, r: EntryRow): Entry {
  const tags = (db.prepare('SELECT tag FROM entry_tags WHERE entry_id = ? ORDER BY tag').all(r.id) as { tag: string }[]).map(t => t.tag);
  return {
    id: r.id, type: r.type, name: r.name, status: r.status, reason: r.reason,
    tags, createdAt: r.created_at, updatedAt: r.updated_at,
  };
}

function rowToSession(r: any): Session {
  return { id: r.id, name: r.name, startedAt: r.started_at, endedAt: r.ended_at, notes: r.notes, createdAt: r.created_at };
}

function rowToHistory(r: any): HistoryEntry {
  return {
    id: r.id, entryId: r.entry_id, action: r.action, field: r.field,
    oldValue: r.old_value, newValue: r.new_value, reason: r.reason,
    actor: r.actor, createdAt: r.created_at,
  };
}

export class ShelfStore {
  constructor(private db: DatabaseHandle) {}

  // ---------- entries ----------
  addEntry(input: NewEntry): Entry {
    if (!ENTRY_TYPES.includes(input.type)) throw new Error(`invalid entry type: ${input.type}`);
    if (!input.name?.trim()) throw new Error('entry name is required');
    const status = input.status ?? 'enabled';
    if (!ENTRY_STATUSES.includes(status)) throw new Error(`invalid status: ${status}`);
    const now = new Date().toISOString();
    const id = randomUUID();
    const tx = this.db.transaction(() => {
      this.db.prepare('INSERT INTO entries (id,type,name,status,reason,created_at,updated_at) VALUES (?,?,?,?,?,?,?)')
        .run(id, input.type, input.name.trim(), status, input.reason ?? '', now, now);
      const insTag = this.db.prepare('INSERT OR IGNORE INTO entry_tags (entry_id, tag) VALUES (?, ?)');
      for (const t of new Set((input.tags ?? []).map(t => t.trim()).filter(Boolean))) insTag.run(id, t);
      this.recordHistory(id, 'created', null, null, null, input.reason ?? null, 'system', now);
    });
    tx();
    return this.getEntry(id)!;
  }

  getEntry(id: string): Entry | null {
    const r = this.db.prepare('SELECT * FROM entries WHERE id = ?').get(id) as EntryRow | undefined;
    return r ? rowToEntry(this.db, r) : null;
  }

  updateEntry(id: string, patch: UpdateEntry): Entry {
    const existing = this.getEntry(id);
    if (!existing) throw new Error(`entry not found: ${id}`);
    const now = new Date().toISOString();
    const actor = patch.actor ?? 'system';
    const tx = this.db.transaction(() => {
      const next = {
        name: patch.name?.trim() ?? existing.name,
        status: patch.status ?? existing.status,
        reason: patch.reason ?? existing.reason,
      };
      if (!ENTRY_STATUSES.includes(next.status)) throw new Error(`invalid status: ${next.status}`);
      if (!next.name) throw new Error('entry name is required');
      const changes: Array<[string, string | null, string | null]> = [];
      if (next.name !== existing.name) changes.push(['name', existing.name, next.name]);
      if (next.status !== existing.status) changes.push(['status', existing.status, next.status]);
      if (next.reason !== existing.reason) changes.push(['reason', existing.reason, next.reason]);
      const nextTags = patch.tags !== undefined ? new Set(patch.tags.map(t => t.trim()).filter(Boolean)) : new Set(existing.tags);
      const oldTags = new Set(existing.tags);
      const tagsChanged = nextTags.size !== oldTags.size || [...nextTags].some(t => !oldTags.has(t));
      if (tagsChanged) changes.push(['tags', [...oldTags].sort().join(','), [...nextTags].sort().join(',')]);
      if (changes.length === 0) return;
      this.db.prepare('UPDATE entries SET name=?, status=?, reason=?, updated_at=? WHERE id=?')
        .run(next.name, next.status, next.reason, now, id);
      if (patch.tags !== undefined) {
        this.db.prepare('DELETE FROM entry_tags WHERE entry_id = ?').run(id);
        const insTag = this.db.prepare('INSERT OR IGNORE INTO entry_tags (entry_id, tag) VALUES (?, ?)');
        for (const t of nextTags) insTag.run(id, t);
      }
      for (const [field, oldV, newV] of changes) {
        this.recordHistory(id, 'updated', field, oldV, newV, patch.historyReason ?? null, actor, now);
      }
    });
    tx();
    return this.getEntry(id)!;
  }

  deleteEntry(id: string): boolean {
    const r = this.db.prepare('DELETE FROM entries WHERE id = ?').run(id);
    return r.changes > 0;
  }

  listEntries(filter: EntryFilter = {}): Entry[] {
    let sql = 'SELECT * FROM entries WHERE 1=1';
    const params: any[] = [];
    if (filter.type) { sql += ' AND type = ?'; params.push(filter.type); }
    if (filter.status) { sql += ' AND status = ?'; params.push(filter.status); }
    if (filter.tag) {
      sql += ' AND id IN (SELECT entry_id FROM entry_tags WHERE tag = ?)'; params.push(filter.tag);
    }
    if (filter.query) {
      const q = `%${filter.query}%`;
      sql += ` AND (name LIKE ? OR reason LIKE ? OR id IN (SELECT entry_id FROM entry_tags WHERE tag LIKE ?))`;
      params.push(q, q, q);
    }
    sql += ' ORDER BY name COLLATE NOCASE ASC';
    const rows = this.db.prepare(sql).all(...params) as EntryRow[];
    return rows.map(r => rowToEntry(this.db, r));
  }

  searchEntries(query: string, filter: Omit<EntryFilter, 'query'> = {}): Entry[] {
    return this.listEntries({ ...filter, query });
  }

  // ---------- sessions ----------
  addSession(input: NewSession): Session {
    if (!input.name?.trim()) throw new Error('session name is required');
    const now = new Date().toISOString();
    const id = randomUUID();
    this.db.prepare('INSERT INTO sessions (id,name,started_at,ended_at,notes,created_at) VALUES (?,?,?,?,?,?)')
      .run(id, input.name.trim(), input.startedAt ?? now, input.endedAt ?? null, input.notes ?? null, now);
    return this.getSession(id)!;
  }

  recordSession(input: NewSession & { entryIds?: string[] }): Session {
    const tx = this.db.transaction(() => {
      const session = this.addSession(input);
      for (const entryId of input.entryIds ?? []) {
        if (!this.getEntry(entryId)) throw new Error(`entry not found: ${entryId}`);
        this.linkSession(entryId, session.id, 'session start');
      }
      return this.getSession(session.id)!;
    });
    return tx();
  }

  getSession(id: string): Session | null {
    const r = this.db.prepare('SELECT * FROM sessions WHERE id = ?').get(id) as any;
    return r ? rowToSession(r) : null;
  }

  listSessions(): Session[] {
    const rows = this.db.prepare('SELECT * FROM sessions ORDER BY started_at DESC').all() as any[];
    return rows.map(rowToSession);
  }

  linkSession(entryId: string, sessionId: string, note?: string, usedAt?: string): EntrySessionLink {
    if (!this.getEntry(entryId)) throw new Error(`entry not found: ${entryId}`);
    if (!this.getSession(sessionId)) throw new Error(`session not found: ${sessionId}`);
    const now = usedAt ?? new Date().toISOString();
    const existing = this.db.prepare('SELECT used_at, note FROM entry_sessions WHERE entry_id = ? AND session_id = ?')
      .get(entryId, sessionId) as any;
    if (existing) {
      // already linked: refresh the row but do not duplicate history
      this.db.prepare('UPDATE entry_sessions SET used_at = ?, note = ? WHERE entry_id = ? AND session_id = ?')
        .run(now, note ?? existing.note ?? null, entryId, sessionId);
      return { entryId, sessionId, usedAt: now, note: note ?? existing.note ?? null };
    }
    this.db.prepare('INSERT INTO entry_sessions (entry_id, session_id, used_at, note) VALUES (?,?,?,?)')
      .run(entryId, sessionId, now, note ?? null);
    this.recordHistory(entryId, 'session_linked', 'session', null, sessionId, note ?? null, 'system', now);
    return { entryId, sessionId, usedAt: now, note: note ?? null };
  }

  unlinkSession(entryId: string, sessionId: string): boolean {
    const r = this.db.prepare('DELETE FROM entry_sessions WHERE entry_id = ? AND session_id = ?').run(entryId, sessionId);
    return r.changes > 0;
  }

  listLinks(): EntrySessionLink[] {
    const rows = this.db.prepare('SELECT entry_id, session_id, used_at, note FROM entry_sessions ORDER BY used_at ASC').all() as any[];
    return rows.map(r => ({ entryId: r.entry_id, sessionId: r.session_id, usedAt: r.used_at, note: r.note }));
  }

  listHistory(): HistoryEntry[] {
    const rows = this.db.prepare('SELECT * FROM history ORDER BY created_at ASC, id ASC').all() as any[];
    return rows.map(rowToHistory);
  }

  sessionsForEntry(entryId: string): Session[] {
    const rows = this.db.prepare(`
      SELECT s.* FROM sessions s JOIN entry_sessions es ON es.session_id = s.id
      WHERE es.entry_id = ? ORDER BY es.used_at DESC`).all(entryId) as any[];
    return rows.map(rowToSession);
  }

  entriesForSession(sessionId: string): Entry[] {
    const rows = this.db.prepare(`
      SELECT e.* FROM entries e JOIN entry_sessions es ON es.entry_id = e.id
      WHERE es.session_id = ? ORDER BY e.name COLLATE NOCASE ASC`).all(sessionId) as EntryRow[];
    return rows.map(r => rowToEntry(this.db, r));
  }

  // ---------- history ----------
  historyForEntry(entryId: string): HistoryEntry[] {
    const rows = this.db.prepare('SELECT * FROM history WHERE entry_id = ? ORDER BY created_at ASC, id ASC').all(entryId) as any[];
    return rows.map(rowToHistory);
  }

  private recordHistory(entryId: string, action: string, field: string | null, oldValue: string | null, newValue: string | null, reason: string | null, actor: string, createdAt: string): void {
    this.db.prepare('INSERT INTO history (id,entry_id,action,field,old_value,new_value,reason,actor,created_at) VALUES (?,?,?,?,?,?,?,?,?)')
      .run(randomUUID(), entryId, action, field, oldValue, newValue, reason, actor, createdAt);
  }
}
