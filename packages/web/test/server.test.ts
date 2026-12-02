import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';

let server: any; let base: string; let tmp: string;

beforeAll(async () => {
  tmp = mkdtempSync(path.join(tmpdir(), 'shelf-web-'));
  process.env.HARNESSSHELF_DB = path.join(tmp, 'test.db');
  const mod = await import('../src/server.js');
  server = mod.createServer();
  await new Promise<void>(r => server.listen(0, r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  await new Promise(r => server.close(r));
  rmSync(tmp, { recursive: true, force: true });
});

describe('web API', () => {
  it('serves index.html', async () => {
    const res = await fetch(base + '/');
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('HarnessShelf');
  });

  it('creates, lists, fetches, updates, deletes an entry', async () => {
    const create = await fetch(base + '/api/entries', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ type: 'model', name: 'gpt-test', reason: 'fast', tags: ['llm'] }) });
    expect(create.status).toBe(201);
    const entry = await create.json();
    expect(entry.name).toBe('gpt-test');

    const list = await (await fetch(base + '/api/entries?q=gpt-test')).json();
    expect(list.some((e: any) => e.id === entry.id)).toBe(true);

    const detail = await (await fetch(base + '/api/entries/' + entry.id)).json();
    expect(detail.reason).toBe('fast');
    expect(detail.history.length).toBeGreaterThan(0);

    const patch = await fetch(base + '/api/entries/' + entry.id, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status: 'disabled', historyReason: 'test' }) });
    expect(patch.status).toBe(200);
    expect((await patch.json()).status).toBe('disabled');

    const del = await fetch(base + '/api/entries/' + entry.id, { method: 'DELETE' });
    expect((await del.json()).deleted).toBe(true);
  });

  it('rejects invalid entry type', async () => {
    const res = await fetch(base + '/api/entries', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ type: 'bogus', name: 'x' }) });
    expect(res.status).toBe(400);
  });

  it('lists meta and tags', async () => {
    const meta = await (await fetch(base + '/api/meta')).json();
    expect(meta.types).toContain('model');
    const tags = await (await fetch(base + '/api/tags')).json();
    expect(Array.isArray(tags)).toBe(true);
  });

  it('aggregates tags from tagged entries', async () => {
    const tag = 'regression-tag-' + Date.now();
    const e1 = await (await fetch(base + '/api/entries', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ type: 'model', name: 'tagged-1', reason: 'r', tags: [tag, 'shared-tag'] }) })).json();
    const e2 = await (await fetch(base + '/api/entries', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ type: 'tool', name: 'tagged-2', reason: 'r', tags: [tag, 'other-tag'] }) })).json();
    expect(e1.id).toBeTruthy(); expect(e2.id).toBeTruthy();
    const tags = await (await fetch(base + '/api/tags')).json();
    expect(tags).toContain(tag);
    expect(tags).toContain('shared-tag');
    expect(tags).toContain('other-tag');
    // deduplicated
    expect(tags.filter((t: string) => t === tag).length).toBe(1);
  });
});

describe('sessions API', () => {
  it('records a session with active entries and fetches it', async () => {
    const entry = await (await fetch(base + '/api/entries', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ type: 'tool', name: 't-rec', reason: 'r' }) })).json();
    const res = await fetch(base + '/api/sessions', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'sess-web', entryIds: [entry.id] }) });
    expect(res.status).toBe(201);
    const session = await res.json();
    const detail = await (await fetch(base + '/api/sessions/' + session.id)).json();
    expect(detail.entries.some((e: any) => e.id === entry.id)).toBe(true);
  });
});
