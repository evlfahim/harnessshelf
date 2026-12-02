# HarnessShelf

> A local-first shelf that records why each model, tool, and prompt is enabled, links every entry to the sessions that used it, and turns a settings dump into a searchable, reasoned knowledge base.

Task: HarnessShelf: local-first harness shelf that remembers why each model/tool/prompt is enabled and links to sessions; better than settings dumps by attaching context, later a VS Code plugin #devtools #vscode #web _(idea from Jarvis)_

## Why it is better than what exists
- Settings dumps with no rationale (entries are just on/off flags)
- Session logs that record what ran but not why
- Generic local-first apps that store data without linking it to context
- VS Code settings.json with no provenance or session traceability

## Features
- Entry types: model, tool, prompt (and harness config), each with a reason/rationale field and status (enabled/disabled/deprecated)
- Session linking: every entry links to the sessions that used it, and sessions list their active entries
- Local-first storage: SQLite (or JSON file) on disk, no network required, portable export/import
- Search and filter by type, status, tag, and reason text
- Change history per entry (who/when/why changed)
- Web UI (local server) for browsing, plus a CLI for scripting
- VS Code plugin that shows the shelf in the sidebar and surfaces the reason when a model/tool is toggled
- Import from existing settings/config files (e.g., settings.json, harness config) with a guided review step

## Stack
TypeScript/Node.js with a local web UI (plain HTML/CSS/JS or lightweight frontend), SQLite via better-sqlite3, core logic in a separate package from the UI

## Becoming a plugin
VS Code extension: the core shelf logic lives in a framework-agnostic TypeScript package (@harnessshelf/core) with a small CLI; the VS Code plugin is a thin wrapper that reads/writes the same local store and renders the shelf in a sidebar tree view, reusing the core API rather than duplicating logic

## Steps
- [x] 1. Set up the repo: TypeScript/Node project with npm workspaces, vitest, and a packages/core + packages/web layout
- [x] 2. Define the data model (entries, sessions, entry-session links, history) and write the SQLite schema with migrations
- [x] 3. Implement the core store API (add/update/list/search entries, link sessions, record history) with unit tests
- [x] 4. Build the CLI (add, list, search, link, history) over the core API with tests
- [x] 5. Implement import from a settings/config file with a review/confirm step and tests
- [x] 6. Build the local web UI (browse, search, filter, detail view with reason + linked sessions + history)
- [x] 7. Add session recording: CLI/UI command to log a session and attach active entries
- [x] 8. Add export/import (JSON) and a portable backup command with tests
- [x] 9. Write the VS Code plugin skeleton (package.json, extension entry, sidebar tree view) calling the core package
- [x] 10. Wire the plugin to the local store and add a toggle command that prompts for the reason when enabling an entry
- [x] 11. Add end-to-end smoke test: create entry, link session, export, re-import
- [x] 12. Write the README: how to run the web UI and CLI, how to install the VS Code plugin, and how to turn the core into a plugin
- [ ] 13. Validate --status in CLI list/search and error on invalid values
- [ ] 14. Skip duplicate session_linked history when entry is already linked to a session
- [ ] 15. Support id prefix or name lookup for entry/session ids in CLI commands
- [ ] 16. Verify /api/tags aggregates tags from tagged entries and add a regression test
