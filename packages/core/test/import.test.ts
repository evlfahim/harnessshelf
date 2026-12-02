import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDatabase, ShelfStore, parseImport, applyImport } from '../src/index.js';

let dir: string;
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'hs-import-')); });
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe('import', () => {
  it('parses array and {entries} shapes', () => {
    const a = parseImport('[{"name":"m1","type":"model","reason":"fast"}]');
    expect(a).toHaveLength(1);
    expect(a[0].type).toBe('model');
    const b = parseImport('{"entries":[{"key":"t1","kind":"tool"}]}');
    expect(b[0].name).toBe('t1');
    expect(b[0].type).toBe('tool');
  });

  it('rejects invalid JSON and bad items', () => {
    expect(() => parseImport('not json')).toThrow(/invalid JSON/);
    expect(() => parseImport('{"foo":1}')).toThrow(/entries/);
    expect(() => parseImport('[{"type":"model"}]')).toThrow(/missing name/);
    expect(() => parseImport('[{"name":"x","status":"bogus"}]')).toThrow(/invalid status/);
  });

  it('applies proposals and skips duplicates', () => {
    const db = openDatabase(join(dir, 't.db'));
    const store = new ShelfStore(db);
    const proposals = parseImport(JSON.stringify([
      { name: 'gpt-x', type: 'model', reason: 'fast', tags: ['llm'] },
      { name: 'grep', type: 'tool', status: 'disabled' },
    ]));
    const r1 = applyImport(store, proposals);
    expect(r1.created).toHaveLength(2);
    const r2 = applyImport(store, proposals);
    expect(r2.created).toHaveLength(0);
    expect(r2.skipped).toHaveLength(2);
    expect(store.listEntries({ type: 'model' })[0].reason).toBe('fast');
    db.close();
  });
});
