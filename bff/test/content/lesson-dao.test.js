import { it, expect, vi } from 'vitest';

// Audit #31: the lesson DAO built its own document and dropped the content fields.
const written = { add: [], update: [] };
vi.mock('../../src/config/firebase.js', () => ({
  db: {
    collection: () => ({
      add: async (doc) => { written.add.push(doc); return { id: 'l1' }; },
      doc: () => ({
        update: async (doc) => { written.update.push(doc); },
        get: async () => ({ exists: true, id: 'l1', data: () => ({}) }),
      }),
    }),
  },
  auth: {},
}));
const { lessonDao } = await import('../../src/Modules/Lesson/model/dao/Lesson.dao.js');

it('persists lesson content on create and update', async () => {
  const resources = [{ name: 'Slides', url: 'https://r.test/s' }];
  await lessonDao.createLesson('c1', 'ch1', { title: 'L', content: 'Body', videoUrl: 'https://v.test/1', resources });
  await lessonDao.updateLesson('l1', { content: 'Edited', videoUrl: null });

  expect(written.add[0]).toMatchObject({ content: 'Body', videoUrl: 'https://v.test/1', resources });
  expect(written.update[0]).toMatchObject({ content: 'Edited', videoUrl: null });
});
