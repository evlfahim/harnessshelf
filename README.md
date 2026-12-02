# HarnessShelf

A local-first shelf that records **why** each model, tool, and prompt is enabled, links every entry to the sessions that used it, and turns a settings dump into a searchable, reasoned knowledge base.

![HarnessShelf desktop](docs/screenshots/desktop.png)

![HarnessShelf mobile](docs/screenshots/mobile.png)

## Why it's better than the alternatives

| Alternative | What it gives you | What it misses |
| --- | --- | --- |
| Settings dumps (`settings.json`, harness config) | On/off flags | The *reason* each thing is enabled |
| Session logs | What ran | Why it ran, and which entries were active |
| Generic local-first apps | Data on disk | Linkage between entries and sessions |
| VS Code `settings.json` | Preferences | Provenance and session traceability |

HarnessShelf attaches a rationale, tags, and change history to every entry, and links it to the sessions that used it — so a settings dump becomes a searchable, reasoned knowledge base.

## Features

- **Entry types**: model, tool, prompt, harness config — each with a reason/rationale and status (enabled / disabled / deprecated)
- **Session linking**: every entry links to the sessions that used it; sessions list their active entries
- **Local-first storage**: SQLite on disk, no network required; portable JSON export/import and backup/restore
- **Search & filter** by type, status, tag, and reason text
- **Change history** per entry (who/when/why changed)
- **Web UI** (local server) for browsing, plus a **CLI** for scripting
- **VS Code plugin**: sidebar tree view + a toggle command that prompts for the reason when enabling an entry
- **Import** from existing settings/config files with a guided review step

## Install & run

Requires Node.js >= 20.

```sh
npm install
npm run build
```

### Web UI

```sh
npm run dev:web                                    # tsx dev server
npm run build && npm start --workspace=@harnessshelf/web
```

Serves a local UI at `http://localhost:4317` (override with `PORT`). Data lives in `./harnessshelf.db` (override with `HARNESSSHELF_DB`).

### CLI

```sh
node packages/cli/dist/index.js --db ./harnessshelf.db add --type model --name gpt-x --reason "fast" --tags a,b
node packages/cli/dist/index.js --db ./harnessshelf.db list [--type model] [--status enabled] [--tag a]
node packages/cli/dist/index.js --db ./harnessshelf.db search "fast"
node packages/cli/dist/index.js --db ./harnessshelf.db session record --name my-session --entries <entry-id>,<entry-id>
node packages/cli/dist/index.js --db ./harnessshelf.db link <entry-id|name> <session-id|name> [--note ...]
node packages/cli/dist/index.js --db ./harnessshelf.db history <entry-id|name>
node packages/cli/dist/index.js --db ./harnessshelf.db export [--out backup.json]
node packages/cli/dist/index.js --db ./harnessshelf.db backup ./backup.json
```

CLI commands accept full ids, id prefixes, or exact/unique names for entries and sessions. After `npm run build`, the `harnessshelf` binary is available via the workspace (`npm link --workspace=@harnessshelf/cli` or `npx harnessshelf`).

## Tests

```sh
npm test
```

Runs the vitest suites across all packages (core, CLI, web, VS Code plugin).

## VS Code plugin

The extension renders the shelf in the sidebar and toggles entries with a reason prompt. It calls `@harnessshelf/core` — no duplicated logic.

```sh
npm install
npm run build --workspace @harnessshelf/core
npm run build --workspace harnessshelf-vscode
```

- Open this repo in VS Code and press **F5** to try it in development.
- To install as a `.vsix`: `cd packages/vscode-plugin && npx @vscode/vsce package && code --install-extension harnessshelf-vscode-*.vsix`

Sidebar view `harnessshelf.sidebar` lists all entries (type · status); clicking an entry toggles enabled/disabled. Commands: `harnessshelf.toggleEntry` (prompts for a required reason when enabling) and `harnessshelf.refresh`. Config: `harnessshelf.dbPath`.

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

The VS Code extension in `packages/vscode-plugin` is the reference example.

## Layout

- `packages/core` — framework-agnostic core (`@harnessshelf/core`): data model, SQLite store, API
- `packages/web` — local web UI (`@harnessshelf/web`)
- `packages/cli` — CLI (`@harnessshelf/cli`): `harnessshelf` binary
- `packages/vscode-plugin` — VS Code extension (`harnessshelf-vscode`)

## License

MIT
