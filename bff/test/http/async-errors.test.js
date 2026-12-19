import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';

// Audit #16: Express 4 ignores rejected promises from async handlers. A failing
// repository call became an unhandled rejection, which terminates Node >= 15.

// External boundary: Firebase Auth accepts any token as user u1. No database access.
vi.mock('../../src/config/firebase.js', () => ({
  initFirebase: () => {},
  auth: { verifyIdToken: async () => ({ uid: 'u1', email: 'u1@example.test' }) },
  db: new Proxy({}, { get: () => { throw new Error('no database in this test'); } }),
}));

// Repository layer: the cart store is down.
vi.mock('../../src/Modules/Cart/repository/Cart.repository.js', () => ({
  cartRepository: new Proxy({}, { get: () => async () => { throw new Error('cart store unavailable'); } }),
}));

let server;
let baseUrl;

async function request(path, init = {}) {
  try {
    const res = await fetch(baseUrl + path, { ...init, signal: AbortSignal.timeout(2000) });
    return { status: res.status, body: await res.json().catch(() => null) };
  } catch {
    return { status: 'no response', body: null };
  }
}

beforeAll(async () => {
  const { createApp } = await import('../../src/app.js');
  server = createApp().listen(0);
  await new Promise((r) => server.once('listening', r));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

afterAll(() => server?.close());

describe('a route whose async handler rejects', () => {
  it('answers 500 with a JSON error instead of hanging', async () => {
    const res = await request('/api/v1/cart/checkout', {
      method: 'POST',
      headers: { Authorization: 'Bearer test-token' },
    });
    expect(res.status).toBe(500);
    expect(res.body).toHaveProperty('error');
  });

  it('keeps the server serving afterwards', async () => {
    const res = await request('/');
    expect(res.status).toBe(200);
  });
});
