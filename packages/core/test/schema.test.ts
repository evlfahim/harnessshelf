import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDatabase, currentVersion, MIGRATIONS } from '../src/index.js';
import type { DatabaseHandle } from '../src/index.js';

let dir: string;
let db: DatabaseHandle;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'shelf-test-'));
  db = openDatabase(join(dir, 'shelf.db'));
});

afterEach(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('schema migrations', () => {
  it('applies all migrations and records versions', () => {
    expect(currentVersion(db)).toBe(MIGRATIONS.length);
    const tables = (db.prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name").all() as { name: string }[]).map(r => r.name);
    expect(tables).toContain('entries');
    expect(tables).toContain('entry_tags');
    expect(tables).toContain('sessions');
    expect(tables).toContain('entry_sessions');
    expect(tables).toContain('history');
    expect(tables).toContain('schema_migrations');
  });

  it('is idempotent', () => {
    const v = currentVersion(db);
    // re-open and migrate again
    db.close();
    db = openDatabase(join(dir, 'shelf.db'));
    expect(currentVersion(db)).toBe(v);
  });

  it('enforces entry type and status checks', () => {
    const now = new Date().toISOString();
    expect(() => db.prepare("INSERT INTO entries (id,type,name,status,reason,created_at,updated_at) VALUES ('e1','bogus','n','enabled','r',?,?)").run(now, now)).toThrow();
    expect(() => db.prepare("INSERT INTO entries (id,type,name,status,reason,created_at,updated_at) VALUES ('e1','model','n','bogus','r',?,?)").run(now, now)).toThrow();
    expect(() => db.prepare("INSERT INTO entries (id,type,name,status,reason,created_at,updated_at) VALUES ('e1','model','n','enabled','r',?,?)").run(now, now)).not.toThrow();
  });

  it('cascades deletes from entries to tags, links and history', () => {
    const now = new Date().toISOString();
    db.prepare("INSERT INTO entries (id,type,name,status,reason,created_at,updated_at) VALUES ('e1','tool','n','enabled','r',?,?)").run(now, now);
    db.prepare("INSERT INTO entry_tags (entry_id, tag) VALUES ('e1','t1')").run();
    db.prepare("INSERT INTO sessions (id,name,started_at,created_at) VALUES ('s1','sess',?,?)").run(now, now);
    db.prepare("INSERT INTO entry_sessions (entry_id, session_id, used_at) VALUES ('e1','s1',?)").run(now);
    db.prepare("INSERT INTO history (id,entry_id,action,created_at) VALUES ('h1','e1','created',?)").run(now);
    db.prepare("DELETE FROM entries WHERE id='e1'").run();
    expect(db.prepare("SELECT COUNT(*) c FROM entry_tags WHERE entry_id='e1'").get()).toEqual({ c: 0 });
    expect(db.prepare("SELECT COUNT(*) c FROM entry_sessions WHERE entry_id='e1'").get()).toEqual({ c: 0 });
    expect(db.prepare("SELECT COUNT(*) c FROM history WHERE entry_id='e1'").get()).toEqual({ c: 0 });
  });
});
