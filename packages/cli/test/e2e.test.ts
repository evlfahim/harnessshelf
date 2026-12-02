import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runCli } from '../src/cli.js';

let dir: string;
let dbPath: string;
let out: string[];
let err: string[];

function run(argv: string[], db = dbPath): number {
  out = []; err = [];
  return runCli({ dbPath: db, argv, io: { stdout: s => out.push(s), stderr: s => err.push(s) } });
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'hs-e2e-'));
  dbPath = join(dir, 'shelf.db');
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe('end-to-end smoke', () => {
  it('create entry, link session, export, re-import', () => {
    // create entry
    expect(run(['add', '--type', 'model', '--name', 'gpt-x', '--reason', 'fast and cheap', '--tags', 'llm'])).toBe(0);
    const entryId = out[0].split('  ')[0];
    expect(entryId).toBeTruthy();

    // record a session linked to the entry
    expect(run(['session', 'record', '--name', 'smoke-session', '--entries', entryId])).toBe(0);
    const sessionId = out[0].split('  ')[0];
    expect(sessionId).toBeTruthy();

    // verify link via history
    expect(run(['history', entryId])).toBe(0);
    expect(out.join('\n')).toContain('session_linked');

    // export to a backup file
    const backupFile = join(dir, 'backup.json');
    expect(run(['backup', backupFile])).toBe(0);
    expect(existsSync(backupFile)).toBe(true);
    const backup = JSON.parse(readFileSync(backupFile, 'utf8'));
    expect(backup.entries).toHaveLength(1);
    expect(backup.sessions).toHaveLength(1);
    expect(backup.links).toHaveLength(1);

    // re-import into a fresh db
    const freshDb = join(dir, 'fresh.db');
    expect(run(['restore', backupFile], freshDb)).toBe(0);
    expect(out.join('\n')).toContain('restored');

    // verify the fresh db shows the entry, session, and link
    expect(run(['list'], freshDb)).toBe(0);
    expect(out.join('\n')).toContain('gpt-x');
    expect(run(['session', 'list'], freshDb)).toBe(0);
    expect(out.join('\n')).toContain('smoke-session');
    expect(run(['history', entryId], freshDb)).toBe(0);
    expect(out.join('\n')).toContain('session_linked');
  });
});
