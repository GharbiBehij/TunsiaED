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

// Audit #18: GET /payment/paymee/status/:token used an undefined paymentRepository.
describe('payment status by gateway token', () => {
  let app;
  beforeEach(async () => { world.reset(); app = await startApp(); });
  afterEach(() => app.close());

  it('returns the status to the payment owner and hides it from others', async () => {
    const owner = world.signIn({ uid: 'o', email: 'o@example.test', isStudent: true }, { isStudent: true });
    const other = world.signIn({ uid: 'x', email: 'x@example.test', isStudent: true }, { isStudent: true });
    world.addPayment({ userId: 'o', courseId: 'c', amount: 10, paymeeToken: 'tok1' });

    const mine = await app.call('GET', '/api/v1/payment/paymee/status/tok1', { token: owner });
    const theirs = await app.call('GET', '/api/v1/payment/paymee/status/tok1', { token: other });

    expect(mine.status).toBe(200);
    expect(mine.body.status).toBe('pending');
    expect(theirs.status).toBe(404);
  });
});
