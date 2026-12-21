import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../../src/config/firebase.js', async () => (await import('../support/fakes.js')).firebaseModule);
vi.mock('../../src/utils/EmailService.js', async () => (await import('../support/fakes.js')).emailModule);
vi.mock('../../src/Modules/User/repository/User.repository.js', async () => ({ userRepository: (await import('../support/fakes.js')).world.userRepository }));
vi.mock('../../src/Modules/payment/repository/Payment.repository.js', async () => ({ paymentRepository: (await import('../support/fakes.js')).world.paymentRepository }));
vi.mock('../../src/Modules/Course/repository/Course.repository.js', async () => ({ courseRepository: (await import('../support/fakes.js')).world.courseRepository }));
vi.mock('../../src/Modules/Enrollement/Repository/Enrollement.repository.js', async () => ({ enrollmentRepository: (await import('../support/fakes.js')).world.enrollmentRepository }));
vi.mock('../../src/Modules/Transaction/repository/Transaction.repository.js', async () => ({ transactionRepository: (await import('../support/fakes.js')).world.transactionRepository }));
vi.mock('../../src/Modules/Cart/repository/Cart.repository.js', async () => ({ cartRepository: (await import('../support/fakes.js')).world.cartRepository }));


const { world } = await import('../support/fakes.js');
const { coursePurchaseOrchestrator } = await import('../../src/orchestrators/CoursePurchase.orchestrator.js');

// Audit #13: enrollments created by a purchase stored paymentId: null.
describe('purchase fulfillment', () => {
  beforeEach(() => world.reset());

  it('links the enrollment to its payment and transaction', async () => {
    world.signIn({ uid: 's1', email: 's@example.test', isStudent: true });
    world.addCourse({ courseId: 'c1', title: 'C1', price: 50 });
    const payment = world.addPayment({ userId: 's1', courseId: 'c1', courseTitle: 'C1', amount: 50 });

    await coursePurchaseOrchestrator.completePurchase({ uid: 's1', email: 's@example.test' }, {
      paymentId: payment.paymentId, gatewayTransactionId: 'gw1', paymentGateway: 'test',
    });

    const [enrollment] = world.enrollments;
    expect(enrollment.paymentId).toBe(payment.paymentId);
    expect(enrollment.transactionId).toBe(world.payments.get(payment.paymentId).transactionId);
  });
});
