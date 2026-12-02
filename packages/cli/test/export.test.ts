import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runCli } from '../src/cli.js';

let dir: string;
let dbPath: string;
let out: string[];
let err: string[];

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'shelf-cli-export-'));
  dbPath = join(dir, 'shelf.db');
  out = []; err = [];
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

function run(argv: string[]) {
  return runCli({ dbPath, argv, io: { stdout: s => out.push(s), stderr: s => err.push(s) } });
}

describe('export/backup/restore', () => {
  it('backup then restore into a fresh db', () => {
    expect(run(['add', '--type', 'model', '--name', 'gpt-x', '--reason', 'fast'])).toBe(0);
    const backupFile = join(dir, 'backup.json');
    expect(run(['backup', backupFile])).toBe(0);
    expect(existsSync(backupFile)).toBe(true);
    const parsed = JSON.parse(readFileSync(backupFile, 'utf8'));
    expect(parsed.entries).toHaveLength(1);

    const dbPath2 = join(dir, 'fresh.db');
    const out2: string[] = []; const err2: string[] = [];
    const code = runCli({ dbPath: dbPath2, argv: ['restore', backupFile], io: { stdout: s => out2.push(s), stderr: s => err2.push(s) } });
    expect(code).toBe(0);
    expect(out2.join('')).toContain('restored');
    const out3: string[] = [];
    runCli({ dbPath: dbPath2, argv: ['list'], io: { stdout: s => out3.push(s), stderr: () => {} } });
    expect(out3.join('')).toContain('gpt-x');
  });

  it('export prints JSON to stdout', () => {
    run(['add', '--type', 'tool', '--name', 't1']);
    out.length = 0;
    expect(run(['export'])).toBe(0);
    const parsed = JSON.parse(out.join(''));
    expect(parsed.entries).toHaveLength(1);
  });
});
