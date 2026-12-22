import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../../src/config/firebase.js', async () => (await import('../support/fakes.js')).firebaseModule);
vi.mock('../../src/utils/EmailService.js', async () => (await import('../support/fakes.js')).emailModule);
vi.mock('../../src/Modules/User/repository/User.repository.js', async () => ({ userRepository: (await import('../support/fakes.js')).world.userRepository }));
vi.mock('../../src/Modules/payment/repository/Payment.repository.js', async () => ({ paymentRepository: (await import('../support/fakes.js')).world.paymentRepository }));
vi.mock('../../src/Modules/Course/repository/Course.repository.js', async () => ({ courseRepository: (await import('../support/fakes.js')).world.courseRepository }));
vi.mock('../../src/Modules/Enrollement/Repository/Enrollement.repository.js', async () => ({ enrollmentRepository: (await import('../support/fakes.js')).world.enrollmentRepository }));
vi.mock('../../src/Modules/Transaction/repository/Transaction.repository.js', async () => ({ transactionRepository: (await import('../support/fakes.js')).world.transactionRepository }));
vi.mock('../../src/Modules/Cart/repository/Cart.repository.js', async () => ({ cartRepository: (await import('../support/fakes.js')).world.cartRepository }));

vi.mock('../../src/Modules/Progress/repository/Progress.repository.js', async () => ({ progressRepository: (await import('../support/fakes.js')).world.progressRepository }));
vi.mock('../../src/Modules/Lesson/repository/Lesson.repository.js', async () => ({ lessonRepository: (await import('../support/fakes.js')).world.lessonRepository }));

const { world, startApp } = await import('../support/fakes.js');

// Audit #32: students could PATCH their progress to completed, and with
// totalItems 0 any single (even made-up) item counted as 100%: self-awarded certificates.
describe('course progress', () => {
  let app;
  let token;

  beforeEach(async () => {
    world.reset();
    token = world.signIn({ uid: 's1', email: 's@example.test', isStudent: true }, { isStudent: true });
    world.lessons.push(
      { lessonId: 'l1', courseId: 'c1', isPublished: true },
      { lessonId: 'l2', courseId: 'c1', isPublished: true },
      { lessonId: 'draft', courseId: 'c1', isPublished: false }
    );
    // As created at enrollment: totalItems 0.
    world.progress.set('p1', { progressId: 'p1', userId: 's1', enrollmentId: 'e1', moduleType: 'course', moduleId: 'c1', totalItems: 0, completedItems: [], progress: 0, completed: false });
    app = await startApp();
  });

  afterEach(() => app.close());

  it('ignores a client PATCH that claims completion', async () => {
    await app.call('PATCH', '/api/v1/progress/p1', { token, body: { completed: true, progress: 100, completedItems: ['l1', 'l2'] } });

    expect(world.progress.get('p1')).toMatchObject({ completed: false, progress: 0, completedItems: [] });
  });

  it('refuses to mark an item that is not a lesson of the course', async () => {
    const res = await app.call('POST', '/api/v1/progress/p1/complete-item', { token, body: { itemId: 'made-up' } });

    expect(res.status).toBe(400);
    expect(world.progress.get('p1').completed).toBe(false);
  });

  it('counts completion against the published lessons of the course', async () => {
    await app.call('POST', '/api/v1/progress/p1/complete-item', { token, body: { itemId: 'l1' } });
    expect(world.progress.get('p1')).toMatchObject({ progress: 50, completed: false, totalItems: 2 });

    await app.call('POST', '/api/v1/progress/p1/complete-item', { token, body: { itemId: 'l2' } });
    expect(world.progress.get('p1')).toMatchObject({ progress: 100, completed: true });
  });
});
