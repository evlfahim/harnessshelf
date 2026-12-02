# HarnessShelf

Local-first shelf that records **why** each model, tool, and prompt is enabled, links every entry to the sessions that used it, and turns a settings dump into a searchable, reasoned knowledge base.

No network required. Data lives in a single SQLite file you own.

## Layout

- `packages/core` — framework-agnostic core (`@harnessshelf/core`): data model, SQLite store, API
- `packages/web` — local web UI (`@harnessshelf/web`)
- `packages/cli` — CLI (`@harnessshelf/cli`): `harnessshelf` binary
- `packages/vscode-plugin` — VS Code extension (`harnessshelf-vscode`)

## Develop

```sh
npm install
npm run build
npm test
```

Requires Node.js >= 20. See SENTRY-PLAN.md for the roadmap.

## Web UI (@harnessshelf/web)

```sh
npm run dev:web                                    # tsx dev server
npm run build && npm start --workspace=@harnessshelf/web
```

Serves a local UI at `http://localhost:4317` (override with `PORT`). Data lives in `./harnessshelf.db` (override with `HARNESSSHELF_DB`).

- Browse/search/filter entries by type, status, tag, and free-text query
- Detail view: reason, tags, linked sessions, and full change history
- Create/edit/delete entries from the UI (edits record history with a change reason)

REST API (JSON): `GET /api/entries?type=&status=&tag=&q=`, `GET /api/entries/:id` (includes sessions + history), `POST /api/entries`, `PATCH /api/entries/:id`, `DELETE /api/entries/:id`, `GET /api/sessions`, `POST /api/sessions` (accepts `entryIds` to record a session with active entries), `GET /api/sessions/:id` (includes entries), `POST /api/sessions/:id/entries`, `GET /api/tags`, `GET /api/meta`.

## CLI (@harnessshelf/cli)

```sh
npm run build
node packages/cli/dist/index.js --db ./harnessshelf.db add --type model --name gpt-x --reason "fast" --tags a,b
node packages/cli/dist/index.js --db ./harnessshelf.db list [--type model] [--status enabled] [--tag a]
node packages/cli/dist/index.js --db ./harnessshelf.db search "fast"
node packages/cli/dist/index.js --db ./harnessshelf.db session add --name my-session
node packages/cli/dist/index.js --db ./harnessshelf.db session record --name my-session --entries <entry-id>,<entry-id>
node packages/cli/dist/index.js --db ./harnessshelf.db link <entry-id|name> <session-id|name> [--note ...]
node packages/cli/dist/index.js --db ./harnessshelf.db history <entry-id|name>
node packages/cli/dist/index.js --db ./harnessshelf.db import ./settings.json          # review proposals
node packages/cli/dist/index.js --db ./harnessshelf.db import ./settings.json --yes  # apply
node packages/cli/dist/index.js --db ./harnessshelf.db export [--out backup.json]   # JSON to stdout or file
node packages/cli/dist/index.js --db ./harnessshelf.db backup ./backup.json          # portable backup file
node packages/cli/dist/index.js --db ./harnessshelf.db restore ./backup.json          # restore into a (fresh) db
```

CLI commands accept full ids, id prefixes, or exact/unique names for entries and sessions.

`--db` defaults to `./harnessshelf.db` (or `$HARNESSSHELF_DB`). After `npm run build`, the `harnessshelf` binary is available via the workspace (`npm link --workspace=@harnessshelf/cli` or `npx harnessshelf`).

## Core store API (@harnessshelf/core)

`ShelfStore` wraps a better-sqlite3 handle (`openDatabase(path)`).

- Entries: `addEntry({type,name,status?,reason?,tags?})`, `getEntry(id)`, `updateEntry(id, patch)` (records per-field history), `deleteEntry(id)`, `listEntries({type?,status?,tag?,query?})`, `searchEntries(query, filter?)`
- Sessions: `addSession(input)`, `recordSession({ name, notes?, entryIds? })` (creates a session and links active entries atomically), `getSession(id)`, `listSessions()`
- Links: `linkSession(entryId, sessionId, note?, usedAt?)`, `unlinkSession(entryId, sessionId)`, `sessionsForEntry(id)`, `entriesForSession(id)`
- Export/backup: `exportShelf(store)` / `exportShelfJson(store)` → portable JSON; `parseBackup(text)` validates; `importBackup(store, backup)` restores entries/sessions/links/history (skips existing ids); `listLinks()`, `listHistory()`
- Import: `parseImport(jsonText)` → proposals (array or `{entries:[...]}`, fields name/key/id, type/kind, status, reason/why, tags); `applyImport(store, proposals)` creates entries, skipping duplicates
- History: `historyForEntry(id)` — every create/update/link is recorded with actor, reason, old/new values

All mutations run in a transaction; entry deletes cascade to tags, links and history.

## VS Code plugin (packages/vscode-plugin)

The extension renders the shelf in the sidebar and toggles entries with a reason prompt. It calls `@harnessshelf/core` (`openDatabase` + `ShelfStore`) — no duplicated logic.

### Build & install

```sh
npm install
npm run build --workspace @harnessshelf/core
npm run build --workspace harnessshelf-vscode
```

To try it in development: open this repo in VS Code and press **F5** (runs the extension host with the extension loaded).

To install it as a `.vsix`:

```sh
cd packages/vscode-plugin
npx @vscode/vsce package
code --install-extension harnessshelf-vscode-*.vsix
```

### What it does

- Sidebar view `harnessshelf.sidebar` lists all entries (type · status); clicking an entry toggles enabled/disabled.
- Commands: `harnessshelf.toggleEntry` (prompts for a required reason when enabling; disabling records a default reason), `harnessshelf.refresh`.
- Config: `harnessshelf.dbPath` (defaults to `./harnessshelf.db` in the workspace root).

## Turning the core into a plugin

The core is deliberately framework-agnostic: `@harnessshelf/core` has no UI dependencies and only depends on `better-sqlite3`. Any host (VS Code, a desktop app, a server, a CLI) can embed it:

```ts
import { openDatabase, ShelfStore } from '@harnessshelf/core';

const db = openDatabase('./harnessshelf.db');
const store = new ShelfStore(db);
const entry = store.addEntry({ type: 'model', name: 'gpt-x', reason: 'fast' });
```

To build a new plugin/host:

1. Depend on `@harnessshelf/core` (workspace `*`, or the published version).
2. Open the store with `openDatabase(path)` and wrap it in `ShelfStore`.
3. Render entries/sessions/history from the store API (`listEntries`, `getEntry`, `sessionsForEntry`, `historyForEntry`, …).
4. For toggles/edits, call `updateEntry(id, { status, historyReason, actor })` so every change is recorded with a reason.
5. Keep the host thin: all storage, validation, migrations, and history live in the core.

The VS Code extension in `packages/vscode-plugin` is the reference example: `src/extension.ts` wires the store to a `TreeDataProvider`, and `src/view-model.ts` holds the pure logic (list/toggle) that is unit-tested without VS Code.
