import type { ShelfStore } from '@harnessshelf/core';
import type { Entry } from '@harnessshelf/core';

export interface ShelfItem {
  id: string;
  label: string;
  description: string;
  type: Entry['type'];
  status: Entry['status'];
  reason: string;
  tags: string[];
}

export function listShelfItems(store: ShelfStore): ShelfItem[] {
  return store.listEntries().map(e => ({
    id: e.id,
    label: e.name,
    description: `${e.type} · ${e.status}`,
    type: e.type,
    status: e.status,
    reason: e.reason,
    tags: e.tags,
  }));
}

export function toggleEntryStatus(store: ShelfStore, id: string, reason: string): Entry {
  const entry = store.getEntry(id);
  if (!entry) throw new Error(`entry not found: ${id}`);
  const next = entry.status === 'enabled' ? 'disabled' : 'enabled';
  return store.updateEntry(id, { status: next, historyReason: reason, actor: 'vscode' });
}
