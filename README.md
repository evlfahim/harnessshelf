# HarnessShelf

Local-first shelf that records why each model, tool, and prompt is enabled, links every entry to the sessions that used it, and turns a settings dump into a searchable, reasoned knowledge base.

## Layout

- `packages/core` — framework-agnostic core (`@harnessshelf/core`): data model, SQLite store, API
- `packages/web` — local web UI (`@harnessshelf/web`)

## Develop

```sh
npm install
npm run build
npm test
npm run dev:web
```

See SENTRY-PLAN.md for the full roadmap.

## Core store API (@harnessshelf/core)

`ShelfStore` wraps a better-sqlite3 handle (`openDatabase(path)`).

- Entries: `addEntry({type,name,status?,reason?,tags?})`, `getEntry(id)`, `updateEntry(id, patch)` (records per-field history), `deleteEntry(id)`, `listEntries({type?,status?,tag?,query?})`, `searchEntries(query, filter?)`
- Sessions: `addSession({name,startedAt?,endedAt?,notes?})`, `getSession(id)`, `listSessions()`
- Links: `linkSession(entryId, sessionId, note?, usedAt?)`, `unlinkSession(entryId, sessionId)`, `sessionsForEntry(id)`, `entriesForSession(id)`
- History: `historyForEntry(id)` — every create/update/link is recorded with actor, reason, old/new values

All mutations run in a transaction; entry deletes cascade to tags, links and history.
