export interface Migration {
  version: number;
  name: string;
  sql: string;
}

export const MIGRATIONS: Migration[] = [
  {
    version: 1,
    name: 'initial',
    sql: `
      CREATE TABLE entries (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL CHECK (type IN ('model','tool','prompt','config')),
        name TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'enabled' CHECK (status IN ('enabled','disabled','deprecated')),
        reason TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE entry_tags (
        entry_id TEXT NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
        tag TEXT NOT NULL,
        PRIMARY KEY (entry_id, tag)
      );
      CREATE TABLE sessions (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        started_at TEXT NOT NULL,
        ended_at TEXT,
        notes TEXT,
        created_at TEXT NOT NULL
      );
      CREATE TABLE entry_sessions (
        entry_id TEXT NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
        session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
        used_at TEXT NOT NULL,
        note TEXT,
        PRIMARY KEY (entry_id, session_id)
      );
      CREATE TABLE history (
        id TEXT PRIMARY KEY,
        entry_id TEXT NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
        action TEXT NOT NULL,
        field TEXT,
        old_value TEXT,
        new_value TEXT,
        reason TEXT,
        actor TEXT,
        created_at TEXT NOT NULL
      );
      CREATE INDEX idx_entries_type ON entries(type);
      CREATE INDEX idx_entries_status ON entries(status);
      CREATE INDEX idx_entry_tags_tag ON entry_tags(tag);
      CREATE INDEX idx_entry_sessions_session ON entry_sessions(session_id);
      CREATE INDEX idx_history_entry ON history(entry_id);
    `,
  },
];
