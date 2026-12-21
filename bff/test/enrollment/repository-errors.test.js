import { describe, it, expect, vi } from 'vitest';

// Audit #12: read errors became [] / false, so "already enrolled" passed and
// "has access" failed during a Firestore outage. Errors must propagate.
vi.mock('../../src/Modules/Enrollement/model/dao/Enrollement.dao.js', () => ({
  enrollmentDao: new Proxy({}, { get: () => async () => { throw new Error('firestore down'); } }),
}));
const { enrollmentRepository } = await import('../../src/Modules/Enrollement/Repository/Enrollement.repository.js');

describe('enrollment repository during a database outage', () => {
  it('propagates errors from user enrollment reads', async () => {
    await expect(enrollmentRepository.findUserEnrollments('u1')).rejects.toThrow('firestore down');
  });
  it('propagates errors from enrollment checks', async () => {
    await expect(enrollmentRepository.checkUserEnrollment('u1', 'c1')).rejects.toThrow('firestore down');
  });
  it('propagates errors from course enrollment reads', async () => {
    await expect(enrollmentRepository.getCourseEnrollments('c1')).rejects.toThrow('firestore down');
  });
});
