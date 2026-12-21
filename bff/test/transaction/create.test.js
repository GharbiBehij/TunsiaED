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

// Audit #26: POST /transaction called a missing method. Clients must never create
// transactions (that would complete payments), so the route is removed.
describe('client-created transactions', () => {
  let app;
  beforeEach(async () => { world.reset(); app = await startApp(); });
  afterEach(() => app.close());

  it('do not exist as a route', async () => {
    const token = world.signIn({ uid: 's1', email: 's@example.test', isStudent: true }, { isStudent: true });
    const payment = world.addPayment({ userId: 's1', courseId: 'c', amount: 10 });

    const res = await app.call('POST', '/api/v1/transaction', { token, body: { paymentId: payment.paymentId } });

    expect(res.status).toBe(404);
    expect(world.payments.get(payment.paymentId).status).toBe('pending');
  });
});
