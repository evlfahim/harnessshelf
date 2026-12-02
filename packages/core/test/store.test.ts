import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDatabase, ShelfStore } from '../src/index.js';
import type { DatabaseHandle } from '../src/index.js';

let dir: string;
let db: DatabaseHandle;
let store: ShelfStore;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'shelf-store-'));
  db = openDatabase(join(dir, 'shelf.db'));
  store = new ShelfStore(db);
});

afterEach(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('entries', () => {
  it('adds and retrieves an entry with tags and history', () => {
    const e = store.addEntry({ type: 'model', name: 'gpt-x', reason: 'fast', tags: ['llm', 'fast'] });
    expect(e.id).toBeTruthy();
    expect(e.status).toBe('enabled');
    expect(e.tags.sort()).toEqual(['fast', 'llm']);
    const h = store.historyForEntry(e.id);
    expect(h).toHaveLength(1);
    expect(h[0].action).toBe('created');
  });

  it('rejects invalid type/status/name', () => {
    expect(() => store.addEntry({ type: 'bogus' as any, name: 'x' })).toThrow();
    expect(() => store.addEntry({ type: 'model', name: ' ' })).toThrow();
    expect(() => store.addEntry({ type: 'model', name: 'x', status: 'bogus' as any })).toThrow();
  });

  it('updates fields and records history per change', () => {
    const e = store.addEntry({ type: 'tool', name: 't', reason: 'r', tags: ['a'] });
    const u = store.updateEntry(e.id, { status: 'disabled', reason: 'r2', tags: ['a', 'b'], actor: 'alice', historyReason: 'cleanup' });
    expect(u.status).toBe('disabled');
    expect(u.reason).toBe('r2');
    expect(u.tags.sort()).toEqual(['a', 'b']);
    const h = store.historyForEntry(e.id);
    const fields = h.filter(x => x.action === 'updated').map(x => x.field).sort();
    expect(fields).toEqual(['reason', 'status', 'tags']);
    expect(h.filter(x => x.action === 'updated').every(x => x.actor === 'alice')).toBe(true);
  });

  it('no-op update records no history', () => {
    const e = store.addEntry({ type: 'prompt', name: 'p', reason: 'r' });
    const before = store.historyForEntry(e.id).length;
    store.updateEntry(e.id, { name: 'p' });
    expect(store.historyForEntry(e.id).length).toBe(before);
  });

  it('lists and filters by type/status/tag/query', () => {
    store.addEntry({ type: 'model', name: 'alpha', reason: 'fast reasoning', tags: ['llm'] });
    store.addEntry({ type: 'tool', name: 'beta', reason: 'search', tags: ['search'] });
    store.addEntry({ type: 'model', name: 'gamma', status: 'disabled', reason: 'slow', tags: ['llm'] });
    expect(store.listEntries({ type: 'model' }).map(e => e.name).sort()).toEqual(['alpha', 'gamma']);
    expect(store.listEntries({ status: 'disabled' }).map(e => e.name)).toEqual(['gamma']);
    expect(store.listEntries({ tag: 'llm' }).map(e => e.name).sort()).toEqual(['alpha', 'gamma']);
    expect(store.searchEntries('fast').map(e => e.name)).toEqual(['alpha']);
    expect(store.searchEntries('search').map(e => e.name).sort()).toEqual(['beta']);
  });

  it('deletes entry and cascades', () => {
    const e = store.addEntry({ type: 'config', name: 'c', tags: ['x'] });
    expect(store.deleteEntry(e.id)).toBe(true);
    expect(store.getEntry(e.id)).toBeNull();
    expect(store.deleteEntry(e.id)).toBe(false);
  });
});

describe('sessions and links', () => {
  it('adds session, links entry, lists both directions', () => {
    const e = store.addEntry({ type: 'model', name: 'm' });
    const s = store.addSession({ name: 'sess-1' });
    store.linkSession(e.id, s.id, 'used for test');
    expect(store.sessionsForEntry(e.id).map(x => x.id)).toEqual([s.id]);
    expect(store.entriesForSession(s.id).map(x => x.id)).toEqual([e.id]);
    const h = store.historyForEntry(e.id);
    expect(h.some(x => x.action === 'session_linked')).toBe(true);
  });

  it('unlinks session', () => {
    const e = store.addEntry({ type: 'tool', name: 't' });
    const s = store.addSession({ name: 's' });
    store.linkSession(e.id, s.id);
    expect(store.unlinkSession(e.id, s.id)).toBe(true);
    expect(store.sessionsForEntry(e.id)).toHaveLength(0);
    expect(store.unlinkSession(e.id, s.id)).toBe(false);
  });

  it('throws on unknown entry/session', () => {
    const e = store.addEntry({ type: 'tool', name: 't' });
    expect(() => store.linkSession(e.id, 'nope')).toThrow();
    expect(() => store.linkSession('nope', 'nope')).toThrow();
  });

  it('lists sessions ordered by started_at desc', () => {
    store.addSession({ name: 'old', startedAt: '2026-01-01T00:00:00.000Z' });
    store.addSession({ name: 'new', startedAt: '2026-06-01T00:00:00.000Z' });
    expect(store.listSessions().map(s => s.name)).toEqual(['new', 'old']);
  });
});

describe('recordSession', () => {
  it('creates a session and links active entries', () => {
    const e1 = store.addEntry({ type: 'model', name: 'm1', reason: 'r' });
    const e2 = store.addEntry({ type: 'tool', name: 't1', reason: 'r' });
    const s = store.recordSession({ name: 'sess-1', entryIds: [e1.id, e2.id] });
    expect(s.name).toBe('sess-1');
    expect(store.entriesForSession(s.id).map(e => e.id).sort()).toEqual([e1.id, e2.id].sort());
    expect(store.sessionsForEntry(e1.id).some(x => x.id === s.id)).toBe(true);
  });

  it('throws if an entry id is unknown', () => {
    expect(() => store.recordSession({ name: 'sess-2', entryIds: ['nope'] })).toThrow(/entry not found/);
  });
});

describe('duplicate session_linked history', () => {
  it('does not duplicate history when entry is already linked', () => {
    const db = openDatabase(':memory:');
    const store = new ShelfStore(db);
    const e = store.addEntry({ type: 'model', name: 'm' });
    const s = store.addSession({ name: 's' });
    store.linkSession(e.id, s.id, 'first');
    store.linkSession(e.id, s.id, 'second');
    store.linkSession(e.id, s.id);
    const h = store.historyForEntry(e.id).filter(x => x.action === 'session_linked');
    expect(h).toHaveLength(1);
    expect(store.sessionsForEntry(e.id)).toHaveLength(1);
    db.close();
  });
});
