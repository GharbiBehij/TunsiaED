// In-memory fakes for the external boundary (Firebase Auth) and the repository layer.
// Use with vi.mock in each test file, e.g.
//   vi.mock('../../src/config/firebase.js', async () => (await import('../support/fakes.js')).firebaseModule);
//   vi.mock('../../src/Modules/payment/repository/Payment.repository.js', async () =>
//     ({ paymentRepository: (await import('../support/fakes.js')).world.paymentRepository }));
// Call world.reset() in beforeEach.

let nextId = 1;
const id = (prefix) => `${prefix}_${nextId++}`;

export const world = {
  tokens: new Map(), // token -> decoded claims
  users: new Map(),
  payments: new Map(),
  courses: new Map(),
  enrollments: [],
  carts: new Map(),
  transactions: new Map(),
  plans: [],
  promoCodes: new Map(),
  progress: new Map(),
  lessons: [],
  emails: [],
  claims: new Map(), // uid -> custom claims set through the Admin SDK
  failOnce: new Set(), // e.g. 'createEnrollment': the next call throws once

  reset() {
    this.tokens.clear();
    this.users.clear();
    this.payments.clear();
    this.courses.clear();
    this.enrollments.length = 0;
    this.carts.clear();
    this.transactions.clear();
    this.plans.length = 0;
    this.promoCodes.clear();
    this.progress.clear();
    this.lessons.length = 0;
    this.emails.length = 0;
    this.claims.clear();
    this.failOnce.clear();
  },

  maybeFail(op) {
    if (this.failOnce.delete(op)) throw new Error(`injected failure: ${op}`);
  },

  /** Register a user and return the bearer token that authenticates as them. */
  signIn(user, claims = {}) {
    const token = `token-${user.uid}`;
    this.users.set(user.uid, { ...user });
    this.tokens.set(token, { uid: user.uid, email: user.email, ...claims });
    return token;
  },

  addCourse(course) {
    const raw = { isPublished: true, currency: 'TND', ...course };
    this.courses.set(raw.courseId, raw);
    return raw;
  },

  addPayment(payment) {
    const raw = { paymentId: id('pay'), status: 'pending', currency: 'TND', createdAt: new Date(), ...payment };
    this.payments.set(raw.paymentId, raw);
    return raw;
  },

  userRepository: {
    async onboard(uid, data) {
      const existing = world.users.get(uid) || {};
      const raw = { ...existing, uid, ...data };
      world.users.set(uid, raw);
      return raw;
    },
    async findByUid(uid) {
      return world.users.get(uid) || null;
    },
    async updateProfile(uid, updates) {
      const raw = { ...world.users.get(uid), ...updates };
      world.users.set(uid, raw);
      return raw;
    },
    async deleteProfile(uid) {
      world.users.delete(uid);
      return { message: 'User deleted successfully' };
    },
    async getAdmins() {
      return [...world.users.values()].filter((u) => u.isAdmin);
    },
    async getInstructors() {
      return [...world.users.values()].filter((u) => u.isInstructor);
    },
    async getStudents() {
      return [...world.users.values()].filter((u) => u.isStudent);
    },
  },

  paymentRepository: {
    async createPayment(data) {
      return world.addPayment({ ...data, status: 'pending' });
    },
    async findByPaymentId(paymentId) {
      return world.payments.get(paymentId) || null;
    },
    async updatePayment(paymentId, updates) {
      const raw = { ...world.payments.get(paymentId), ...updates };
      world.payments.set(paymentId, raw);
      return raw;
    },
    async findPaymentsByUser(userId) {
      return [...world.payments.values()].filter((p) => p.userId === userId);
    },
    async findPaymentsByCourse(courseId) {
      return [...world.payments.values()].filter((p) => p.courseId === courseId);
    },
    async findPaymentsByStatus(status) {
      return [...world.payments.values()].filter((p) => p.status === status);
    },
    async findByStripeSessionId(sessionId) {
      return [...world.payments.values()].find((p) => p.stripeSessionId === sessionId) || null;
    },
    async findByPaymeeToken(token) {
      return [...world.payments.values()].find((p) => p.paymeeToken === token) || null;
    },
  },

  courseRepository: {
    async findByCourseId(courseId) {
      return world.courses.get(courseId) || null;
    },
    async findAllCourses() {
      return [...world.courses.values()];
    },
  },

  enrollmentRepository: {
    async createEnrollment(userId, data, paymentId, transactionId) {
      world.maybeFail('createEnrollment');
      // Mirrors the DAO: one enrollment per user and course (id = userId_courseId).
      const enrollmentId = `${userId}_${data.courseId}`;
      const existing = world.enrollments.find((e) => e.enrollmentId === enrollmentId);
      if (existing) return existing;
      const raw = {
        enrollmentId,
        userId,
        courseId: data.courseId,
        status: 'active',
        enrollmentDate: new Date(),
        enrolledAt: new Date(),
        paymentId: paymentId || null,
        transactionId: transactionId || null,
      };
      world.enrollments.push(raw);
      return raw;
    },
    async findByEnrollmentId(enrollmentId) {
      return world.enrollments.find((e) => e.enrollmentId === enrollmentId) || null;
    },
    async findUserEnrollments(userId) {
      return world.enrollments.filter((e) => e.userId === userId);
    },
    async getCourseEnrollments(courseId) {
      return world.enrollments.filter((e) => e.courseId === courseId);
    },
    async checkUserEnrollment(userId, courseId) {
      return world.enrollments.some((e) => e.userId === userId && e.courseId === courseId);
    },
  },

  transactionRepository: {
    async createTransaction(data) {
      world.maybeFail('createTransaction');
      // Mirrors the DAO: a caller-supplied transactionId makes creation idempotent.
      if (data.transactionId && world.transactions.has(data.transactionId)) {
        return world.transactions.get(data.transactionId);
      }
      const raw = { transactionId: data.transactionId || id('txn'), createdAt: new Date(), ...data };
      world.transactions.set(raw.transactionId, raw);
      return raw;
    },
    async findByTransactionId(transactionId) {
      return world.transactions.get(transactionId) || null;
    },
    async updateTransaction(transactionId, data) {
      const raw = { ...world.transactions.get(transactionId), ...data };
      world.transactions.set(transactionId, raw);
      return raw;
    },
    async findTransactionsByPayment(paymentId) {
      return [...world.transactions.values()].filter((t) => t.paymentId === paymentId);
    },
  },

  progressRepository: {
    async getProgressById(progressId) {
      return world.progress.get(progressId) || null;
    },
    async updateProgress(progressId, updates) {
      const raw = { ...world.progress.get(progressId), ...updates };
      world.progress.set(progressId, raw);
      return raw;
    },
    async markItemCompleted(progressId, itemId) {
      // Mirrors the DAO's arithmetic.
      const p = world.progress.get(progressId);
      const completedItems = [...new Set([...(p.completedItems || []), itemId])];
      const progress = Math.floor((completedItems.length / (p.totalItems || 1)) * 100);
      return this.updateProgress(progressId, { completedItems, progress, completed: progress >= 100 });
    },
  },

  lessonRepository: {
    async findByLessonId(lessonId) {
      return world.lessons.find((l) => l.lessonId === lessonId) || null;
    },
    async findLessonsByCourse(courseId) {
      return world.lessons.filter((l) => l.courseId === courseId);
    },
  },

  promoCodeRepository: {
    async findByCode(code) {
      return world.promoCodes.get(code) || null;
    },
    async findById(promoCodeId) {
      return [...world.promoCodes.values()].find((p) => p.id === promoCodeId) || null;
    },
    async incrementUsage(promoCodeId) {
      const promo = [...world.promoCodes.values()].find((p) => p.id === promoCodeId);
      if (promo) promo.usedCount = (promo.usedCount || 0) + 1;
      return promo || null;
    },
  },

  adminRepository: {
    async getSubscriptionPlans() {
      return world.plans;
    },
  },

  cartRepository: {
    async findByUserId(userId) {
      return world.carts.get(userId) || null;
    },
    async createCart(userId, data) {
      const raw = { cartId: userId, userId, items: [], ...data };
      world.carts.set(userId, raw);
      return raw;
    },
    async addItem(userId, item) {
      const cart = world.carts.get(userId) || { cartId: userId, userId, items: [] };
      if (!cart.items.some((i) => i.courseId === item.courseId)) cart.items.push(item);
      world.carts.set(userId, cart);
      return cart;
    },
    async removeItemByCourseId(userId, courseId) {
      const cart = world.carts.get(userId);
      if (cart) cart.items = cart.items.filter((i) => i.courseId !== courseId);
      return cart || null;
    },
    async clearCart(userId) {
      const cart = world.carts.get(userId);
      if (cart) cart.items = [];
      return cart || null;
    },
    async isCourseInCart(userId, courseId) {
      return !!world.carts.get(userId)?.items.some((i) => i.courseId === courseId);
    },
  },
};

const unavailable = new Proxy({}, {
  get() {
    throw new Error('Firestore is not available in tests: fake the repository instead');
  },
});

/** Replacement for src/utils/EmailService.js (SMTP is an external boundary): records sends. */
const recordEmail = (type) => async (data) => {
  world.emails.push({ type, ...data });
  return { success: true };
};
export const emailModule = {
  default: {
    sendEmail: recordEmail('raw'),
    sendPaymentSuccessEmail: recordEmail('payment_success'),
    sendPaymentFailedEmail: recordEmail('payment_failed'),
    sendEnrollmentConfirmationEmail: recordEmail('enrollment_confirmation'),
  },
};

/** Replacement for src/config/firebase.js: fake Auth, no database. */
export const firebaseModule = {
  initFirebase: () => {},
  db: unavailable,
  auth: {
    async verifyIdToken(token) {
      const claims = world.tokens.get(token);
      if (!claims) throw new Error('invalid token');
      return { ...claims, ...world.claims.get(claims.uid) };
    },
    async setCustomUserClaims(uid, claims) {
      world.claims.set(uid, { ...claims });
    },
    async getUser(uid) {
      return { uid, customClaims: world.claims.get(uid) || {} };
    },
    async updateUser(uid, props) {
      return { uid, ...props };
    },
  },
};

/** Start createApp() on a random port. */
export async function startApp() {
  const { createApp } = await import('../../src/app.js');
  const server = createApp().listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, path, { token, body } = {}) => {
    const res = await fetch(base + path, {
      method,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    return { status: res.status, body: await res.json().catch(() => null) };
  };
  return { server, call, close: () => new Promise((r) => server.close(r)) };
}
