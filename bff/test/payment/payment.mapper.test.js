import { describe, it, expect } from 'vitest';
import { PaymentMapper } from '../../src/Modules/payment/mapper/Payment.mapper.js';

// Baseline invariant: a payment record can never be created in a paid state.
describe('PaymentMapper.toEntity', () => {
  it('always creates payments as pending, whatever status the caller passes', () => {
    const entity = PaymentMapper.toEntity({
      userId: 'u1',
      courseId: 'c1',
      amount: 50,
      status: 'completed',
    });
    expect(entity.status).toBe('pending');
    expect(entity.transactionId).toBeNull();
  });

  it('defaults currency to TND', () => {
    expect(PaymentMapper.toEntity({ userId: 'u1', amount: 1 }).currency).toBe('TND');
  });
});
