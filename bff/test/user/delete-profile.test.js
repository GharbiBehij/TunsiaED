import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../../src/config/firebase.js', async () => (await import('../support/fakes.js')).firebaseModule);
vi.mock('../../src/utils/EmailService.js', async () => (await import('../support/fakes.js')).emailModule);
vi.mock('../../src/Modules/User/repository/User.repository.js', async () => ({ userRepository: (await import('../support/fakes.js')).world.userRepository }));
vi.mock('../../src/Modules/payment/repository/Payment.repository.js', async () => ({ paymentRepository: (await import('../support/fakes.js')).world.paymentRepository }));
vi.mock('../../src/Modules/Course/repository/Course.repository.js', async () => ({ courseRepository: (await import('../support/fakes.js')).world.courseRepository }));
vi.mock('../../src/Modules/Enrollement/Repository/Enrollement.repository.js', async () => ({ enrollmentRepository: (await import('../support/fakes.js')).world.enrollmentRepository }));
vi.mock('../../src/Modules/Transaction/repository/Transaction.repository.js', async () => ({ transactionRepository: (await import('../support/fakes.js')).world.transactionRepository }));
vi.mock('../../src/Modules/Cart/repository/Cart.repository.js', async () => ({ cartRepository: (await import('../support/fakes.js')).world.cartRepository }));


const { world, startApp } = await import('../support/fakes.js');

// Audit #19: DELETE /user/me called the service without the actor, so it always failed.
describe('deleting my profile', () => {
  let app;
  beforeEach(async () => { world.reset(); app = await startApp(); });
  afterEach(() => app.close());

  it('removes the caller\'s own profile', async () => {
    const token = world.signIn({ uid: 's1', email: 's@example.test', isStudent: true }, { isStudent: true });
    const res = await app.call('DELETE', '/api/v1/user/me', { token });
    expect(res.status).toBe(200);
    expect(world.users.has('s1')).toBe(false);
  });
});
