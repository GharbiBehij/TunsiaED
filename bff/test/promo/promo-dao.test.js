import { it, expect, vi } from 'vitest';

// Audit #30: the promo DAO used admin.firestore.FieldValue without importing admin,
// so creating or redeeming a code always failed.
const updates = [];
vi.mock('../../src/config/firebase.js', () => ({
  db: { collection: () => ({ doc: () => ({ update: async (d) => { updates.push(d); } }) }) },
  auth: {},
}));
const { promoCodeDao } = await import('../../src/Modules/PromoCode/model/dao/PromoCode.dao.js');

it('records a redemption with an atomic increment', async () => {
  const result = await promoCodeDao.incrementUsage('promo_1').then(() => 'ok', (e) => e.message);
  expect(result === 'ok', 'redemption failed').toBe(true);
  expect(updates[0].usedCount).toBeDefined();
});
