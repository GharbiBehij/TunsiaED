// Course Purchase Orchestrator
// Orchestrates transaction + payment + enrollment flow
import { paymentService } from '../Modules/payment/service/Payment.service.js';
import { transactionService } from '../Modules/Transaction/service/Transaction.service.js';
import { enrollmentService } from '../Modules/Enrollement/service/Enrollement.service.js';
import { courseService } from '../Modules/Course/service/Course.service.js';
import { userService } from '../Modules/User/service/User.service.js';
import { cacheClient, REDIS_KEY_REGISTRY } from '../core/cache/cacheClient.js';
import { adminService } from '../Modules/Admin/service/Admin.service.js';
import { cartService } from '../Modules/Cart/service/Cart.service.js';
import { createCheckoutSession, toMinorUnits, checkoutCurrency } from '../adapters/stripeGateway.js';
import emailService from '../utils/EmailService.js';
import { promoCodeService } from '../Modules/PromoCode/service/PromoCode.service.js';

const FRONTEND_BASE_URL = process.env.FRONTEND_BASE_URL || 'https://tunisiaed-811f6.web.app';
const CYCLE_DAYS = { month: 30, monthly: 30, year: 365, yearly: 365, annual: 365 };

const httpError = (message, status) => Object.assign(new Error(message), { status });

export class CoursePurchaseOrchestrator {
  /**
   * Price a purchase on the server, applying an optional promo code.
   * @returns {Promise<{amount: number, promo: Object}>} promo holds the fields stored on the payment
   */
  async _price(subtotal, promoCode, courseId = null) {
    if (!promoCode) return { amount: subtotal, promo: {} };
    let result;
    try {
      result = await promoCodeService.validatePromoCode(promoCode, subtotal, courseId);
    } catch (error) {
      throw httpError(error.message, 400);
    }
    const discount = Math.min(result.discount, subtotal);
    return {
      amount: Math.round((subtotal - discount) * 1000) / 1000,
      promo: { promoCode: result.code, promoCodeId: result.promoCodeId, promoDiscount: discount, originalAmount: subtotal },
    };
  }

  /**
   * Initiate purchase (course or subscription)
   * @param {Object} user - Authenticated user
   * @param {Object} purchaseData - { courseId?, planId?, paymentType, paymentMethod }
   * @returns {Promise<Object>} Payment DTO
   */
  async initiatePurchase(user, purchaseData) {
    console.log('🔄 [Orchestrator] initiatePurchase called:', {
      userId: user.uid,
      courseId: purchaseData.courseId,
      planId: purchaseData.planId,
      paymentType: purchaseData.paymentType,
    });

    let itemTitle;
    let itemPrice;
    let itemCurrency;
    let itemId;

    // Subscription purchase
    if (purchaseData.planId) {
      console.log('📋 [Orchestrator] Processing subscription purchase...');
      const plan = await adminService.getSubscriptionPlanByIdPublic(purchaseData.planId);
      if (!plan) {
        throw new Error('Subscription plan not found');
      }
      itemTitle = `${plan.name} Subscription`;
      itemPrice = plan.price || 0;
      itemCurrency = 'TND';
      itemId = purchaseData.planId;
    }
    // Single course purchase
    else if (purchaseData.courseId) {
      console.log('📚 [Orchestrator] Processing course purchase:', purchaseData.courseId);
      const course = await courseService.getCourseByIdInternal(purchaseData.courseId);
      if (!course) {
        console.error('❌ [Orchestrator] Course not found:', purchaseData.courseId);
        throw new Error('Course not found');
      }
      console.log('✅ [Orchestrator] Course found:', course.title);

      // Check if already enrolled
      console.log('🔍 [Orchestrator] Checking enrollment status...');
      const enrollments = await enrollmentService.getUserEnrollments(user.uid);
      const alreadyEnrolled = enrollments.some((e) => e.courseId === purchaseData.courseId);
      if (alreadyEnrolled) {
        console.error('⛔ [Orchestrator] User already enrolled in course');
        throw new Error('Already enrolled in this course');
      }
      console.log('✅ [Orchestrator] Enrollment check passed');

      itemTitle = course.title;
      itemPrice = course.price || 0;
      itemCurrency = course.currency || 'TND';
      itemId = purchaseData.courseId;
    } else {
      throw new Error('Either courseId or planId is required');
    }

    console.log('💾 [Orchestrator] Creating payment record:', {
      amount: itemPrice,
      currency: itemCurrency,
      courseTitle: itemTitle,
    });

    const priced = await this._price(itemPrice, purchaseData.promoCode, purchaseData.courseId || null);

    const payment = await paymentService.createPaymentInternal({
      ...priced.promo,
      userId: user.uid,
      courseId: purchaseData.courseId || null,
      planId: purchaseData.planId || null,
      courseTitle: itemTitle,
      amount: priced.amount,
      currency: itemCurrency,
      paymentType:
        purchaseData.paymentType || (purchaseData.planId ? 'subscription' : 'course_purchase'),
      subscriptionType: purchaseData.subscriptionType || null,
      paymentMethod: purchaseData.paymentMethod || null,
      status: 'pending',
    });

    console.log('✅ [Orchestrator] Payment record created:', payment.paymentId);

    const responseDto = {
      paymentId: payment.paymentId,
      amount: payment.amount,
      currency: payment.currency,
      courseId: payment.courseId,
      planId: payment.planId,
      courseTitle: payment.courseTitle,
      status: payment.status,
    };
    console.log('✅ [Orchestrator] Returning DTO with paymentId:', responseDto.paymentId);
    return responseDto;
  }

  /**
   * Check out the user's cart: one pending bundle payment, priced from the current
   * course records (never from prices stored in the cart).
   * @param {Object} user - Authenticated user ({ uid })
   * @returns {Promise<{paymentId: string, amount: number}>}
   */
  async checkoutCart(user, { promoCode } = {}) {
    const cart = await cartService.getCart(user.uid);
    if (!cart.items.length) {
      const error = new Error('Cart is empty');
      error.status = 400;
      throw error;
    }

    const owned = new Set((await enrollmentService.getUserEnrollments(user.uid)).map((e) => e.courseId));
    const alreadyOwned = cart.items.filter((item) => owned.has(item.courseId));
    if (alreadyOwned.length) {
      const error = new Error(`Already enrolled in: ${alreadyOwned.map((i) => i.courseTitle).join(', ')}`);
      error.status = 409;
      throw error;
    }

    const cartItems = [];
    for (const item of cart.items) {
      const course = await courseService.getCourseByIdInternal(item.courseId);
      if (!course) {
        const error = new Error(`Course not found: ${item.courseId}`);
        error.status = 400;
        throw error;
      }
      cartItems.push({ courseId: item.courseId, courseTitle: course.title, price: course.price || 0 });
    }

    const subtotal = cartItems.reduce((sum, item) => sum + item.price, 0);
    const priced = await this._price(subtotal, promoCode);

    const payment = await paymentService.createPaymentInternal({
      ...priced.promo,
      userId: user.uid,
      cartItems,
      courseId: null,
      courseTitle: `${cartItems.length} courses bundle`,
      amount: priced.amount,
      currency: 'TND',
      paymentType: 'bundle_purchase',
      paymentMethod: 'paymee',
      status: 'pending',
    });

    return { paymentId: payment.paymentId, amount: payment.amount };
  }

  /**
   * Start Stripe Checkout for one of the user's pending payments.
   * The amount comes from the stored payment, which only server flows create.
   */
  async startCheckout(user, paymentId) {
    const payment = await paymentService.getPaymentById(paymentId);
    if (!payment || payment.userId !== user.uid) throw httpError('Payment not found', 404);
    if (payment.status !== 'pending') throw httpError(`Payment is ${payment.status}`, 409);

    const currency = checkoutCurrency();
    const session = await createCheckoutSession({
      paymentId,
      userId: user.uid,
      email: user.email,
      title: payment.courseTitle,
      amountMinor: toMinorUnits(payment.amount, currency),
      currency,
      successUrl: `${FRONTEND_BASE_URL}/payment/${paymentId}?status=success`,
      cancelUrl: `${FRONTEND_BASE_URL}/payment/${paymentId}?status=cancel`,
    });

    await paymentService.updatePaymentInternal(paymentId, {
      stripeSessionId: session.id,
      checkoutUrl: session.url,
      paymentMethod: 'stripe',
    });
    return { paymentId, checkoutUrl: session.url, sessionId: session.id };
  }

  /**
   * Handle a verified Stripe event. Throws only on errors worth a retry
   * (the webhook then answers 500 and Stripe redelivers).
   */
  async handleStripeEvent(event) {
    const session = event.data?.object;
    const paymentId = session?.metadata?.paymentId;
    if (!paymentId || session.object !== 'checkout.session') return { ignored: true };

    const payment = await paymentService.getPaymentById(paymentId);
    if (!payment) return { ignored: true, reason: 'unknown payment' };

    switch (event.type) {
      case 'checkout.session.completed':
      case 'checkout.session.async_payment_succeeded': {
        if (session.payment_status !== 'paid') return { ignored: true, reason: 'not paid yet' };
        const currency = checkoutCurrency();
        const matches =
          session.amount_total === toMinorUnits(payment.amount, currency) &&
          session.currency === currency &&
          session.client_reference_id === payment.userId;
        if (!matches) {
          await this.failPayment(payment, 'Paid amount, currency or customer does not match the payment');
          return { failed: true };
        }
        return this.fulfillPayment(paymentId, {
          gateway: 'stripe',
          gatewayTransactionId: session.payment_intent || session.id,
        });
      }
      case 'checkout.session.expired':
      case 'checkout.session.async_payment_failed':
        await this.failPayment(payment, event.type === 'checkout.session.expired' ? 'Checkout expired' : 'Payment failed');
        return { failed: true };
      default:
        return { ignored: true };
    }
  }

  async failPayment(payment, reason) {
    if (payment.status !== 'pending') return;
    await paymentService.updatePaymentInternal(payment.paymentId, { status: 'failed', failureReason: reason });
  }

  /**
   * Fulfill a confirmed payment: transaction, enrollments, subscription, cart cleanup.
   * Every step is idempotent (deterministic ids) and the payment is marked completed
   * last, so a failure part-way leaves it pending and a retry finishes the job.
   */
  async fulfillPayment(paymentId, { gateway, gatewayTransactionId }) {
    const payment = await paymentService.getPaymentById(paymentId);
    if (!payment) throw httpError('Payment not found', 404);
    if (payment.status === 'completed') return { success: true, alreadyFulfilled: true, paymentId };

    const userId = payment.userId;
    const transaction = await transactionService.createTransactionInternal({
      transactionId: `txn_${paymentId}`,
      paymentId,
      userId,
      courseId: payment.courseId || null,
      transactionType: payment.paymentType || 'course_purchase',
      amount: payment.amount,
      currency: payment.currency,
      status: 'completed',
      gatewayTransactionId: gatewayTransactionId || null,
      paymentGateway: gateway,
      description: `Purchase of ${payment.courseTitle || payment.paymentType}`,
    });

    const courses =
      payment.paymentType === 'bundle_purchase'
        ? payment.cartItems || []
        : payment.courseId && payment.paymentType !== 'subscription'
          ? [{ courseId: payment.courseId, courseTitle: payment.courseTitle }]
          : [];

    const enrollments = [];
    for (const item of courses) {
      enrollments.push(
        await enrollmentService.createEnrollmentInternal(userId, {
          courseId: item.courseId,
          courseTitle: item.courseTitle,
          paymentId,
          transactionId: transaction.transactionId,
        })
      );
      if (payment.paymentType === 'bundle_purchase') await cartService.removeFromCartByCourseId(userId, item.courseId);
    }

    if (payment.paymentType === 'subscription' && payment.planId) {
      const plan = await adminService.getSubscriptionPlanByIdPublic(payment.planId);
      const days = CYCLE_DAYS[plan?.billingCycle] || 30;
      await userService.updateSubscriptionStatusInternal(userId, {
        hasActiveSubscription: true,
        activePlanId: payment.planId,
        subscriptionExpiresAt: new Date(Date.now() + days * 86400000),
      });
    }

    await paymentService.updatePaymentInternal(paymentId, {
      status: 'completed',
      transactionId: transaction.transactionId,
    });

    // Count the promo use only once the discounted payment is complete. Best effort:
    // a missed count must not fail a purchase the customer has paid for.
    if (payment.promoCodeId) {
      try {
        await promoCodeService.applyPromoCode(payment.promoCodeId);
      } catch (error) {
        console.error('Promo usage count failed:', error.message);
      }
    }

    await cacheClient.del(`user_profile_${userId}`);
    await cacheClient.delPattern(REDIS_KEY_REGISTRY.PATTERNS.STUDENT_DASHBOARD);
    await cacheClient.delPattern(REDIS_KEY_REGISTRY.PATTERNS.INSTRUCTOR_DASHBOARD);
    await cacheClient.delPattern(REDIS_KEY_REGISTRY.PATTERNS.ENROLLMENTS);

    try {
      const user = await userService.getUserByUidInternal(userId);
      await emailService.sendPaymentSuccessEmail({
        email: user?.email,
        firstName: user?.name || 'Student',
        lastName: '',
        courseTitle: payment.courseTitle,
        amount: payment.amount,
        transactionId: transaction.transactionId,
        paymentMethod: gateway,
      });
    } catch (error) {
      console.error('Purchase email failed (purchase is complete):', error.message);
    }

    return {
      success: true,
      paymentId,
      transaction: { transactionId: transaction.transactionId, amount: transaction.amount, status: transaction.status },
      enrollments: enrollments.map((e) => ({ enrollmentId: e.enrollmentId, courseId: e.courseId })),
    };
  }

  /**
   * Get purchase status (single or bundle)
   */
  async getPurchaseStatus(user, paymentId) {
    const payment = await paymentService.getPaymentById(paymentId);
    if (!payment) {
      throw new Error('Payment not found');
    }

    if (payment.userId !== user.uid) {
      throw new Error('Unauthorized');
    }

    let transaction = null;
    if (payment.transactionId) {
      transaction = await transactionService.getTransactionById(payment.transactionId);
    }

    let enrollments = [];

    if (payment.status === 'completed') {
      const userEnrollments = await enrollmentService.getUserEnrollments(user.uid);

      if (payment.paymentType === 'bundle_purchase' && payment.cartItems?.length) {
        enrollments = userEnrollments.filter((e) =>
          payment.cartItems.some((ci) => ci.courseId === e.courseId)
        );
      } else if (payment.courseId) {
        const single = userEnrollments.find((e) => e.courseId === payment.courseId);
        if (single) enrollments = [single];
      }
    }

    return {
      payment: {
        paymentId: payment.paymentId,
        status: payment.status,
        amount: payment.amount,
        courseTitle: payment.courseTitle,
      },
      transaction: transaction
        ? {
            transactionId: transaction.transactionId,
            status: transaction.status,
            gatewayTransactionId: transaction.gatewayTransactionId,
          }
        : null,
      enrollments: enrollments.map((e) => ({
        enrollmentId: e.enrollmentId,
        enrolledAt: e.enrolledAt,
        courseId: e.courseId,
        courseTitle: e.courseTitle,
      })),
    };
  }
}

export const coursePurchaseOrchestrator = new CoursePurchaseOrchestrator();
