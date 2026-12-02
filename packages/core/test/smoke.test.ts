import { describe, it, expect } from 'vitest';
import { shelfInfo } from '../src/index.js';

describe('core scaffold', () => {
  it('reports shelf info', () => {
    const info = shelfInfo();
    expect(info.name).toBe('@harnessshelf/core');
    expect(info.version).toBe('0.1.0');
  });
});
