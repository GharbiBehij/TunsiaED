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

// Audit #3: the cart stored the price sent by the client and checkout charged it,
// so a real payment of 0.001 bought any course.

describe('cart pricing', () => {
  let app;
  let token;

  beforeEach(async () => {
    world.reset();
    token = world.signIn({ uid: 'student1', email: 's1@example.test', isStudent: true }, { isStudent: true });
    world.addCourse({ courseId: 'paid-course', title: 'Paid course', price: 120, instructorName: 'Ines' });
    app = await startApp();
  });

  afterEach(() => app.close());

  it("stores the course's own price and title, ignoring what the client sends", async () => {
    await app.call('POST', '/api/v1/cart/items', {
      token,
      body: { courseId: 'paid-course', price: 0.001, courseTitle: 'Bargain', instructorName: 'x' },
    });

    const [item] = world.carts.get('student1').items;
    expect(item.price).toBe(120);
    expect(item.courseTitle).toBe('Paid course');
  });

  it('accepts an item with only a courseId', async () => {
    const res = await app.call('POST', '/api/v1/cart/items', { token, body: { courseId: 'paid-course' } });

    expect(res.status).toBeLessThan(300);
    expect(world.carts.get('student1').items.map((i) => i.price)).toEqual([120]);
  });

  it('prices synced localStorage items from the course', async () => {
    await app.call('POST', '/api/v1/cart/sync', {
      token,
      body: { items: [{ courseId: 'paid-course', price: 0.001, title: 'Bargain' }] },
    });

    expect(world.carts.get('student1').items.map((i) => i.price)).toEqual([120]);
  });
});
