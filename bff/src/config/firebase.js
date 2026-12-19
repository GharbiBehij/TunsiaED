// src/config/firebase.js
// Firebase Admin is initialised lazily, on first use of `db` or `auth`.
// Importing this module never terminates the process: the server entrypoint
// calls initFirebase() at startup to fail fast, and tests can import services freely.
import admin from 'firebase-admin';
import dotenv from 'dotenv';
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

dotenv.config();

const __dirname = dirname(fileURLToPath(import.meta.url));
const SERVICE_ACCOUNT_PATH = join(__dirname, '../../../firebase-credentials.json');

function loadCredential() {
  const { FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, FIREBASE_PRIVATE_KEY } = process.env;
  if (FIREBASE_PROJECT_ID && FIREBASE_CLIENT_EMAIL && FIREBASE_PRIVATE_KEY) {
    return admin.credential.cert({
      projectId: FIREBASE_PROJECT_ID,
      clientEmail: FIREBASE_CLIENT_EMAIL,
      privateKey: FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n'),
    });
  }
  let serviceAccount;
  try {
    serviceAccount = JSON.parse(readFileSync(SERVICE_ACCOUNT_PATH, 'utf-8'));
  } catch (cause) {
    throw new Error(
      'Firebase is not configured: set FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL and FIREBASE_PRIVATE_KEY, ' +
        'or add firebase-credentials.json at the repo root.',
      { cause }
    );
  }
  return admin.credential.cert(serviceAccount);
}

/** Initialise Firebase Admin once. Throws if credentials are missing or invalid. */
export function initFirebase() {
  if (!admin.apps.length) {
    admin.initializeApp({ credential: loadCredential() });
  }
  return admin.app();
}

// Forward every property access to the real service, initialising on first use.
function lazyService(getService) {
  return new Proxy(
    {},
    {
      get(_target, prop) {
        const service = getService();
        const value = service[prop];
        return typeof value === 'function' ? value.bind(service) : value;
      },
    }
  );
}

export const db = lazyService(() => initFirebase().firestore());
export const auth = lazyService(() => initFirebase().auth());
