import { describe, it, expect } from 'vitest';
import { shelfInfo } from '@harnessshelf/core';

describe('web scaffold', () => {
  it('resolves the core package', () => {
    expect(shelfInfo().name).toBe('@harnessshelf/core');
  });
});
