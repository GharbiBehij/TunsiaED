import { it, expect, vi } from 'vitest';

// Audit #27: the DAO dropped cartItems / promo fields, so a paid bundle enrolled nothing.
const written = [];
vi.mock('../../src/config/firebase.js', () => ({
  db: { collection: () => ({ add: async (doc) => { written.push(doc); return { id: 'p1' }; } }) },
  auth: {},
}));
const { paymentDao } = await import('../../src/Modules/payment/Model/dao/Payment.dao.js');

it('stores bundle items and promo details with the payment', async () => {
  const cartItems = [{ courseId: 'c1', courseTitle: 'C1', price: 50 }];
  await paymentDao.createPayment({
    userId: 'u1', amount: 40, cartItems, promoCode: 'SAVE10', promoDiscount: 10, originalAmount: 50,
    paymentType: 'bundle_purchase',
  });
  expect(written[0]).toMatchObject({ cartItems, promoCode: 'SAVE10', promoDiscount: 10, originalAmount: 50 });
});
