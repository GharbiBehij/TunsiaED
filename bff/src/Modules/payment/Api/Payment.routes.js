// bff/src/Modules/payment/Api/Payment.routes.js
import { Router } from 'express';
import { authenticate } from '../../../middlewares/auth.middleware.js';
import { requireRole } from '../../../middlewares/Role.middleware.js';
import { paymentController } from './Payment.controller.js';
import { subscriptionController } from './Subscription.controller.js';

const router = Router();

// DIRECT SERVICE ROUTES - Single module operations
// Payments are created by checkout flows with server-computed amounts; direct creation is admin-only.
router.post('/', authenticate, requireRole('admin'), paymentController.createPayment);
router.get('/my-payments', authenticate, paymentController.getUserPayments);
router.get('/course/:courseId', authenticate, requireRole('admin', 'instructor'), paymentController.getCoursePayments);
router.get('/status/:status', authenticate, requireRole('admin'), paymentController.getPaymentsByStatus);
router.get('/:paymentId', authenticate, paymentController.getPaymentById);
router.put('/:paymentId', authenticate, requireRole('admin'), paymentController.updatePayment);

// ORCHESTRATED ROUTES - Cross-module purchase flow
// Initiate purchase orchestrator - creates payment with validation
router.post('/purchase/initiate', authenticate, paymentController.initiatePurchase);
// No client-callable completion: a purchase is fulfilled only after the gateway
// confirms payment (webhook), never on the client's word (audit #1).
// Purchase status orchestrator - returns complete purchase status
router.get('/purchase/:paymentId/status', authenticate, paymentController.getPurchaseStatus);

// STRIPE CHECKOUT (test mode): start hosted checkout for a pending payment.
// The webhook (POST /payment/stripe/webhook) is mounted in src/app.js, before the
// JSON body parser and the rate limiters: it needs the raw body.
router.post('/checkout', authenticate, paymentController.startCheckout);

// MANUAL PAYMENT SIMULATION (for testing when payment gateway is unavailable)
// Simulates a payment and sends email notification
router.post('/simulate', authenticate, paymentController.simulatePayment);

// SUBSCRIPTION PLANS (PUBLIC - for subscription page)
router.get('/subscriptions/plans', subscriptionController.getSubscriptionPlans);
router.get('/subscriptions/plans/:planId', subscriptionController.getSubscriptionPlanById);

export { router };

