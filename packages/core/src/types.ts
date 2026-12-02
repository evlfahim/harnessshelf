export type EntryType = 'model' | 'tool' | 'prompt' | 'config';
export type EntryStatus = 'enabled' | 'disabled' | 'deprecated';

export interface Entry {
  id: string;
  type: EntryType;
  name: string;
  status: EntryStatus;
  reason: string;
  tags: string[];
  createdAt: string;
  updatedAt: string;
}

export interface Session {
  id: string;
  name: string;
  startedAt: string;
  endedAt: string | null;
  notes: string | null;
  createdAt: string;
}

export interface EntrySessionLink {
  entryId: string;
  sessionId: string;
  usedAt: string;
  note: string | null;
}

export interface HistoryEntry {
  id: string;
  entryId: string;
  action: string;
  field: string | null;
  oldValue: string | null;
  newValue: string | null;
  reason: string | null;
  actor: string | null;
  createdAt: string;
}

export const ENTRY_TYPES: readonly EntryType[] = ['model', 'tool', 'prompt', 'config'];
export const ENTRY_STATUSES: readonly EntryStatus[] = ['enabled', 'disabled', 'deprecated'];
