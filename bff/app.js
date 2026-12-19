// bff/app.js — server entrypoint (Render runs `node app.js`).
import { initFirebase } from './src/config/firebase.js';
import { createApp } from './src/app.js';
import { seedSystemData } from './src/systemCourses/seedSystemCourses.js';

// Fail fast: refuse to start with missing or invalid Firebase credentials.
try {
  initFirebase();
} catch (error) {
  console.error('Firebase initialization failed:', error.message);
  process.exit(1);
}

const app = createApp();

seedSystemData().catch((err) => console.warn('⚠️  System data seeding failed:', err.message));

const PORT = process.env.PORT || 3001;
app.listen(PORT, () => console.log(`🚀 Server running on port ${PORT}`));

export default app;
