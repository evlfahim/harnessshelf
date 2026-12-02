export const CORE_VERSION = '0.1.0';

export interface ShelfInfo {
  name: string;
  version: string;
}

export function shelfInfo(): ShelfInfo {
  return { name: '@harnessshelf/core', version: CORE_VERSION };
}

export * from './types.js';
export * from './migrations.js';
export * from './db.js';
export * from './store.js';
export * from './import.js';
export * from './export.js';
