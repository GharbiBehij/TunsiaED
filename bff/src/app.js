// src/app.js — builds the Express app without starting it or touching Firebase.
// The server entrypoint is bff/app.js; tests call createApp() directly.
import express from 'express';
import cors from 'cors';
import morgan from 'morgan';
import helmet from 'helmet';
import { userRoutes } from './Modules/User/api/Routes/User.routes.js';
import { router as courseRouter } from './Modules/Course/api/Course.route.js';
import { router as paymentRouter } from './Modules/payment/Api/Payment.routes.js';
import { router as enrollmentRouter } from './Modules/Enrollement/Api/Routes/Enrollement.routes.js';
import { router as transactionRouter } from './Modules/Transaction/Api/routes/Transaction.routes.js';
import { router as chapterRouter } from './Modules/Chapter/Api/Chapter.routes.js';
import { router as lessonRouter } from './Modules/Lesson/Api/Lesson.routes.js';
import { router as quizRouter } from './Modules/Quiz/Api/Quiz.routes.js';
import { router as certificateRouter } from './Modules/Certificate/Api/Certificate.routes.js';
import { router as adminRouter } from './Modules/Admin/api/Admin.routes.js';
import { router as instructorRouter } from './Modules/Instructor/api/Instructor.routes.js';
import { router as studentRouter } from './Modules/Student/api/Student.routes.js';
import { router as progressRouter } from './Modules/Progress/api/Progress.routes.js';
import { registerPromoCodeRoutes } from './Modules/PromoCode/index.js';
import CartRouter from './Modules/Cart/api/Cart.routes.js';
import { createRateLimiters } from './middlewares/rateLimiter.js';
import { paymentController } from './Modules/payment/Api/Payment.controller.js';

/**
 * Which proxies to trust for req.ip / X-Forwarded-For.
 * TRUST_PROXY: 'false' | 'true' | a hop count ('1') | an Express list ('loopback, 10.0.0.0/8').
 * Unset: one hop in production (Render, or nginx when self-hosted), none elsewhere.
 * Trusting a proxy that isn't there lets clients spoof their IP and dodge rate limits.
 */
export function resolveTrustProxy(value = process.env.TRUST_PROXY, nodeEnv = process.env.NODE_ENV) {
  if (value === undefined || value === '') return nodeEnv === 'production' ? 1 : false;
  if (value === 'true') return true;
  if (value === 'false') return false;
  if (/^\d+$/.test(value)) return Number(value);
  return value;
}

export function createApp() {
  const app = express();
  app.set('trust proxy', resolveTrustProxy());

  // Security: Helmet
  app.use(helmet({
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false
  }));

  // HTTPS redirect in production
  if (process.env.NODE_ENV === 'production') {
    app.use((req, res, next) => {
      if (req.header('x-forwarded-proto') !== 'https') {
        return res.redirect(`https://${req.header('host')}${req.url}`);
      }
      next();
    });
  }

  // Allowed origins
  const allowedOrigins = [
    'https://tunsiaed.web.app',
    'https://tunisiaed-811f6.web.app',
    'https://tunsiaed.firebaseapp.com',
    'http://localhost:3000',
    'http://localhost:3001'
  ];

  // CORS
  app.use(cors({
    origin(origin, callback) {
      if (!origin) return callback(null, true);
      if (allowedOrigins.indexOf(origin) === -1) {
        return callback(new Error('CORS not allowed'), false);
      }
      return callback(null, true);
    },
    credentials: true,
    methods: ['GET','POST','PUT','PATCH','DELETE','OPTIONS'],
    allowedHeaders: ['Content-Type','Authorization']
  }));

  app.use((req, res, next) => {
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    res.setHeader('Cross-Origin-Embedder-Policy', 'unsafe-none');
    next();
  });

  // Preflight: OPTIONS requests are answered by the cors() middleware above.

  // Stripe webhook: raw body for signature verification, and ahead of the rate
  // limiters (Stripe retries from a few IPs). Authenticated by signature only.
  app.post(
    '/api/v1/payment/stripe/webhook',
    express.raw({ type: 'application/json' }),
    (req, res) => paymentController.stripeWebhook(req, res)
  );

  // Body parsing
  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));
  // Express 5 leaves req.body undefined when no body is sent; controllers expect an object.
  app.use((req, res, next) => {
    if (req.body === undefined) req.body = {};
    next();
  });

  // Logging
  app.use(morgan('combined'));

  // Rate limiting
  const rateLimiters = createRateLimiters();
  app.use('/api/v1/payment', rateLimiters.payment);
  app.use('/api/v1/enrollment', rateLimiters.enrollment);
  app.use('/api/v1', rateLimiters.general);

  // Health check
  app.get('/', (req, res) => {
    res.json({
      status: 'alive',
      message: 'TunisiaED BFF is running',
      timestamp: new Date().toISOString()
    });
  });

  // Routes
  app.use('/api/v1/user', userRoutes);
  app.use('/api/v1/course', courseRouter);
  app.use('/api/v1/payment', paymentRouter);
  app.use('/api/v1/enrollment', enrollmentRouter);
  app.use('/api/v1/transaction', transactionRouter);
  app.use('/api/v1/chapter', chapterRouter);
  app.use('/api/v1/lesson', lessonRouter);
  app.use('/api/v1/quiz', quizRouter);
  app.use('/api/v1/certificate', certificateRouter);
  app.use('/api/v1/admin', adminRouter);
  app.use('/api/v1/instructor', instructorRouter);
  app.use('/api/v1/student', studentRouter);
  app.use('/api/v1/progress', progressRouter);
  app.use('/api/v1/promocode', registerPromoCodeRoutes);
  app.use('/api/v1/cart', CartRouter);

  // Global error handler
  app.use((err, req, res, next) => {
    console.error('Unhandled error:', err);
    // 4xx errors are deliberate and safe to show; 5xx messages may expose internals.
    const status = Number(err.status || err.statusCode) || 500;
    const safe = status >= 400 && status < 500;
    res.status(status).json({
      error: safe ? err.message : 'Internal server error',
      status,
    });
  });

  // 404 handler
  app.use((req, res) => {
    res.status(404).json({
      error: 'Route not found',
      path: req.originalUrl
    });
  });

  return app;
}
