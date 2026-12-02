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
