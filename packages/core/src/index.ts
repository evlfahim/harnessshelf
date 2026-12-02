export const CORE_VERSION = '0.1.0';

export interface ShelfInfo {
  name: string;
  version: string;
}

export function shelfInfo(): ShelfInfo {
  return { name: '@harnessshelf/core', version: CORE_VERSION };
}
