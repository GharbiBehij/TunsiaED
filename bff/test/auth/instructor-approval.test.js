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
const { authenticate } = await import('../../src/middlewares/auth.middleware.js');
const { requireRole } = await import('../../src/middlewares/Role.middleware.js');

// Audit #5: signing up as an instructor granted instructor access at once. The
// approval written by admins (instructorStatus) was never read, and /user/onboard
// could be called again to switch role.

/** Run authenticate + requireRole('admin', 'instructor') as an instructor-only route does. */
async function instructorRouteAs(token) {
  const req = { headers: { authorization: `Bearer ${token}` } };
  let status = null;
  let body = null;
  let passed = false;
  const res = {
    status(code) { status = code; return this; },
    json(payload) { body = payload; return this; },
  };
  await authenticate(req, res, () => {
    requireRole('admin', 'instructor')(req, res, () => { passed = true; });
  });
  return { passed, status, body };
}

describe('instructor approval', () => {
  let app;

  beforeEach(async () => {
    world.reset();
    app = await startApp();
  });

  afterEach(() => app.close());

  it('records a new instructor sign-up as pending', async () => {
    const token = world.signIn({ uid: 'newbie', email: 'n@example.test' });
    world.users.delete('newbie'); // no profile yet: this is the onboarding call

    await app.call('POST', '/api/v1/user/onboard', { token, body: { email: 'n@example.test', role: 'instructor' } });

    expect(world.users.get('newbie').instructorStatus).toBe('pending');
  });

  it('keeps a pending instructor out of instructor routes', async () => {
    const token = world.signIn(
      { uid: 'pending', email: 'p@example.test', isInstructor: true, instructorStatus: 'pending' },
      { isInstructor: true }
    );

    const result = await instructorRouteAs(token);

    expect(result.passed).toBe(false);
    expect(result.status).toBe(403);
  });

  it('lets an instructor in once an admin approves them', async () => {
    const token = world.signIn(
      { uid: 'pending', email: 'p@example.test', isInstructor: true, instructorStatus: 'pending' },
      { isInstructor: true }
    );
    const adminToken = world.signIn({ uid: 'admin', email: 'a@example.test', isAdmin: true }, { isAdmin: true });

    const approval = await app.call('PATCH', '/api/v1/admin/instructors/pending/approve', { token: adminToken });

    expect(approval.status).toBe(200);
    expect((await instructorRouteAs(token)).passed).toBe(true);
  });

  it('does not let an existing student re-onboard as an instructor', async () => {
    const token = world.signIn({ uid: 'student1', email: 's1@example.test', isStudent: true }, { isStudent: true });

    const res = await app.call('POST', '/api/v1/user/onboard', {
      token,
      body: { email: 's1@example.test', role: 'instructor' },
    });

    expect(res.status).toBe(409);
    expect(world.users.get('student1').isInstructor).not.toBe(true);
    expect(world.claims.get('student1')?.isInstructor).not.toBe(true);
  });
});
