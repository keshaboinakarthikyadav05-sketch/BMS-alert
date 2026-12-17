import fs from 'node:fs/promises';
import path from 'node:path';
import { INDIAN_CITIES, INDIAN_THEATRES } from '../shared/catalog.js';
import type {
  Alert,
  NotificationItem,
  ShowListing,
  UserSettings,
} from '../shared/types.js';

export interface PersistedState {
  alerts: Alert[];
  notifications: NotificationItem[];
  settings: UserSettings;
}

const LEGACY_SEED_ALERT_IDS = new Set([
  'alert-seed-deccan',
  'alert-seed-nakshatra',
  'alert-seed-noir',
]);

function buildInitialState(): PersistedState {
  return {
    alerts: [],
    notifications: [],
    settings: {
      name: '',
      email: '',
      preferredCityId: INDIAN_CITIES[0].id,
      defaultChannels: {
        email: false,
        push: false,
      },
      quietHours: {
        enabled: false,
        start: '23:00',
        end: '07:00',
      },
      autoCheckEnabled: true,
    },
  };
}

function isLegacyDemoShow(raw: unknown): boolean {
  if (!raw || typeof raw !== 'object') return true;
  return Boolean((raw as Record<string, unknown>).isDemo);
}

function isLegacyDemoNotification(raw: unknown): boolean {
  if (!raw || typeof raw !== 'object') return true;
  const obj = raw as Record<string, unknown>;
  if (obj.isDemo) return true;
  if (typeof obj.id === 'string' && obj.id.startsWith('notif-seed-')) return true;
  return false;
}

function migratePersistedState(parsed: Record<string, unknown>): {
  state: PersistedState;
  changed: boolean;
} {
  const fallback = buildInitialState();
  let changed = 'demoShows' in parsed;

  const rawAlerts = Array.isArray(parsed.alerts) ? parsed.alerts : [];
  const alerts: Alert[] = [];

  for (const item of rawAlerts) {
    if (!item || typeof item !== 'object') {
      changed = true;
      continue;
    }
    const alert = { ...(item as Alert) };
    if (LEGACY_SEED_ALERT_IDS.has(alert.id)) {
      changed = true;
      continue;
    }

    const rawMatches = Array.isArray(alert.matchedShows) ? alert.matchedShows : [];
    const realMatches = rawMatches.filter((s) => !isLegacyDemoShow(s)) as ShowListing[];
    if (realMatches.length !== rawMatches.length) {
      changed = true;
      alert.matchedShows = realMatches;
      alert.notifiedShowKeys = [];
      if (alert.status === 'notified' || alert.status === 'show_found') {
        alert.status = 'watching';
        alert.statusReason = 'Awaiting authorized provider check';
      }
    }

    if (alert.lastSuccessfulCheckAt === undefined) {
      alert.lastSuccessfulCheckAt = null;
      changed = true;
    }
    if (alert.lastError === undefined) {
      alert.lastError = null;
      changed = true;
    }

    alerts.push(alert);
  }

  const rawNotifications = Array.isArray(parsed.notifications) ? parsed.notifications : [];
  const notifications: NotificationItem[] = [];
  for (const item of rawNotifications) {
    if (isLegacyDemoNotification(item)) {
      changed = true;
      continue;
    }
    const notif = { ...(item as NotificationItem) };
    notif.channelsDelivered = Array.isArray(notif.channelsDelivered)
      ? notif.channelsDelivered.map((c) =>
          (c as string) === 'email_demo'
            ? 'email'
            : (c as string) === 'push_demo'
              ? 'push'
              : c,
        )
      : ['in_app'];
    notifications.push(notif);
  }

  const rawSettings =
    parsed.settings && typeof parsed.settings === 'object'
      ? (parsed.settings as Partial<UserSettings>)
      : {};

  const settings: UserSettings = {
    name: typeof rawSettings.name === 'string' && rawSettings.name !== 'Aarav Sharma'
      ? rawSettings.name
      : fallback.settings.name,
    email: typeof rawSettings.email === 'string' && rawSettings.email !== 'aarav.sharma@example.in'
      ? rawSettings.email
      : fallback.settings.email,
    preferredCityId: rawSettings.preferredCityId ?? fallback.settings.preferredCityId,
    defaultChannels: rawSettings.defaultChannels ?? fallback.settings.defaultChannels,
    quietHours: rawSettings.quietHours ?? fallback.settings.quietHours,
    autoCheckEnabled:
      typeof rawSettings.autoCheckEnabled === 'boolean'
        ? rawSettings.autoCheckEnabled
        : fallback.settings.autoCheckEnabled,
  };

  return {
    state: { alerts, notifications, settings },
    changed,
  };
}

export class JsonStore {
  private readonly filePath: string;
  private state: PersistedState | null = null;
  private writeQueue: Promise<void> = Promise.resolve();

  constructor(filePath: string) {
    this.filePath = filePath;
  }

  async init(): Promise<PersistedState> {
    if (this.state) return this.state;

    try {
      const raw = await fs.readFile(this.filePath, 'utf-8');
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      const migrated = migratePersistedState(parsed);
      this.state = migrated.state;
      if (migrated.changed) {
        await this.persist();
      }
      return this.state;
    } catch {
      this.state = buildInitialState();
      await this.persist();
      return this.state;
    }
  }

  getState(): PersistedState {
    if (!this.state) {
      throw new Error('Store has not been initialized');
    }
    return this.state;
  }

  async update(mutator: (state: PersistedState) => void | Promise<void>): Promise<PersistedState> {
    const state = await this.init();
    await mutator(state);
    await this.persist();
    return state;
  }

  private persist(): Promise<void> {
    const snapshot = JSON.stringify(this.state, null, 2);
    this.writeQueue = this.writeQueue.then(async () => {
      const dir = path.dirname(this.filePath);
      await fs.mkdir(dir, { recursive: true });
      const tmpFile = `${this.filePath}.tmp`;
      await fs.writeFile(tmpFile, snapshot, 'utf-8');
      await fs.rename(tmpFile, this.filePath);
    });
    return this.writeQueue;
  }
}

export function resolveCityName(cityId: string): string {
  return INDIAN_CITIES.find((c) => c.id === cityId)?.name ?? cityId;
}

export function resolveTheatreName(theatreId: string | null, cityId: string): string {
  if (!theatreId) {
    return `Any theatre in ${resolveCityName(cityId)}`;
  }
  return INDIAN_THEATRES.find((t) => t.id === theatreId)?.name ?? theatreId;
}
