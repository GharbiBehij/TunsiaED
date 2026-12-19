import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Audit #17: config/firebase.js called process.exit(1) at import time when
// credentials were missing, which killed any process (or test run) importing a service.

const CREDENTIAL_VARS = ['FIREBASE_PROJECT_ID', 'FIREBASE_CLIENT_EMAIL', 'FIREBASE_PRIVATE_KEY'];

describe('config/firebase without credentials', () => {
  let saved;
  let exitSpy;

  beforeEach(() => {
    saved = Object.fromEntries(CREDENTIAL_VARS.map((k) => [k, process.env[k]]));
    CREDENTIAL_VARS.forEach((k) => delete process.env[k]);
    exitSpy = vi.spyOn(process, 'exit').mockImplementation(() => undefined);
    vi.resetModules();
  });

  afterEach(() => {
    exitSpy.mockRestore();
    CREDENTIAL_VARS.forEach((k) => {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    });
  });

  it('can be imported without terminating the process', async () => {
    await import('../../src/config/firebase.js');
    expect(exitSpy).not.toHaveBeenCalled();
  });

  it('throws a clear error when the database is first used', async () => {
    const { db } = await import('../../src/config/firebase.js');
    expect(() => db.collection('User')).toThrow(/Firebase is not configured/);
  });

  it('throws a clear error when auth is first used', async () => {
    const { auth } = await import('../../src/config/firebase.js');
    expect(() => auth.verifyIdToken('t')).toThrow(/Firebase is not configured/);
  });
});
