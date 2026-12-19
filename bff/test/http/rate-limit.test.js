import { describe, it, expect, afterEach } from 'vitest';
import * as rateLimiter from '../../src/middlewares/rateLimiter.js';

// Audit #15: behind Render's proxy every client had the proxy's IP, so all users
// shared one bucket (10 payment calls / 15 min for the whole site), and the
// in-memory store was never pruned.

async function startApp(env) {
  Object.assign(process.env, env);
  const { createApp } = await import('../../src/app.js');
  const server = createApp().listen(0);
  await new Promise((r) => server.once('listening', r));
  return { server, url: `http://127.0.0.1:${server.address().port}` };
}

function hit(url, clientIp) {
  return fetch(url + '/api/v1/payment/my-payments', { headers: { 'X-Forwarded-For': clientIp } }).then((r) => r.status);
}

async function exhaustPaymentLimit(url, clientIp) {
  for (let i = 0; i < 10; i++) await hit(url, clientIp);
}

describe('payment rate limit behind a reverse proxy', () => {
  let server;
  afterEach(() => {
    server?.close();
    delete process.env.TRUST_PROXY;
  });

  it('keeps a separate bucket per client when one proxy hop is trusted', async () => {
    const app = await startApp({ TRUST_PROXY: '1' });
    server = app.server;
    await exhaustPaymentLimit(app.url, '203.0.113.1');
    expect(await hit(app.url, '203.0.113.1')).toBe(429);
    expect(await hit(app.url, '198.51.100.7')).not.toBe(429);
  });

  it('ignores X-Forwarded-For when no proxy is trusted, so clients cannot spoof it', async () => {
    const app = await startApp({ TRUST_PROXY: 'false' });
    server = app.server;
    await exhaustPaymentLimit(app.url, '203.0.113.1');
    expect(await hit(app.url, '198.51.100.7')).toBe(429);
  });
});

describe('rate limiter store', () => {
  const res = () => ({ status() { return this; }, json() { return this; } });

  it('forgets clients whose window has expired', () => {
    expect(typeof rateLimiter.createLimiter).toBe('function');
    const { createLimiter } = rateLimiter;
    let t = 0;
    const store = new Map();
    const limiter = createLimiter({ windowMs: 1000, max: 5, message: 'slow down', now: () => t, store });

    limiter({ ip: '203.0.113.1' }, res(), () => {});
    t = 5000;
    limiter({ ip: '198.51.100.7' }, res(), () => {});

    expect([...store.keys()]).toEqual(['198.51.100.7']);
  });
});

describe('resolveTrustProxy', () => {
  it('trusts one hop in production when TRUST_PROXY is unset', async () => {
    const { resolveTrustProxy } = await import('../../src/app.js');
    expect(resolveTrustProxy(undefined, 'production')).toBe(1);
  });

  it('trusts nothing outside production when TRUST_PROXY is unset', async () => {
    const { resolveTrustProxy } = await import('../../src/app.js');
    expect(resolveTrustProxy(undefined, 'development')).toBe(false);
  });

  it("accepts 'true' and Express address lists", async () => {
    const { resolveTrustProxy } = await import('../../src/app.js');
    expect(resolveTrustProxy('true', 'production')).toBe(true);
    expect(resolveTrustProxy('loopback, 10.0.0.0/8', 'production')).toBe('loopback, 10.0.0.0/8');
  });
});
