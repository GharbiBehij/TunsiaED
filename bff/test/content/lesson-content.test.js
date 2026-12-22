import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../../src/config/firebase.js', async () => (await import('../support/fakes.js')).firebaseModule);
vi.mock('../../src/utils/EmailService.js', async () => (await import('../support/fakes.js')).emailModule);
vi.mock('../../src/Modules/User/repository/User.repository.js', async () => ({ userRepository: (await import('../support/fakes.js')).world.userRepository }));
vi.mock('../../src/Modules/payment/repository/Payment.repository.js', async () => ({ paymentRepository: (await import('../support/fakes.js')).world.paymentRepository }));
vi.mock('../../src/Modules/Course/repository/Course.repository.js', async () => ({ courseRepository: (await import('../support/fakes.js')).world.courseRepository }));
vi.mock('../../src/Modules/Enrollement/Repository/Enrollement.repository.js', async () => ({ enrollmentRepository: (await import('../support/fakes.js')).world.enrollmentRepository }));
vi.mock('../../src/Modules/Transaction/repository/Transaction.repository.js', async () => ({ transactionRepository: (await import('../support/fakes.js')).world.transactionRepository }));
vi.mock('../../src/Modules/Cart/repository/Cart.repository.js', async () => ({ cartRepository: (await import('../support/fakes.js')).world.cartRepository }));

vi.mock('../../src/Modules/Lesson/repository/Lesson.repository.js', async () => ({ lessonRepository: (await import('../support/fakes.js')).world.lessonRepository }));

const { world, startApp } = await import('../support/fakes.js');
const { LessonMapper } = await import('../../src/Modules/Lesson/mapper/Lesson.mapper.js');
const { UserMapper } = await import('../../src/Modules/User/mapper/User.mapper.js');

// Audit #31: lessons had no content fields at all. Audit #35: subscription access was
// checked only in the browser, and subscriptions never expired.

const DAY = 86400000;

describe('lesson content model', () => {
  it('stores content, video and resources, but the public lesson view omits them', () => {
    const entity = LessonMapper.toEntity('c1', 'ch1', { title: 'L', content: 'Body', videoUrl: 'https://v.test/1', resources: [{ name: 'pdf', url: 'https://r.test/1' }] });
    expect(entity).toMatchObject({ content: 'Body', videoUrl: 'https://v.test/1', resources: [{ name: 'pdf', url: 'https://r.test/1' }] });
    expect(LessonMapper.toEntityUpdate({ content: 'New', videoUrl: null })).toMatchObject({ content: 'New', videoUrl: null });
    expect(LessonMapper.toModel('l1', entity)).not.toHaveProperty('content');
  });
});

describe('subscription status', () => {
  it('is inactive once the expiry date has passed', () => {
    const expired = UserMapper.toModel({ uid: 'u', hasActiveSubscription: true, subscriptionExpiresAt: new Date(Date.now() - DAY) });
    const current = UserMapper.toModel({ uid: 'u', hasActiveSubscription: true, subscriptionExpiresAt: new Date(Date.now() + DAY) });
    expect(expired.hasActiveSubscription).toBe(false);
    expect(current.hasActiveSubscription).toBe(true);
  });
});

describe('GET /lesson/:lessonId/content', () => {
  let app;
  const lesson = (id, courseId) => ({ lessonId: id, courseId, chapterId: 'ch', title: id, isPublished: true, content: `content of ${id}`, videoUrl: `https://v.test/${id}` });

  beforeEach(async () => {
    world.reset();
    world.addCourse({ courseId: 'paid', title: 'Paid', price: 100, instructorId: 'teacher' });
    world.addCourse({ courseId: 'sys', title: 'System', price: 30, isSystemCourse: true, instructorId: 'system' });
    world.lessons.push(lesson('l-paid', 'paid'), lesson('l-sys', 'sys'));
    app = await startApp();
  });

  afterEach(() => app.close());

  const get = (token, id) => app.call('GET', `/api/v1/lesson/${id}/content`, { token });
  const student = (uid, extra = {}) => world.signIn({ uid, email: `${uid}@example.test`, isStudent: true, ...extra }, { isStudent: true });

  it('serves the content to an enrolled student', async () => {
    const token = student('enrolled');
    world.enrollments.push({ enrollmentId: 'enrolled_paid', userId: 'enrolled', courseId: 'paid', status: 'active' });

    const res = await get(token, 'l-paid');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ content: 'content of l-paid', videoUrl: 'https://v.test/l-paid' });
  });

  it('refuses a student who is not enrolled', async () => {
    expect((await get(student('outsider'), 'l-paid')).status).toBe(403);
  });

  it("serves the course's own instructor", async () => {
    const token = world.signIn({ uid: 'teacher', email: 't@example.test', isInstructor: true, instructorStatus: 'approved' }, { isInstructor: true });
    expect((await get(token, 'l-paid')).status).toBe(200);
  });

  it('serves a system course to an active subscriber, not to an expired one', async () => {
    const active = student('sub', { hasActiveSubscription: true, subscriptionExpiresAt: new Date(Date.now() + DAY) });
    const expired = student('old', { hasActiveSubscription: true, subscriptionExpiresAt: new Date(Date.now() - DAY) });

    expect((await get(active, 'l-sys')).status).toBe(200);
    expect((await get(expired, 'l-sys')).status).toBe(403);
  });

  it('requires authentication', async () => {
    expect((await app.call('GET', '/api/v1/lesson/l-paid/content')).status).toBe(401);
  });
});
