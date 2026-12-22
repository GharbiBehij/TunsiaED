import { it, expect, vi } from 'vitest';

// Audit #29: dashboards sort enrollments by `enrolledAt`, but the DAO only wrote
// `enrollmentDate`; Firestore drops documents missing the sort field.
const written = [];
vi.mock('../../src/config/firebase.js', () => ({
  db: { collection: () => ({ add: async (doc) => { written.push(doc); return { id: 'e1' }; } }) },
  auth: {},
}));
const { enrollmentDao } = await import('../../src/Modules/Enrollement/model/dao/Enrollement.dao.js');

it('writes enrolledAt, the field dashboards sort on', async () => {
  await enrollmentDao.createEnrollment('u1', { courseId: 'c1' }, 'p1', 't1');
  expect(written[0].enrolledAt).toBeInstanceOf(Date);
});
