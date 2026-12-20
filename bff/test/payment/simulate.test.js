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

// The simulator enrolled users for free whenever NODE_ENV wasn't 'production'.
describe('payment simulation', () => {
  let app;
  beforeEach(async () => { world.reset(); app = await startApp(); });
  afterEach(() => app.close());

  it('is off unless ENABLE_PAYMENT_SIMULATION=true', async () => {
    delete process.env.ENABLE_PAYMENT_SIMULATION;
    const token = world.signIn({ uid: 's1', email: 's@example.test', isStudent: true }, { isStudent: true });
    world.addCourse({ courseId: 'paid', title: 'Paid', price: 120 });

    const res = await app.call('POST', '/api/v1/payment/simulate', { token, body: { courseId: 'paid' } });

    expect(res.status).toBe(403);
    expect(world.enrollments).toHaveLength(0);
  });
});
