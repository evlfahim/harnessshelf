import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDatabase, ShelfStore, exportShelf, exportShelfJson, parseBackup, importBackup } from '../src/index.js';
import type { DatabaseHandle } from '../src/index.js';

let dir: string;
let db: DatabaseHandle;
let store: ShelfStore;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'shelf-export-'));
  db = openDatabase(join(dir, 'shelf.db'));
  store = new ShelfStore(db);
});

afterEach(() => { db.close(); rmSync(dir, { recursive: true, force: true }); });

describe('export/import', () => {
  it('exports and re-imports a full shelf', () => {
    const e = store.addEntry({ type: 'model', name: 'gpt-x', reason: 'fast', tags: ['llm'] });
    const s = store.recordSession({ name: 'sess-1', entryIds: [e.id] });
    const json = exportShelfJson(store);
    const backup = parseBackup(json);
    expect(backup.entries).toHaveLength(1);
    expect(backup.sessions).toHaveLength(1);
    expect(backup.links).toHaveLength(1);
    expect(backup.history.length).toBeGreaterThan(0);

    // fresh store
    const dir2 = mkdtempSync(join(tmpdir(), 'shelf-export2-'));
    const db2 = openDatabase(join(dir2, 'shelf.db'));
    const store2 = new ShelfStore(db2);
    const result = importBackup(store2, backup);
    expect(result.entriesCreated).toBe(1);
    expect(result.sessionsCreated).toBe(1);
    expect(result.linksCreated).toBe(1);
    const e2 = store2.getEntry(e.id);
    expect(e2?.name).toBe('gpt-x');
    expect(e2?.tags).toEqual(['llm']);
    expect(store2.sessionsForEntry(e.id).map(x => x.id)).toContain(s.id);
    expect(store2.historyForEntry(e.id).length).toBeGreaterThan(0);
    db2.close();
    rmSync(dir2, { recursive: true, force: true });
  });

  it('skips existing entries on re-import', () => {
    const e = store.addEntry({ type: 'tool', name: 't1', reason: 'r' });
    const backup = exportShelf(store);
    const result = importBackup(store, backup);
    expect(result.entriesCreated).toBe(0);
    expect(result.skipped.some(s => s.kind === 'entry' && s.id === e.id)).toBe(true);
  });

  it('rejects invalid backup JSON', () => {
    expect(() => parseBackup('not json')).toThrow();
    expect(() => parseBackup('{"version":1}')).toThrow();
  });
});
