import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Audit #1: POST /payment/purchase/complete let a client mark its own pending
// payment completed and get enrolled, without the gateway ever confirming payment.

vi.mock('../../src/config/firebase.js', async () => (await import('../support/fakes.js')).firebaseModule);
vi.mock('../../src/utils/EmailService.js', async () => (await import('../support/fakes.js')).emailModule);
vi.mock('../../src/Modules/User/repository/User.repository.js', async () => ({ userRepository: (await import('../support/fakes.js')).world.userRepository }));
vi.mock('../../src/Modules/payment/repository/Payment.repository.js', async () => ({ paymentRepository: (await import('../support/fakes.js')).world.paymentRepository }));
vi.mock('../../src/Modules/Course/repository/Course.repository.js', async () => ({ courseRepository: (await import('../support/fakes.js')).world.courseRepository }));
vi.mock('../../src/Modules/Enrollement/Repository/Enrollement.repository.js', async () => ({ enrollmentRepository: (await import('../support/fakes.js')).world.enrollmentRepository }));
vi.mock('../../src/Modules/Transaction/repository/Transaction.repository.js', async () => ({ transactionRepository: (await import('../support/fakes.js')).world.transactionRepository }));
vi.mock('../../src/Modules/Cart/repository/Cart.repository.js', async () => ({ cartRepository: (await import('../support/fakes.js')).world.cartRepository }));

const { world, startApp } = await import('../support/fakes.js');

describe('completing a purchase from the client', () => {
  let app;
  let token;
  let payment;

  beforeEach(async () => {
    world.reset();
    token = world.signIn({ uid: 'student1', email: 's1@example.test', isStudent: true }, { isStudent: true });
    world.addCourse({ courseId: 'paid-course', title: 'Paid course', price: 120 });
    payment = world.addPayment({ userId: 'student1', courseId: 'paid-course', courseTitle: 'Paid course', amount: 120 });
    app = await startApp();
  });

  afterEach(() => app.close());

  it('leaves the payment pending and creates no enrollment', async () => {
    await app.call('POST', '/api/v1/payment/purchase/complete', {
      token,
      body: { paymentId: payment.paymentId, gatewayTransactionId: 'made-up', paymentGateway: 'card' },
    });

    expect(world.payments.get(payment.paymentId).status).toBe('pending');
    expect(world.enrollments).toHaveLength(0);
  });
});
