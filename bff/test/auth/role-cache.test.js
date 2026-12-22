import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../../src/config/firebase.js', async () => (await import('../support/fakes.js')).firebaseModule);
vi.mock('../../src/utils/EmailService.js', async () => (await import('../support/fakes.js')).emailModule);
vi.mock('../../src/Modules/User/repository/User.repository.js', async () => ({ userRepository: (await import('../support/fakes.js')).world.userRepository }));
vi.mock('../../src/Modules/payment/repository/Payment.repository.js', async () => ({ paymentRepository: (await import('../support/fakes.js')).world.paymentRepository }));
vi.mock('../../src/Modules/Course/repository/Course.repository.js', async () => ({ courseRepository: (await import('../support/fakes.js')).world.courseRepository }));
vi.mock('../../src/Modules/Enrollement/Repository/Enrollement.repository.js', async () => ({ enrollmentRepository: (await import('../support/fakes.js')).world.enrollmentRepository }));
vi.mock('../../src/Modules/Transaction/repository/Transaction.repository.js', async () => ({ transactionRepository: (await import('../support/fakes.js')).world.transactionRepository }));
vi.mock('../../src/Modules/Cart/repository/Cart.repository.js', async () => ({ cartRepository: (await import('../support/fakes.js')).world.cartRepository }));


const deleted = [];
vi.mock('../../src/core/cache/cacheClient.js', async (importOriginal) => ({
  ...(await importOriginal()),
  cacheClient: {
    get: async () => null, set: async () => {}, invalidate: async () => {}, delPattern: async () => {},
    del: async (key) => { deleted.push(key); },
  },
}));

const { world } = await import('../support/fakes.js');
const { adminService } = await import('../../src/Modules/Admin/service/Admin.service.js');

// Audit #14: role changes by an admin left the 10-minute profile cache in place,
// so approval (or a decline) took up to 10 minutes to apply.
describe('admin role decisions', () => {
  beforeEach(() => { world.reset(); deleted.length = 0; });
  const admin = { uid: 'admin', isAdmin: true };

  it('clear the cached profile on approval', async () => {
    world.signIn({ uid: 'p1', email: 'p@example.test', isInstructor: true, instructorStatus: 'pending' });
    await adminService.approveInstructor(admin, 'p1');
    expect(deleted).toContain('user_profile_p1');
  });

  it('clear the cached profile on decline', async () => {
    world.signIn({ uid: 'p2', email: 'q@example.test', isInstructor: true, instructorStatus: 'pending' });
    await adminService.declineInstructor(admin, 'p2', 'not yet');
    expect(deleted).toContain('user_profile_p2');
  });
});
