import { it, expect, vi } from 'vitest';
import express from 'express';

// Unexpected (5xx) errors must not send internal details to clients; 4xx keep their message.
vi.mock('../../src/config/firebase.js', () => ({
  initFirebase: () => {},
  auth: { verifyIdToken: async () => { throw new Error('bad token'); } },
  db: new Proxy({}, { get: () => { throw new Error('no db'); } }),
}));

const { createApp } = await import('../../src/app.js');

async function get(path) {
  const app = createApp();
  const extra = express.Router();
  extra.get('/boom', async () => { throw new Error('Firestore path users/abc failed'); });
  extra.get('/bad', async () => { throw Object.assign(new Error('Course not found'), { status: 404 }); });
  // Put the test routes just ahead of the global error handler.
  const stack = app.router.stack;
  stack.splice(stack.findIndex((layer) => layer.handle.length === 4), 0, ...(() => { const a = express(); a.use(extra); return a.router.stack.slice(-1); })());
  const server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  const res = await fetch(`http://127.0.0.1:${server.address().port}${path}`);
  const body = await res.json();
  server.close();
  return { status: res.status, body };
}

it('hides the message of an unexpected error', async () => {
  const { status, body } = await get('/boom');
  expect(status).toBe(500);
  expect(JSON.stringify(body)).not.toContain('Firestore path');
});

it('keeps the message of a deliberate client error', async () => {
  const { status, body } = await get('/bad');
  expect(status).toBe(404);
  expect(body.error).toBe('Course not found');
});
