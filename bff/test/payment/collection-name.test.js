import { it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';

// Audit #23: Admin read `Payments` while payments are written to `payments`;
// Firestore names are case-sensitive, so admin revenue was always 0.
it("every DAO reads payments from the 'payments' collection", () => {
  const files = readdirSync('src', { recursive: true }).filter((f) => f.endsWith('.dao.js'));
  const offenders = files.filter((f) => /collection\(\s*['"]Payments['"]/.test(readFileSync(join('src', f), 'utf8')));
  expect(offenders).toEqual([]);
});
