import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { openDatabase, ShelfStore } from '@harnessshelf/core';
import { listShelfItems, toggleEntryStatus } from '../src/view-model';

let dir: string;
let db: ReturnType<typeof openDatabase>;
let store: ShelfStore;

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'hs-vscode-'));
  db = openDatabase(path.join(dir, 'test.db'));
  store = new ShelfStore(db);
});
afterEach(() => { db.close(); rmSync(dir, { recursive: true, force: true }); });

describe('listShelfItems', () => {
  it('maps entries to sidebar items', () => {
    store.addEntry({ type: 'model', name: 'gpt-x', reason: 'fast', tags: ['llm'] });
    const items = listShelfItems(store);
    expect(items).toHaveLength(1);
    expect(items[0].label).toBe('gpt-x');
    expect(items[0].description).toContain('model');
    expect(items[0].reason).toBe('fast');
  });
});

describe('toggleEntryStatus', () => {
  it('flips enabled->disabled and records history', () => {
    const e = store.addEntry({ type: 'tool', name: 'grep', status: 'enabled' });
    const updated = toggleEntryStatus(store, e.id, 'slowing down');
    expect(updated.status).toBe('disabled');
    const hist = store.listHistory().filter(h => h.entryId === e.id);
    expect(hist.length).toBeGreaterThan(0);
  });

  it('throws for unknown id', () => {
    expect(() => toggleEntryStatus(store, 'nope', 'x')).toThrow();
  });
});

describe('toggleEntryStatus enabling', () => {
  it('flips disabled->enabled and records history', () => {
    const e = store.addEntry({ type: 'prompt', name: 'p', status: 'disabled' });
    const updated = toggleEntryStatus(store, e.id, 'needed again');
    expect(updated.status).toBe('enabled');
    const hist = store.listHistory().filter(h => h.entryId === e.id);
    expect(hist.some(h => h.reason === 'needed again')).toBe(true);
  });
});
