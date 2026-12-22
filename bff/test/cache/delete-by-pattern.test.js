import { it, expect } from 'vitest';
import * as cache from '../../src/core/cache/cacheClient.js';

// Audit #20: invalidation used KEYS, which blocks Redis while it walks every key.
it('deletes matching keys page by page with SCAN, never KEYS', async () => {
  expect(typeof cache.deleteByPattern).toBe('function');
  const pages = { 0: ['7', ['dashboard:student:a', 'dashboard:student:b']], 7: ['0', ['dashboard:student:c']] };
  const deleted = [];
  const redis = {
    keys: async () => { throw new Error('KEYS must not be used'); },
    scan: async (cursor, match, pattern) => {
      expect([match, pattern]).toEqual(['MATCH', 'dashboard:student:*']);
      return pages[cursor];
    },
    del: async (...keys) => { deleted.push(...keys); },
  };

  await cache.deleteByPattern(redis, 'dashboard:student:*');

  expect(deleted).toEqual(['dashboard:student:a', 'dashboard:student:b', 'dashboard:student:c']);
});
