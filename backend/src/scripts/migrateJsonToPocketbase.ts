import fs from 'node:fs/promises';
import path from 'node:path';
import type {
  Alert,
  NotificationItem,
  UserSettings,
} from '@firstshow/shared';
import { validateCreateAlertInput, validateUserSettingsPatch } from '@firstshow/shared';
import { loadConfig } from '../config.js';
import { logInfo, logWarn } from '../lib/logger.js';
import { PocketBaseStore } from '../lib/pocketbaseStore.js';
import { buildDefaultUserSettings } from '../lib/store.js';

const LEGACY_SEED_ALERT_IDS = new Set([
  'alert-seed-deccan',
  'alert-seed-nakshatra',
  'alert-seed-noir',
]);

async function main() {
  const args = process.argv.slice(2);
  const fileArg =
    args.find((a) => !a.startsWith('--')) ??
    path.resolve(process.cwd(), '../data/store.json');

  const targetEmail = (process.env.MIGRATE_USER_EMAIL ?? '').trim().toLowerCase();
  const targetPassword = process.env.MIGRATE_USER_PASSWORD ?? '';

  if (!targetEmail) {
    throw new Error(
      'Set MIGRATE_USER_EMAIL (and MIGRATE_USER_PASSWORD if creating a new user) to assign migrated records to a PocketBase user.',
    );
  }

  const raw = await fs.readFile(fileArg, 'utf-8');
  const parsed = JSON.parse(raw) as {
    alerts?: Array<Partial<Alert> & { matchedShows?: Array<Record<string, unknown>> }>;
    notifications?: Array<Partial<NotificationItem> & { isDemo?: boolean }>;
    settings?: Partial<UserSettings>;
  };

  const config = loadConfig();
  const store = new PocketBaseStore(config.pocketbase);
  await store.init();

  let userId: string;
  try {
    if (!targetPassword) {
      throw new Error('MIGRATE_USER_PASSWORD is required to authenticate or create target user.');
    }
    const loggedIn = await store.loginUser({
      email: targetEmail,
      password: targetPassword,
    });
    userId = loggedIn.user.id;
    logInfo('Migrating legacy JSON data into existing user', {
      email: targetEmail,
      userId,
    });
  } catch {
    if (!targetPassword || targetPassword.length < 8) {
      throw new Error(
        'User does not exist yet; provide MIGRATE_USER_PASSWORD (min 8 chars) to create it.',
      );
    }
    const registered = await store.registerUser({
      email: targetEmail,
      password: targetPassword,
      passwordConfirm: targetPassword,
      name: parsed.settings?.name?.trim() || '',
    });
    userId = registered.user.id;
    logInfo('Created PocketBase user for legacy JSON migration', {
      email: targetEmail,
      userId,
    });
  }

  // Migrate settings
  if (parsed.settings) {
    const defaults = buildDefaultUserSettings({ email: targetEmail });
    const validSettings = validateUserSettingsPatch(parsed.settings, defaults);
    if (validSettings.ok) {
      await store.upsertSettingsForUser(userId, validSettings.data);
      logInfo('Migrated user settings');
    }
  }

  // Migrate non-demo alerts
  const alertIdMap = new Map<string, string>();
  let migratedAlerts = 0;
  for (const rawAlert of parsed.alerts ?? []) {
    if (!rawAlert || (rawAlert.id && LEGACY_SEED_ALERT_IDS.has(rawAlert.id))) {
      continue;
    }
    const validated = validateCreateAlertInput({
      name: rawAlert.name,
      movieId: rawAlert.movieId ?? null,
      movieTitle: rawAlert.movieTitle,
      providerSelection: rawAlert.providerSelection,
      cityId: rawAlert.cityId,
      theatreId: rawAlert.theatreId ?? null,
      dateType: rawAlert.dateType,
      targetDate: rawAlert.targetDate,
      timeWindow: rawAlert.timeWindow,
      languages: rawAlert.languages,
      formats: rawAlert.formats,
      channels: rawAlert.channels
        ? {
            email: rawAlert.channels.email,
            emailAddress: rawAlert.channels.emailAddress,
            push: rawAlert.channels.push,
          }
        : undefined,
    });

    if (!validated.ok) {
      logWarn('Skipped invalid legacy alert', {
        legacyId: rawAlert.id,
        reason: validated.error,
      });
      continue;
    }

    const created = await store.createAlertForUser(userId, validated.data);
    if (rawAlert.status === 'paused') {
      await store.updateAlertForUser(userId, created.id, {
        status: 'paused',
        statusReason: 'Paused (migrated from legacy store)',
      });
    }
    if (rawAlert.id) {
      alertIdMap.set(rawAlert.id, created.id);
    }
    migratedAlerts += 1;
  }

  // Migrate non-demo notifications
  let migratedNotifications = 0;
  for (const rawNotif of parsed.notifications ?? []) {
    if (
      !rawNotif ||
      rawNotif.isDemo ||
      (typeof rawNotif.id === 'string' && rawNotif.id.startsWith('notif-seed-'))
    ) {
      continue;
    }
    const mappedAlertId = rawNotif.alertId
      ? alertIdMap.get(rawNotif.alertId)
      : undefined;
    if (!mappedAlertId || !rawNotif.dedupeKey || !rawNotif.bookingUrl) {
      continue;
    }

    const res = await store.createNotificationIdempotent({
      userId,
      alertId: mappedAlertId,
      alertName: rawNotif.alertName ?? 'Migrated Alert',
      movieTitle: rawNotif.movieTitle ?? 'Movie',
      provider: rawNotif.provider ?? 'bookmyshow',
      cityName: rawNotif.cityName ?? 'Bengaluru',
      theatreName: rawNotif.theatreName ?? 'Theatre',
      showDate: rawNotif.showDate ?? '2026-12-31',
      showtimes: rawNotif.showtimes ?? [],
      formats: rawNotif.formats ?? [],
      languages: rawNotif.languages ?? [],
      bookingUrl: rawNotif.bookingUrl,
      dedupeKey: `${userId}::${rawNotif.dedupeKey}`,
      showKeys: rawNotif.showKeys ?? [],
      channelsDelivered: rawNotif.channelsDelivered ?? ['in_app'],
    });
    if (res.created) {
      migratedNotifications += 1;
    }
  }

  logInfo('Legacy JSON migration finished', {
    sourceFile: fileArg,
    migratedAlerts,
    migratedNotifications,
  });
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
