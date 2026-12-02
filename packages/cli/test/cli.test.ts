import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runCli } from '../src/cli.js';

let dir: string;
let dbPath: string;
let out: string[];
let err: string[];

function run(argv: string[]): number {
  out = []; err = [];
  return runCli({ dbPath, argv, io: { stdout: s => out.push(s), stderr: s => err.push(s) } });
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'hs-cli-'));
  dbPath = join(dir, 'test.db');
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe('cli', () => {
  it('add + list + search + history + link', () => {
    expect(run(['add', '--type', 'model', '--name', 'gpt-x', '--reason', 'fast', '--tags', 'a,b'])).toBe(0);
    const entryId = out[0].split('  ')[0];
    expect(out[0]).toContain('gpt-x');

    expect(run(['list'])).toBe(0);
    expect(out.join('\n')).toContain('gpt-x');

    expect(run(['search', 'fast'])).toBe(0);
    expect(out.join('\n')).toContain('gpt-x');

    expect(run(['session', 'add', '--name', 'sess-1'])).toBe(0);
    const sessionId = out[0].split('  ')[0];

    expect(run(['link', entryId, sessionId, '--note', 'used'])).toBe(0);
    expect(out.join('\n')).toContain('linked');

    expect(run(['history', entryId])).toBe(0);
    expect(out.join('\n')).toContain('created');
    expect(out.join('\n')).toContain('session_linked');
  });

  it('rejects invalid type', () => {
    expect(run(['add', '--type', 'bogus', '--name', 'x'])).toBe(2);
    expect(err.join('\n')).toContain('--type');
  });

  it('history for missing entry returns 1', () => {
    expect(run(['history', 'nope'])).toBe(1);
  });

  it('session list works', () => {
    run(['session', 'add', '--name', 's1']);
    expect(run(['session', 'list'])).toBe(0);
    expect(out.join('\n')).toContain('s1');
  });

  it('help prints usage', () => {
    expect(run(['help'])).toBe(0);
    expect(out.join('\n')).toContain('Usage');
  });
});

describe('cli import', () => {
  it('reviews then applies with --yes', async () => {
    const { writeFileSync } = await import('node:fs');
    const { join } = await import('node:path');
    const f = join(dir, 'settings.json');
    writeFileSync(f, JSON.stringify([{ name: 'gpt-x', type: 'model', reason: 'fast' }]));
    expect(run(['import', f])).toBe(0);
    expect(out.join('\n')).toContain('gpt-x');
    expect(out.join('\n')).toContain('--yes');
    expect(run(['import', f, '--yes'])).toBe(0);
    expect(out.join('\n')).toContain('created: 1');
    expect(run(['list'])).toBe(0);
    expect(out.join('\n')).toContain('gpt-x');
  });

  it('errors on missing file', () => {
    expect(run(['import', '/nonexistent/x.json'])).toBe(1);
  });
});

describe('session record', () => {
  it('records a session and links entries', () => {
    const tmp = mkdtempSync(join(tmpdir(), 'shelf-cli-'));
    const dbPath = join(tmp, 't.db');
    const out: string[] = [];
    const io = { stdout: (s: string) => out.push(s), stderr: () => {} };
    runCli({ dbPath, io, argv: ['add', '--type', 'model', '--name', 'm', '--reason', 'r'] });
    const entryId = out[0].split(/\s+/)[0];
    out.length = 0;
    const code = runCli({ dbPath, io, argv: ['session', 'record', '--name', 'sess', '--entries', entryId] });
    expect(code).toBe(0);
    expect(out.join('')).toContain('sess');
    expect(out.join('')).toContain('entry: m');
    rmSync(tmp, { recursive: true, force: true });
  });
});

describe('status validation', () => {
  it('list rejects invalid --status', () => {
    expect(run(['list', '--status', 'bogus'])).toBe(2);
    expect(err.join('\n')).toContain('--status');
  });
  it('search rejects invalid --status', () => {
    expect(run(['search', 'x', '--status', 'bogus'])).toBe(2);
    expect(err.join('\n')).toContain('--status');
  });
  it('list accepts valid --status', () => {
    run(['add', '--type', 'model', '--name', 'm1', '--status', 'enabled']);
    expect(run(['list', '--status', 'enabled'])).toBe(0);
    expect(out.join('\n')).toContain('m1');
  });
});

describe('id/name lookup', () => {
  it('link/history/session record accept name and prefix', () => {
    run(['add', '--type', 'model', '--name', 'gpt-x', '--reason', 'fast']);
    const entryId = out[0].split('  ')[0];
    run(['session', 'add', '--name', 'sess-1']);
    const sessionId = out[0].split('  ')[0];

    expect(run(['link', 'gpt-x', 'sess-1'])).toBe(0);
    expect(out.join('\n')).toContain('linked');

    expect(run(['history', entryId.slice(0, 8)])).toBe(0);
    expect(out.join('\n')).toContain('created');

    expect(run(['session', 'record', '--name', 'sess-2', '--entries', 'gpt-x'])).toBe(0);
    expect(out.join('\n')).toContain('entry: gpt-x');
  });

  it('ambiguous name prefix errors', () => {
    run(['add', '--type', 'model', '--name', 'gpt-a']);
    run(['add', '--type', 'model', '--name', 'gpt-b']);
    expect(run(['history', 'gpt'])).toBe(1);
    expect(err.join('\n')).toContain('ambiguous');
  });

  it('unknown entry name errors', () => {
    expect(run(['history', 'nope'])).toBe(1);
    expect(err.join('\n')).toContain('entry not found');
  });
});
