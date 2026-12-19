import { describe, it, expect, vi, beforeEach } from 'vitest';

// Audit #28: POST /cart/checkout always crashed (paymentService was never imported
// in the controller), and it charged the prices stored in the cart.

vi.mock('../../src/config/firebase.js', async () => (await import('../support/fakes.js')).firebaseModule);
vi.mock('../../src/utils/EmailService.js', async () => (await import('../support/fakes.js')).emailModule);
vi.mock('../../src/Modules/User/repository/User.repository.js', async () => ({ userRepository: (await import('../support/fakes.js')).world.userRepository }));
vi.mock('../../src/Modules/payment/repository/Payment.repository.js', async () => ({ paymentRepository: (await import('../support/fakes.js')).world.paymentRepository }));
vi.mock('../../src/Modules/Course/repository/Course.repository.js', async () => ({ courseRepository: (await import('../support/fakes.js')).world.courseRepository }));
vi.mock('../../src/Modules/Enrollement/Repository/Enrollement.repository.js', async () => ({ enrollmentRepository: (await import('../support/fakes.js')).world.enrollmentRepository }));
vi.mock('../../src/Modules/Transaction/repository/Transaction.repository.js', async () => ({ transactionRepository: (await import('../support/fakes.js')).world.transactionRepository }));
vi.mock('../../src/Modules/Cart/repository/Cart.repository.js', async () => ({ cartRepository: (await import('../support/fakes.js')).world.cartRepository }));

const { world, startApp } = await import('../support/fakes.js');
const { coursePurchaseOrchestrator } = await import('../../src/orchestrators/CoursePurchase.orchestrator.js');

describe('cart checkout', () => {
  beforeEach(() => {
    world.reset();
    world.addCourse({ courseId: 'c1', title: 'Course one', price: 120 });
    world.addCourse({ courseId: 'c2', title: 'Course two', price: 80 });
    world.carts.set('student1', {
      cartId: 'student1',
      userId: 'student1',
      items: [
        { itemId: 'i1', courseId: 'c1', courseTitle: 'Course one', price: 1 },
        { itemId: 'i2', courseId: 'c2', courseTitle: 'Course two', price: 1 },
      ],
    });
  });

  it('creates one pending payment charged at the current course prices', async () => {
    expect(typeof coursePurchaseOrchestrator.checkoutCart).toBe('function');

    const result = await coursePurchaseOrchestrator.checkoutCart({ uid: 'student1' });

    const payment = world.payments.get(result.paymentId);
    expect(payment.amount).toBe(200);
    expect(payment.status).toBe('pending');
    expect(payment.paymentType).toBe('bundle_purchase');
    expect(payment.cartItems.map((i) => [i.courseId, i.price])).toEqual([['c1', 120], ['c2', 80]]);
  });

  it('refuses to charge for a course the student already owns', async () => {
    world.enrollments.push({ enrollmentId: 'e1', userId: 'student1', courseId: 'c2', status: 'active' });

    const outcome = await coursePurchaseOrchestrator.checkoutCart({ uid: 'student1' }).then(
      () => 'charged',
      (error) => error.status
    );

    expect(outcome).toBe(409);
    expect(world.payments.size).toBe(0);
  });

  it('is reachable over HTTP and returns the payment to pay', async () => {
    const token = world.signIn({ uid: 'student1', email: 's1@example.test', isStudent: true }, { isStudent: true });
    const app = await startApp();
    try {
      const res = await app.call('POST', '/api/v1/cart/checkout', { token });
      expect(res.status).toBe(201);
      expect(res.body.amount).toBe(200);
      expect(world.payments.get(res.body.paymentId).amount).toBe(200);
    } finally {
      await app.close();
    }
  });
});
