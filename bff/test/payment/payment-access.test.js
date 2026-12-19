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

// Audit #6 and neighbours: payment records were readable by any logged-in user,
// any user could create a payment with an amount of their choosing, and any
// instructor could list the payments of any course.

describe('payment access', () => {
  let app;
  let owner;
  let stranger;
  let admin;
  let instructor;
  let payment;

  beforeEach(async () => {
    world.reset();
    owner = world.signIn({ uid: 'owner', email: 'o@example.test', isStudent: true }, { isStudent: true });
    stranger = world.signIn({ uid: 'stranger', email: 'x@example.test', isStudent: true }, { isStudent: true });
    admin = world.signIn({ uid: 'admin', email: 'a@example.test', isAdmin: true }, { isAdmin: true });
    instructor = world.signIn(
      { uid: 'teacher', email: 't@example.test', isInstructor: true, instructorStatus: 'approved' },
      { isInstructor: true }
    );
    world.addCourse({ courseId: 'theirs', title: 'Their course', price: 50, instructorId: 'teacher' });
    world.addCourse({ courseId: 'other', title: 'Other course', price: 50, instructorId: 'someone-else' });
    payment = world.addPayment({ userId: 'owner', courseId: 'other', amount: 50 });
    app = await startApp();
  });

  afterEach(() => app.close());

  it('hides a payment from users who do not own it', async () => {
    const res = await app.call('GET', `/api/v1/payment/${payment.paymentId}`, { token: stranger });
    expect(res.status).toBe(404);
  });

  it('shows a payment to its owner and to admins', async () => {
    expect((await app.call('GET', `/api/v1/payment/${payment.paymentId}`, { token: owner })).status).toBe(200);
    expect((await app.call('GET', `/api/v1/payment/${payment.paymentId}`, { token: admin })).status).toBe(200);
  });

  it('does not let a student create a payment with an amount of their choosing', async () => {
    const res = await app.call('POST', '/api/v1/payment', {
      token: owner,
      body: { courseId: 'other', amount: 0.001, courseTitle: 'x' },
    });
    expect(res.status).toBe(403);
    expect(world.payments.size).toBe(1);
  });

  it("refuses an instructor the payments of a course they don't teach", async () => {
    const res = await app.call('GET', '/api/v1/payment/course/other', { token: instructor });
    expect(res.status).toBe(403);
  });

  it('lets an instructor list the payments of their own course', async () => {
    const res = await app.call('GET', '/api/v1/payment/course/theirs', { token: instructor });
    expect(res.status).toBe(200);
  });
});
