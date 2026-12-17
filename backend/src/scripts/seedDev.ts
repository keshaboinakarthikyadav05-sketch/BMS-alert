import { loadConfig } from '../config.js';
import { logInfo } from '../lib/logger.js';
import { PocketBaseStore } from '../lib/pocketbaseStore.js';

/**
 * Local development helper ONLY.
 * Refuses to run when NODE_ENV=production so fictional sample alerts are never seeded in production.
 */
async function main() {
  const config = loadConfig();
  if (config.nodeEnv === 'production') {
    throw new Error('Refusing to run dev seed script in production.');
  }

  const email = (process.env.DEV_SEED_EMAIL ?? 'dev@firstshow.local').trim().toLowerCase();
  const password = process.env.DEV_SEED_PASSWORD ?? 'devpassword123';

  const store = new PocketBaseStore(config.pocketbase);
  await store.init();

  let userId: string;
  try {
    const auth = await store.loginUser({ email, password });
    userId = auth.user.id;
  } catch {
    const auth = await store.registerUser({
      email,
      password,
      passwordConfirm: password,
      name: 'Local Dev User',
    });
    userId = auth.user.id;
  }

  const existing = await store.listAlertsForUser(userId);
  if (existing.length === 0) {
    const future = new Date();
    future.setDate(future.getDate() + 7);
    const targetDate = future.toISOString().slice(0, 10);

    await store.createAlertForUser(userId, {
      name: 'Sample Watch · IMAX · Bengaluru',
      movieId: null,
      movieTitle: 'Interstellar',
      providerSelection: 'both',
      cityId: 'bengaluru',
      theatreId: null,
      dateType: 'custom',
      targetDate,
      timeWindow: 'evening',
      languages: ['English'],
      formats: ['IMAX'],
      channels: {
        email: false,
        emailAddress: '',
        push: false,
      },
    });
  }

  logInfo('Local development seed completed (no fake shows or notifications created)', {
    email,
    userId,
  });
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
