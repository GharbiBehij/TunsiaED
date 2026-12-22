import { describe, it, expect, vi, beforeEach } from 'vitest';

// Audit #33: promo codes validated but were never applied to the amount charged.
vi.mock('../../src/config/firebase.js', async () => (await import('../support/fakes.js')).firebaseModule);
vi.mock('../../src/utils/EmailService.js', async () => (await import('../support/fakes.js')).emailModule);
vi.mock('../../src/Modules/User/repository/User.repository.js', async () => ({ userRepository: (await import('../support/fakes.js')).world.userRepository }));
vi.mock('../../src/Modules/payment/repository/Payment.repository.js', async () => ({ paymentRepository: (await import('../support/fakes.js')).world.paymentRepository }));
vi.mock('../../src/Modules/Course/repository/Course.repository.js', async () => ({ courseRepository: (await import('../support/fakes.js')).world.courseRepository }));
vi.mock('../../src/Modules/Enrollement/Repository/Enrollement.repository.js', async () => ({ enrollmentRepository: (await import('../support/fakes.js')).world.enrollmentRepository }));
vi.mock('../../src/Modules/Transaction/repository/Transaction.repository.js', async () => ({ transactionRepository: (await import('../support/fakes.js')).world.transactionRepository }));
vi.mock('../../src/Modules/Cart/repository/Cart.repository.js', async () => ({ cartRepository: (await import('../support/fakes.js')).world.cartRepository }));
vi.mock('../../src/Modules/Admin/repository/Admin.repository.js', async () => ({ adminRepository: (await import('../support/fakes.js')).world.adminRepository }));
vi.mock('../../src/Modules/PromoCode/repository/PromoCode.repository.js', async () => ({ promoCodeRepository: (await import('../support/fakes.js')).world.promoCodeRepository }));

const { world } = await import('../support/fakes.js');
const { coursePurchaseOrchestrator: orchestrator } = await import('../../src/orchestrators/CoursePurchase.orchestrator.js');

const user = { uid: 's1', email: 's@example.test' };
const promo = (code, extra) => world.promoCodes.set(code, { id: `promo_${code}`, code, isActive: true, usedCount: 0, ...extra });

describe('promo codes at purchase', () => {
  beforeEach(() => {
    world.reset();
    world.signIn({ uid: 's1', email: 's@example.test', isStudent: true });
    world.addCourse({ courseId: 'c1', title: 'C1', price: 120 });
    world.addCourse({ courseId: 'c2', title: 'C2', price: 80 });
  });

  it('charges the discounted amount for a single course and records the promo', async () => {
    promo('TEN', { discountType: 'percentage', discountValue: 10 });

    const { paymentId } = await orchestrator.initiatePurchase(user, { courseId: 'c1', promoCode: 'TEN' });

    expect(world.payments.get(paymentId)).toMatchObject({
      amount: 108, originalAmount: 120, promoDiscount: 12, promoCode: 'TEN', promoCodeId: 'promo_TEN',
    });
  });

  it('applies a fixed discount to a cart checkout', async () => {
    promo('FIFTY', { discountType: 'fixed', discountValue: 50 });
    world.carts.set('s1', { cartId: 's1', userId: 's1', items: [
      { itemId: 'i1', courseId: 'c1', courseTitle: 'C1', price: 120 },
      { itemId: 'i2', courseId: 'c2', courseTitle: 'C2', price: 80 },
    ] });

    const { paymentId } = await orchestrator.checkoutCart(user, { promoCode: 'FIFTY' });

    expect(world.payments.get(paymentId)).toMatchObject({ amount: 150, originalAmount: 200, promoDiscount: 50 });
  });

  it('refuses an invalid code and creates no payment', async () => {
    const outcome = await orchestrator.initiatePurchase(user, { courseId: 'c1', promoCode: 'NOPE' }).then(() => 'created', (e) => e.status);

    expect(outcome).toBe(400);
    expect(world.payments.size).toBe(0);
  });

  it('counts a use once the discounted payment is fulfilled, not before', async () => {
    promo('TEN', { discountType: 'percentage', discountValue: 10 });
    const { paymentId } = await orchestrator.initiatePurchase(user, { courseId: 'c1', promoCode: 'TEN' });
    expect(world.promoCodes.get('TEN').usedCount).toBe(0);

    await orchestrator.fulfillPayment(paymentId, { gateway: 'test', gatewayTransactionId: 'g1' });
    await orchestrator.fulfillPayment(paymentId, { gateway: 'test', gatewayTransactionId: 'g1' });

    expect(world.promoCodes.get('TEN').usedCount).toBe(1);
  });

  it('keeps the plan on a subscription payment so fulfillment can activate it', async () => {
    world.plans.push({ id: 'pro', name: 'Pro', price: 30, billingCycle: 'month', isActive: true });

    const { paymentId } = await orchestrator.initiatePurchase(user, { planId: 'pro' });

    expect(world.payments.get(paymentId)).toMatchObject({ planId: 'pro', paymentType: 'subscription', amount: 30 });
  });
});
