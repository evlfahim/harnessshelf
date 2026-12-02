# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.1.0] - 2026-12-03

### Added

- Core store (`@harnessshelf/core`): SQLite-backed entries (model/tool/prompt/harness config) with reason, status, tags; sessions; entry↔session links; per-entry change history; migrations.
- Core API: add/update/list/search entries, link/unlink sessions, record sessions with active entries, export/import (JSON), backup/restore, import from settings/config files with review proposals.
- CLI (`@harnessshelf/cli`): `add`, `list`, `search`, `link`, `history`, `session add`/`record`, `import` (review/confirm), `export`, `backup`, `restore`; id prefix/name lookup; `--status` validation.
- Web UI (`@harnessshelf/web`): browse/search/filter entries, detail view with reason + linked sessions + history, create/edit/delete, REST API (`/api/entries`, `/api/sessions`, `/api/tags`, `/api/meta`).
- VS Code plugin (`harnessshelf-vscode`): sidebar tree view of entries, toggle command that prompts for a reason when enabling, refresh command.
- End-to-end smoke test: create entry, link session, export, re-import.
