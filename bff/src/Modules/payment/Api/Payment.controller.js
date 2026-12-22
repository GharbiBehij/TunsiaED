// bff/src/Modules/payment/Api/Payment.controller.js
// Uses orchestrators for cross-module operations
import { paymentService } from '../service/Payment.service.js';
import { coursePurchaseOrchestrator } from '../../../orchestrators/CoursePurchase.orchestrator.js';
import { userService } from '../../User/service/User.service.js';
import { userRepository } from '../../User/repository/User.repository.js';
import { courseService } from '../../Course/service/Course.service.js';
import emailService from '../../../utils/EmailService.js';
import { verifyWebhookEvent } from '../../../adapters/stripeGateway.js';

export class PaymentController {
  // ===== DIRECT SERVICE ROUTES =====

  async createPayment(req, res) {
    try {
      const userId = req.user?.uid;
      if (!userId) {
        return res.status(401).json({ error: 'Authentication required' });
      }

      const data = req.body;
      const result = await paymentService.createPayment(userId, data);
      res.status(201).json(result);
    } catch (error) {
      res.status(400).json({ error: error.message });
    }
  }

  async getPaymentById(req, res) {
    try {
      const { paymentId } = req.params;
      const payment = await paymentService.getPaymentById(paymentId);

      // Owner or admin only; others get the same 404 as a missing payment (audit #6).
      if (!payment || (payment.userId !== req.user.uid && !req.user.isAdmin)) {
        return res.status(404).json({ error: 'Payment not found' });
      }

      res.status(200).json(payment);
    } catch (error) {
      res.status(400).json({ error: error.message });
    }
  }

  async updatePayment(req, res) {
    try {
      const { paymentId } = req.params;
      const data = req.body;
      
      const result = await paymentService.updatePayment(paymentId, req.user, data);
      
      if (!result) {
        return res.status(404).json({ error: 'Payment not found' });
      }

      res.status(200).json(result);
    } catch (error) {
      res.status(400).json({ error: error.message });
    }
  }

  async getUserPayments(req, res) {
    try {
      const userId = req.user?.uid;
      if (!userId) {
        return res.status(401).json({ error: 'Authentication required' });
      }

      const payments = await paymentService.getUserPayments(userId);
      res.status(200).json({ payments });
    } catch (error) {
      res.status(400).json({ error: error.message });
    }
  }

  async getCoursePayments(req, res) {
    try {
      const { courseId } = req.params;
      if (!req.user.isAdmin) {
        const course = await courseService.getCourseByIdInternal(courseId);
        if (!course || course.instructorId !== req.user.uid) {
          return res.status(403).json({ error: 'Forbidden - not your course' });
        }
      }
      const payments = await paymentService.getCoursePayments(courseId);
      res.status(200).json({ payments });
    } catch (error) {
      res.status(400).json({ error: error.message });
    }
  }

  async getPaymentsByStatus(req, res) {
    try {
      const { status } = req.params;
      const payments = await paymentService.getPaymentsByStatus(status);
      res.status(200).json({ payments });
    } catch (error) {
      res.status(400).json({ error: error.message });
    }
  }

  // ===== ORCHESTRATED ROUTES =====

  async initiatePurchase(req, res) {
    const requestId = `INIT_${Date.now()}`;
    console.log(`🚀 [${requestId}] Purchase initiation request:`, {
      courseId: req.body.courseId,
      paymentType: req.body.paymentType
    });
    try {
      const userId = req.user?.uid;
      if (!userId) {
        console.log(`⛔ [${requestId}] Authentication required`);
        return res.status(401).json({ error: 'Authentication required' });
      }
      console.log(`👤 [${requestId}] User authenticated:`, userId);

      const user = await userService.getUserByUidInternal(userId);
      const purchaseData = req.body;

      const paymentData = await coursePurchaseOrchestrator.initiatePurchase(user, purchaseData);
      console.log(`✅ [${requestId}] Payment initiated successfully:`, paymentData.paymentId);
      res.status(201).json(paymentData);
    } catch (error) {
      console.log(`❌ [${requestId}] Payment initiation failed:`, error.message);
      if (error.message.includes('not found') || error.message.includes('already enrolled')) {
        return res.status(400).json({ error: error.message });
      }
      res.status(500).json({ error: error.message });
    }
  }

  async getPurchaseStatus(req, res) {
    try {
      const userId = req.user?.uid;
      if (!userId) {
        return res.status(401).json({ error: 'Authentication required' });
      }

      const user = await userService.getUserByUidInternal(userId);
      const { paymentId } = req.params;

      const statusData = await coursePurchaseOrchestrator.getPurchaseStatus(user, paymentId);
      res.status(200).json(statusData);
    } catch (error) {
      if (error.message === 'Unauthorized' || error.message.includes('not found')) {
        return res.status(403).json({ error: error.message });
      }
      res.status(500).json({ error: error.message });
    }
  }

  // ===== STRIPE CHECKOUT =====

  /** POST /payment/checkout { paymentId } → { checkoutUrl } */
  async startCheckout(req, res) {
    try {
      const { paymentId } = req.body;
      if (!paymentId) return res.status(400).json({ error: 'paymentId is required' });
      const result = await coursePurchaseOrchestrator.startCheckout(req.user, paymentId);
      res.status(201).json(result);
    } catch (error) {
      res.status(error.status || 502).json({ error: error.message });
    }
  }

  /**
   * POST /payment/stripe/webhook (raw body, no auth: verified by signature).
   * 2xx only once the event is fully handled, so Stripe retries on failure.
   */
  async stripeWebhook(req, res) {
    let event;
    try {
      event = verifyWebhookEvent(req.body, req.headers['stripe-signature']);
    } catch (error) {
      return res.status(400).json({ error: `Webhook signature verification failed: ${error.message}` });
    }
    try {
      const result = await coursePurchaseOrchestrator.handleStripeEvent(event);
      res.status(200).json({ received: true, ...result });
    } catch (error) {
      console.error(`Stripe webhook ${event.id} (${event.type}) failed:`, error);
      res.status(500).json({ error: 'Fulfillment failed; Stripe will retry' });
    }
  }

  // ===== SIMULATION (unchanged) =====

  async simulatePayment(req, res) {
    // Explicit opt-in: never rely on NODE_ENV being set in production.
    if (process.env.ENABLE_PAYMENT_SIMULATION !== 'true') {
      return res.status(403).json({ error: 'Payment simulation is disabled' });
    }
    console.log('🚀 [PaymentSim] Simulating payment with data:', req.body);
    try {
      const userId = req.user?.uid;
      console.log('👤 [PaymentSim] Authenticated user ID:', userId);
      if (!userId) {
        return res.status(401).json({ error: 'Authentication required' });
      }

      const user = await userService.getUserByUidInternal(userId);
      console.log('✅ [PaymentSim] User found:', user.email); 
      const { courseId, simulateSuccess = true } = req.body;
      console.log('🎯 [PaymentSim] Course ID:', courseId, 'Simulate Success:', simulateSuccess);

      const course = await courseService.getCourseById(courseId);
      console.log('📚 [PaymentSim] Course details:', course);
      if (!course) {
        return res.status(404).json({ error: 'Course not found' });
      }
      const amount = course.price || 0;
      const transactionId = `SIM_${Date.now()}`;

      if (simulateSuccess) {
        const payment = await paymentService.createPaymentInternal({
          userId,
          courseId,
          amount,
          paymentType: 'course_purchase',
          paymentMethod: 'simulation',
          status: 'pending',
        });
        console.log('💳 [PaymentSim] Payment created with ID:', payment.paymentId);

        const result = await coursePurchaseOrchestrator.fulfillPayment(payment.paymentId, {
          gateway: 'simulation',
          gatewayTransactionId: transactionId,
        });

        await emailService.sendPaymentSuccessEmail({
          email: user.email,
          firstName: user.firstName || 'Student',
          lastName: user.lastName || '',
          courseTitle: course.title,
          amount,
          transactionId,
          paymentMethod: 'Test Payment',
        });

        res.status(200).json({
          success: true,
          message: 'Payment simulated successfully. Check your email for confirmation.',
          paymentId: payment.paymentId,
          transactionId,
          enrollments: result.enrollments,
        });
      } else {
        const payment = await paymentService.createPaymentInternal({
          userId,
          courseId,
          amount,
          paymentType: 'course_purchase',
          paymentMethod: 'simulation',
          status: 'failed',
        });

        await emailService.sendPaymentFailedEmail({
          email: user.email,
          firstName: user.firstName || 'Customer',
          lastName: user.lastName || '',
          courseTitle: course.title,
          amount,
          reason: 'Simulated payment failure for testing',
        });

        res.status(200).json({
          success: false,
          message: 'Payment simulation failed. Check your email for details.',
          paymentId: payment.paymentId,
        });
      }
    } catch (error) {
      console.error('Payment simulation error:', error);
      res.status(400).json({ error: error.message });
    }
  }
}

export const paymentController = new PaymentController();
