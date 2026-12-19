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

// Audit #2: the paid-course check was `price > 0 && !paymentId`, so any string
// passed as paymentId enrolled the caller in a paid course for free.

describe('direct enrollment', () => {
  let app;
  let token;

  beforeEach(async () => {
    world.reset();
    token = world.signIn({ uid: 'student1', email: 's1@example.test', isStudent: true }, { isStudent: true });
    world.addCourse({ courseId: 'paid-course', title: 'Paid course', price: 120 });
    world.addCourse({ courseId: 'free-course', title: 'Free course', price: 0 });
    app = await startApp();
  });

  afterEach(() => app.close());

  it('refuses a paid course, whatever paymentId the client sends', async () => {
    const res = await app.call('POST', '/api/v1/enrollment/enroll', {
      token,
      body: { courseId: 'paid-course', paymentId: 'anything' },
    });

    expect(world.enrollments).toHaveLength(0);
    expect(res.status).toBe(402);
  });

  it('still enrolls the student in a free course', async () => {
    const res = await app.call('POST', '/api/v1/enrollment/enroll', { token, body: { courseId: 'free-course' } });

    expect(res.status).toBe(201);
    expect(world.enrollments.map((e) => e.courseId)).toEqual(['free-course']);
  });
});
