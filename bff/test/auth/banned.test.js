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
const { authenticate } = await import('../../src/middlewares/auth.middleware.js');

// Audit #34: a banned user's existing token kept working until it expired.
async function authAs(token) {
  let status = null;
  let passed = false;
  const res = { status(c) { status = c; return this; }, json() { return this; } };
  await authenticate({ headers: { authorization: `Bearer ${token}` } }, res, () => { passed = true; });
  return { status, passed };
}

describe('banned users', () => {
  beforeEach(() => world.reset());

  it('are refused even with a still-valid token', async () => {
    const token = world.signIn({ uid: 'b1', email: 'b@example.test', isStudent: true, banned: true }, { isStudent: true });
    const result = await authAs(token);
    expect(result.passed).toBe(false);
    expect(result.status).toBe(403);
  });

  it('other users still get through', async () => {
    const token = world.signIn({ uid: 'ok', email: 'ok@example.test', isStudent: true }, { isStudent: true });
    expect((await authAs(token)).passed).toBe(true);
  });
});
