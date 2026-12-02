import type { ShelfStore } from './store.js';
import type { Entry, EntryType, EntryStatus } from './types.js';
import { ENTRY_TYPES, ENTRY_STATUSES } from './types.js';

export interface ImportProposal {
  type: EntryType;
  name: string;
  status: EntryStatus;
  reason: string;
  tags: string[];
  source: string; // where this proposal came from
}

export interface ImportResult {
  created: Entry[];
  skipped: { name: string; reason: string }[];
}

function inferType(raw: any): EntryType {
  const t = raw?.type ?? raw?.kind;
  if (t && ENTRY_TYPES.includes(t)) return t;
  return 'config';
}

function normalizeItem(raw: any, index: number): ImportProposal {
  if (typeof raw === 'string') {
    return { type: 'config', name: raw, status: 'enabled', reason: '', tags: [], source: `item[${index}]` };
  }
  if (!raw || typeof raw !== 'object') throw new Error(`item[${index}]: expected object or string`);
  const name = raw.name ?? raw.key ?? raw.id;
  if (!name || typeof name !== 'string') throw new Error(`item[${index}]: missing name`);
  const status = raw.status ?? 'enabled';
  if (!ENTRY_STATUSES.includes(status)) throw new Error(`item[${index}]: invalid status: ${status}`);
  const tags = Array.isArray(raw.tags) ? raw.tags.filter((t: unknown) => typeof t === 'string') : [];
  return {
    type: inferType(raw),
    name: name.trim(),
    status,
    reason: typeof raw.reason === 'string' ? raw.reason : (typeof raw.why === 'string' ? raw.why : ''),
    tags,
    source: `item[${index}]`,
  };
}

/** Parse a settings/config file (JSON) into import proposals. Accepts an array or { entries: [...] }. */
export function parseImport(text: string): ImportProposal[] {
  let data: any;
  try { data = JSON.parse(text); } catch (e: any) { throw new Error(`invalid JSON: ${e.message}`); }
  const list = Array.isArray(data) ? data : data?.entries;
  if (!Array.isArray(list)) throw new Error('expected a JSON array or an object with an "entries" array');
  return list.map((item, i) => normalizeItem(item, i));
}

/** Apply proposals to the store, skipping exact duplicates (same type+name). */
export function applyImport(store: ShelfStore, proposals: ImportProposal[]): ImportResult {
  const created: Entry[] = [];
  const skipped: { name: string; reason: string }[] = [];
  for (const p of proposals) {
    const existing = store.listEntries({ type: p.type, query: p.name }).find(e => e.name.toLowerCase() === p.name.toLowerCase());
    if (existing) { skipped.push({ name: p.name, reason: 'already exists' }); continue; }
    const e = store.addEntry({ type: p.type, name: p.name, status: p.status, reason: p.reason, tags: p.tags });
    created.push(e);
  }
  return { created, skipped };
}
