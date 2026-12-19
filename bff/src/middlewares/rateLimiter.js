// Rate Limiter Middleware
// Per-client sliding window, in memory. The client is identified by req.ip, which is
// only the real client address when the app's 'trust proxy' setting matches the
// deployment (see resolveTrustProxy in src/app.js). Single instance only: with
// several instances, move the store to Redis.

/**
 * @param {Object} options
 * @param {number} options.windowMs - Window length in milliseconds
 * @param {number} options.max - Requests allowed per client per window
 * @param {string} options.message - Message returned with 429
 * @param {() => number} [options.now] - Clock, injectable for tests
 * @param {Map<string, number[]>} [options.store] - Request timestamps per client
 */
export function createLimiter({ windowMs, max, message, now = Date.now, store = new Map() }) {
  let lastSweep = now();

  // Drop clients with no request inside the window, at most once per window.
  const sweep = (time) => {
    if (time - lastSweep < windowMs) return;
    lastSweep = time;
    for (const [key, times] of store) {
      if (time - times[times.length - 1] >= windowMs) store.delete(key);
    }
  };

  return (req, res, next) => {
    const time = now();
    sweep(time);

    const key = req.ip || req.socket?.remoteAddress || 'unknown';
    const recent = (store.get(key) || []).filter((t) => time - t < windowMs);

    if (recent.length >= max) {
      store.set(key, recent);
      return res.status(429).json({
        error: 'Too many requests',
        message,
        retryAfter: Math.ceil((recent[0] + windowMs - time) / 1000),
      });
    }

    recent.push(time);
    store.set(key, recent);
    next();
  };
}

export function createRateLimiters() {
  return {
    // Payment endpoints - strict limiting
    payment: createLimiter({
      windowMs: 15 * 60 * 1000,
      max: 10,
      message: 'Too many payment requests. Please try again in 15 minutes.',
    }),

    // Enrollment endpoints - moderate limiting
    enrollment: createLimiter({
      windowMs: 10 * 60 * 1000,
      max: 20,
      message: 'Too many enrollment requests. Please try again in 10 minutes.',
    }),

    // General API endpoints - relaxed limiting
    general: createLimiter({
      windowMs: 60 * 1000,
      max: 100,
      message: 'Too many requests. Please slow down.',
    }),
  };
}
