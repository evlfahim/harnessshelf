import { openDatabase, ShelfStore, parseImport, applyImport, exportShelfJson, parseBackup, importBackup } from '@harnessshelf/core';
import { readFileSync, writeFileSync } from 'node:fs';
import type { Entry, EntryType, EntryStatus, Session, HistoryEntry } from '@harnessshelf/core';

export interface CliIO {
  stdout: (s: string) => void;
  stderr: (s: string) => void;
}

export interface CliOptions {
  dbPath: string;
  io: CliIO;
  argv: string[]; // args after command name
}

const ENTRY_TYPES = ['model', 'tool', 'prompt', 'config'];
const ENTRY_STATUSES = ['enabled', 'disabled', 'deprecated'];

function parseFlags(args: string[]): { positional: string[]; flags: Record<string, string | true> } {
  const positional: string[] = [];
  const flags: Record<string, string | true> = {};
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a.startsWith('--')) {
      const key = a.slice(2);
      const next = args[i + 1];
      if (next !== undefined && !next.startsWith('--')) { flags[key] = next; i++; }
      else flags[key] = true;
    } else positional.push(a);
  }
  return { positional, flags };
}

function validateStatus(status: unknown): string | null {
  if (status === undefined || status === true) return null;
  if (typeof status === 'string' && ENTRY_STATUSES.includes(status)) return null;
  return `error: --status must be one of ${ENTRY_STATUSES.join(', ')}`;
}

function fmtEntry(e: Entry): string {
  const tags = e.tags.length ? ` [${e.tags.join(', ')}]` : '';
  return `${e.id}  ${e.type.padEnd(6)} ${e.status.padEnd(10)} ${e.name}${tags}\n    why: ${e.reason || '(no reason)'}`;
}

function fmtSession(s: Session): string {
  return `${s.id}  ${s.name}  (${s.startedAt}${s.endedAt ? ' → ' + s.endedAt : ''})`;
}

function fmtHistory(h: HistoryEntry): string {
  const field = h.field ? ` ${h.field}` : '';
  const vals = h.field ? `: ${h.oldValue ?? '∅'} → ${h.newValue ?? '∅'}` : '';
  return `${h.createdAt}  ${h.action}${field}${vals}  (${h.actor ?? 'system'})${h.reason ? ' — ' + h.reason : ''}`;
}

export function runCli(opts: CliOptions): number {
  const { dbPath, io, argv } = opts;
  const [cmd, ...rest] = argv;
  const db = openDatabase(dbPath);
  const store = new ShelfStore(db);
  try {
    switch (cmd) {
      case 'add': {
        const { positional, flags } = parseFlags(rest);
        const type = (flags.type as EntryType) ?? positional[0] as EntryType;
        const name = (flags.name as string) ?? positional[1];
        if (!type || !ENTRY_TYPES.includes(type)) { io.stderr(`error: --type must be one of ${ENTRY_TYPES.join(', ')}`); return 2; }
        if (!name) { io.stderr('error: entry name required (--name or positional)'); return 2; }
        const status = (flags.status as EntryStatus) ?? 'enabled';
        if (!ENTRY_STATUSES.includes(status)) { io.stderr(`error: --status must be one of ${ENTRY_STATUSES.join(', ')}`); return 2; }
        const tags = typeof flags.tags === 'string' ? flags.tags.split(',').map(t => t.trim()).filter(Boolean) : [];
        const entry = store.addEntry({ type, name, status, reason: (flags.reason as string) ?? '', tags });
        io.stdout(fmtEntry(entry));
        return 0;
      }
      case 'list': {
        const { flags } = parseFlags(rest);
        const filter: any = {};
        const statusErr = validateStatus(flags.status);
        if (statusErr) { io.stderr(statusErr); return 2; }
        if (flags.type) filter.type = flags.type;
        if (flags.status) filter.status = flags.status;
        if (flags.tag) filter.tag = flags.tag;
        const entries = store.listEntries(filter);
        if (entries.length === 0) { io.stdout('(no entries)'); return 0; }
        for (const e of entries) io.stdout(fmtEntry(e));
        return 0;
      }
      case 'search': {
        const { positional, flags } = parseFlags(rest);
        const q = positional.join(' ').trim();
        if (!q) { io.stderr('error: search query required'); return 2; }
        const filter: any = {};
        const statusErr = validateStatus(flags.status);
        if (statusErr) { io.stderr(statusErr); return 2; }
        if (flags.type) filter.type = flags.type;
        if (flags.status) filter.status = flags.status;
        if (flags.tag) filter.tag = flags.tag;
        const entries = store.searchEntries(q, filter);
        if (entries.length === 0) { io.stdout('(no matches)'); return 0; }
        for (const e of entries) io.stdout(fmtEntry(e));
        return 0;
      }
      case 'link': {
        const { positional, flags } = parseFlags(rest);
        const entryId = positional[0];
        const sessionId = positional[1] ?? (flags.session as string);
        if (!entryId || !sessionId) { io.stderr('error: usage: link <entry-id> <session-id> [--note ...]'); return 2; }
        const link = store.linkSession(entryId, sessionId, flags.note as string | undefined);
        io.stdout(`linked ${link.entryId} ↔ ${link.sessionId} (${link.usedAt})`);
        return 0;
      }
      case 'history': {
        const { positional } = parseFlags(rest);
        const entryId = positional[0];
        if (!entryId) { io.stderr('error: usage: history <entry-id>'); return 2; }
        const entry = store.getEntry(entryId);
        if (!entry) { io.stderr(`error: entry not found: ${entryId}`); return 1; }
        const hist = store.historyForEntry(entryId);
        if (hist.length === 0) { io.stdout('(no history)'); return 0; }
        io.stdout(`history for ${entry.name} (${entry.id}):`);
        for (const h of hist) io.stdout('  ' + fmtHistory(h));
        return 0;
      }
      case 'session': {
        const sub = rest[0];
        if (sub === 'add') {
          const { flags } = parseFlags(rest.slice(1));
          const name = flags.name as string;
          if (!name) { io.stderr('error: usage: session add --name <name> [--notes ...]'); return 2; }
          const s = store.addSession({ name, notes: flags.notes as string | undefined });
          io.stdout(fmtSession(s));
          return 0;
        }
        if (sub === 'record') {
          const { flags } = parseFlags(rest.slice(1));
          const name = flags.name as string;
          if (!name) { io.stderr('error: usage: session record --name <name> [--entries id1,id2] [--notes ...]'); return 2; }
          const entryIds = typeof flags.entries === 'string' ? flags.entries.split(',').map(x => x.trim()).filter(Boolean) : [];
          const s = store.recordSession({ name, notes: flags.notes as string | undefined, entryIds });
          io.stdout(fmtSession(s));
          const linked = store.entriesForSession(s.id);
          for (const e of linked) io.stdout(`  entry: ${e.name} (${e.id})`);
          return 0;
        }
        if (sub === 'list') {
          const sessions = store.listSessions();
          if (sessions.length === 0) { io.stdout('(no sessions)'); return 0; }
          for (const s of sessions) io.stdout(fmtSession(s));
          return 0;
        }
        io.stderr('error: usage: session add --name <name> | session list');
        return 2;
      }
      case 'import': {
        const { positional, flags } = parseFlags(rest);
        const file = positional[0];
        if (!file) { io.stderr('error: usage: import <file> [--yes]'); return 2; }
        let text: string;
        try { text = readFileSync(file, 'utf8'); } catch (e: any) { io.stderr(`error: cannot read file: ${e.message}`); return 1; }
        let proposals;
        try { proposals = parseImport(text); } catch (e: any) { io.stderr(`error: ${e.message}`); return 1; }
        io.stdout(`import proposals (${proposals.length}):`);
        for (const p of proposals) io.stdout(`  [${p.type}] ${p.name} (${p.status})${p.reason ? ' — ' + p.reason : ''}`);
        if (!flags.yes) { io.stdout('\nreview above; re-run with --yes to apply'); return 0; }
        const result = applyImport(store, proposals);
        io.stdout(`created: ${result.created.length}, skipped: ${result.skipped.length}`);
        for (const s of result.skipped) io.stdout(`  skipped: ${s.name} (${s.reason})`);
        return 0;
      }
      case 'export': {
        const { flags } = parseFlags(rest);
        const json = exportShelfJson(store);
        const out = flags.out as string | undefined;
        if (out) { writeFileSync(out, json); io.stdout(`exported to ${out}`); }
        else io.stdout(json);
        return 0;
      }
      case 'backup': {
        const { positional } = parseFlags(rest);
        const file = positional[0];
        if (!file) { io.stderr('error: usage: backup <file>'); return 2; }
        const json = exportShelfJson(store);
        writeFileSync(file, json);
        const parsed = parseBackup(json);
        io.stdout(`backup written to ${file}: ${parsed.entries.length} entries, ${parsed.sessions.length} sessions, ${parsed.links.length} links, ${parsed.history.length} history records`);
        return 0;
      }
      case 'restore': {
        const { positional } = parseFlags(rest);
        const file = positional[0];
        if (!file) { io.stderr('error: usage: restore <file>'); return 2; }
        let text: string;
        try { text = readFileSync(file, 'utf8'); } catch (e: any) { io.stderr(`error: cannot read file: ${e.message}`); return 1; }
        let backup;
        try { backup = parseBackup(text); } catch (e: any) { io.stderr(`error: ${e.message}`); return 1; }
        const result = importBackup(store, backup);
        io.stdout(`restored: ${result.entriesCreated} entries, ${result.sessionsCreated} sessions, ${result.linksCreated} links, ${result.historyCreated} history records (skipped ${result.skipped.length})`);
        return 0;
      }
      case 'help':
      case undefined: {
        io.stdout(`HarnessShelf CLI

Usage: harnessshelf <command> [options]

Commands:
  add --type <model|tool|prompt|config> --name <name> [--status ...] [--reason ...] [--tags a,b]
  list [--type ...] [--status ...] [--tag ...]
  search <query> [--type ...] [--status ...] [--tag ...]
  link <entry-id> <session-id> [--note ...]
  history <entry-id>
  session add --name <name> [--notes ...]
  session record --name <name> [--entries id1,id2] [--notes ...]
  session list
  import <file> [--yes]   review and apply a settings/config JSON file
  export [--out <file>]   export the full shelf as JSON
  backup <file>           write a portable backup file
  restore <file>          restore a backup file

Options:
  --db <path>   database path (default: ./harnessshelf.db)
`);
        return cmd === undefined ? 2 : 0;
      }
      default:
        io.stderr(`error: unknown command: ${cmd}`);
        return 2;
    }
  } catch (err: any) {
    io.stderr(`error: ${err.message}`);
    return 1;
  } finally {
    db.close();
  }
}
