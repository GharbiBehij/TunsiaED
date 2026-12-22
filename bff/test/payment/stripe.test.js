import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import Stripe from 'stripe';

// Phase 3: Stripe Checkout (test mode). Fulfillment happens only on a signed
// webhook, is idempotent, checks the amount, and is safe to retry.

process.env.STRIPE_WEBHOOK_SECRET = 'whsec_test_secret';
process.env.STRIPE_SECRET_KEY = 'sk_test_dummy';
process.env.STRIPE_CURRENCY = 'usd';

vi.mock('../../src/config/firebase.js', async () => (await import('../support/fakes.js')).firebaseModule);
vi.mock('../../src/utils/EmailService.js', async () => (await import('../support/fakes.js')).emailModule);
vi.mock('../../src/Modules/User/repository/User.repository.js', async () => ({ userRepository: (await import('../support/fakes.js')).world.userRepository }));
vi.mock('../../src/Modules/payment/repository/Payment.repository.js', async () => ({ paymentRepository: (await import('../support/fakes.js')).world.paymentRepository }));
vi.mock('../../src/Modules/Course/repository/Course.repository.js', async () => ({ courseRepository: (await import('../support/fakes.js')).world.courseRepository }));
vi.mock('../../src/Modules/Enrollement/Repository/Enrollement.repository.js', async () => ({ enrollmentRepository: (await import('../support/fakes.js')).world.enrollmentRepository }));
vi.mock('../../src/Modules/Transaction/repository/Transaction.repository.js', async () => ({ transactionRepository: (await import('../support/fakes.js')).world.transactionRepository }));
vi.mock('../../src/Modules/Cart/repository/Cart.repository.js', async () => ({ cartRepository: (await import('../support/fakes.js')).world.cartRepository }));
vi.mock('../../src/Modules/Admin/repository/Admin.repository.js', async () => ({ adminRepository: (await import('../support/fakes.js')).world.adminRepository }));

// External boundary: the Stripe API call. Signature verification stays real.
const sessions = [];
vi.mock('../../src/adapters/stripeGateway.js', async (importOriginal) => ({
  ...(await importOriginal()),
  createCheckoutSession: async (params) => {
    sessions.push(params);
    return { id: `cs_test_${sessions.length}`, url: `https://checkout.stripe.test/${sessions.length}` };
  },
}));

const { world, startApp } = await import('../support/fakes.js');

const stripe = new Stripe('sk_test_dummy');

function sessionEvent(payment, overrides = {}, type = 'checkout.session.completed') {
  return {
    id: `evt_${Math.random().toString(36).slice(2)}`,
    type,
    data: {
      object: {
        id: 'cs_test_1',
        object: 'checkout.session',
        payment_status: 'paid',
        amount_total: Math.round(payment.amount * 100),
        currency: 'usd',
        client_reference_id: payment.userId,
        metadata: { paymentId: payment.paymentId },
        payment_intent: 'pi_test_1',
        ...overrides,
      },
    },
  };
}

async function deliver(app, event, { secret = 'whsec_test_secret' } = {}) {
  const payload = JSON.stringify(event);
  const signature = stripe.webhooks.generateTestHeaderString({ payload, secret });
  const res = await fetch(app.base + '/api/v1/payment/stripe/webhook', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Stripe-Signature': signature },
    body: payload,
  });
  return res.status;
}

describe('Stripe checkout and fulfillment', () => {
  let app;
  let token;

  beforeEach(async () => {
    world.reset();
    sessions.length = 0;
    token = world.signIn({ uid: 's1', email: 's1@example.test', isStudent: true }, { isStudent: true });
    world.addCourse({ courseId: 'c1', title: 'Course one', price: 120 });
    world.addCourse({ courseId: 'c2', title: 'Course two', price: 80 });
    app = await startApp();
    app.base = `http://127.0.0.1:${app.server.address().port}`;
  });

  afterEach(() => app.close());

  it('starts a Checkout Session for the owner, priced from the stored payment', async () => {
    const payment = world.addPayment({ userId: 's1', courseId: 'c1', courseTitle: 'Course one', amount: 120 });

    const res = await app.call('POST', '/api/v1/payment/checkout', { token, body: { paymentId: payment.paymentId } });

    expect(res.status).toBe(201);
    expect(res.body.checkoutUrl).toBe('https://checkout.stripe.test/1');
    expect(sessions[0]).toMatchObject({ amountMinor: 12000, currency: 'usd', paymentId: payment.paymentId, userId: 's1' });
    expect(world.payments.get(payment.paymentId).stripeSessionId).toBe('cs_test_1');
  });

  it("refuses to start checkout for someone else's or an already paid payment", async () => {
    const theirs = world.addPayment({ userId: 'other', courseId: 'c1', amount: 120 });
    const paid = world.addPayment({ userId: 's1', courseId: 'c1', amount: 120, status: 'completed' });

    expect((await app.call('POST', '/api/v1/payment/checkout', { token, body: { paymentId: theirs.paymentId } })).status).toBe(404);
    expect((await app.call('POST', '/api/v1/payment/checkout', { token, body: { paymentId: paid.paymentId } })).status).toBe(409);
    expect(sessions).toHaveLength(0);
  });

  it('fulfills a course purchase on a signed checkout.session.completed', async () => {
    const payment = world.addPayment({ userId: 's1', courseId: 'c1', courseTitle: 'Course one', amount: 120 });

    expect(await deliver(app, sessionEvent(payment))).toBe(200);

    const stored = world.payments.get(payment.paymentId);
    expect(stored.status).toBe('completed');
    expect(world.enrollments.map((e) => [e.courseId, e.paymentId])).toEqual([['c1', payment.paymentId]]);
    expect(world.transactions.get(stored.transactionId)).toMatchObject({ amount: 120, gatewayTransactionId: 'pi_test_1' });
  });

  it('rejects an event with a bad signature and changes nothing', async () => {
    const payment = world.addPayment({ userId: 's1', courseId: 'c1', amount: 120 });

    expect(await deliver(app, sessionEvent(payment), { secret: 'whsec_wrong' })).toBe(400);
    expect(world.payments.get(payment.paymentId).status).toBe('pending');
    expect(world.enrollments).toHaveLength(0);
  });

  it('fulfills once however many times the event is delivered', async () => {
    const payment = world.addPayment({ userId: 's1', courseId: 'c1', amount: 120 });
    const event = sessionEvent(payment);

    await deliver(app, event);
    await deliver(app, event);
    await deliver(app, sessionEvent(payment));

    expect(world.enrollments).toHaveLength(1);
    expect(world.transactions.size).toBe(1);
  });

  it('does not fulfill when the amount paid differs from the payment', async () => {
    const payment = world.addPayment({ userId: 's1', courseId: 'c1', amount: 120 });

    expect(await deliver(app, sessionEvent(payment, { amount_total: 1 }))).toBe(200);

    expect(world.payments.get(payment.paymentId).status).toBe('failed');
    expect(world.enrollments).toHaveLength(0);
  });

  it('recovers on retry after a failure part-way through fulfillment', async () => {
    const payment = world.addPayment({ userId: 's1', courseId: 'c1', amount: 120 });
    world.failOnce.add('createEnrollment');

    expect(await deliver(app, sessionEvent(payment))).toBe(500);
    expect(world.payments.get(payment.paymentId).status).toBe('pending');

    expect(await deliver(app, sessionEvent(payment))).toBe(200);
    expect(world.payments.get(payment.paymentId).status).toBe('completed');
    expect(world.enrollments).toHaveLength(1);
    expect(world.transactions.size).toBe(1);
  });

  it('enrolls every course of a paid bundle and empties those items from the cart', async () => {
    const cartItems = [
      { courseId: 'c1', courseTitle: 'Course one', price: 120 },
      { courseId: 'c2', courseTitle: 'Course two', price: 80 },
    ];
    world.carts.set('s1', { cartId: 's1', userId: 's1', items: cartItems.map((i, n) => ({ itemId: `i${n}`, ...i })) });
    const payment = world.addPayment({ userId: 's1', paymentType: 'bundle_purchase', cartItems, amount: 200 });

    await deliver(app, sessionEvent(payment));

    expect(world.enrollments.map((e) => e.courseId).sort()).toEqual(['c1', 'c2']);
    expect(world.carts.get('s1').items).toHaveLength(0);
  });

  it('activates a paid subscription with an expiry from the plan', async () => {
    world.plans.push({ id: 'pro', name: 'Pro', price: 30, billingCycle: 'month', isActive: true });
    const payment = world.addPayment({ userId: 's1', paymentType: 'subscription', planId: 'pro', amount: 30 });

    await deliver(app, sessionEvent(payment));

    const user = world.users.get('s1');
    expect(user.hasActiveSubscription).toBe(true);
    expect(user.activePlanId).toBe('pro');
    const days = (new Date(user.subscriptionExpiresAt) - Date.now()) / 86400000;
    expect(days).toBeGreaterThan(29);
    expect(days).toBeLessThan(31.5);
  });

  it('marks the payment failed when the session expires unpaid', async () => {
    const payment = world.addPayment({ userId: 's1', courseId: 'c1', amount: 120 });

    await deliver(app, sessionEvent(payment, { payment_status: 'unpaid' }, 'checkout.session.expired'));

    expect(world.payments.get(payment.paymentId).status).toBe('failed');
  });

  it('is not throttled by the payment rate limit', async () => {
    const payment = world.addPayment({ userId: 's1', courseId: 'c1', amount: 120 });
    const statuses = [];
    for (let i = 0; i < 12; i++) statuses.push(await deliver(app, sessionEvent(payment)));
    expect(statuses.every((s) => s === 200)).toBe(true);
  });
});
