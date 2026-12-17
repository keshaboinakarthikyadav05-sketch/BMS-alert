import PocketBase, { ClientResponseError, type RecordModel } from 'pocketbase';
import {
  generateAlertName,
  resolveCityName,
  resolveTheatreName,
} from '@firstshow/shared';
import type {
  Alert,
  AuthResponse,
  AuthUser,
  BookingProvider,
  CreateAlertInput,
  IntegrationStatus,
  MonitorStatusSummary,
  NotificationItem,
  ProviderStatusInfo,
  ShowListing,
  UserSettings,
} from '@firstshow/shared';
import {
  validatePocketBaseConfig,
  type PocketBaseConfig,
} from '../config.js';
import { logWarn } from './logger.js';
import {
  buildDefaultUserSettings,
  type AlertCheckOutcomePatch,
  type AppStore,
  type MonitorRunFinishInput,
  type MonitorRunStartInput,
} from './store.js';

function mapUserRecord(record: RecordModel): AuthUser {
  return {
    id: record.id,
    email: String(record.email ?? ''),
    name: String(record.name ?? ''),
    verified: Boolean(record.verified),
    createdAt: String(record.created ?? new Date().toISOString()),
  };
}

function parseJsonArray<T>(val: unknown): T[] {
  return Array.isArray(val) ? (val as T[]) : [];
}

function parseJsonObject<T extends object>(val: unknown, fallback: T): T {
  if (val && typeof val === 'object' && !Array.isArray(val)) {
    return { ...fallback, ...(val as Partial<T>) };
  }
  return fallback;
}

function mapAlertRecord(record: RecordModel): Alert {
  const channels = parseJsonObject(record.channels, {
    email: false,
    emailAddress: '',
    push: false,
    telegramConnected: false,
  });

  return {
    id: record.id,
    userId: String(record.user ?? ''),
    name: String(record.name ?? ''),
    movieId: record.movie_id ? String(record.movie_id) : null,
    movieTitle: String(record.movie_title ?? ''),
    providerSelection: record.provider_selection as Alert['providerSelection'],
    cityId: String(record.city_id ?? ''),
    cityName: String(record.city_name ?? ''),
    theatreId: record.theatre_id ? String(record.theatre_id) : null,
    theatreName: String(record.theatre_name ?? ''),
    dateType: record.date_type as Alert['dateType'],
    targetDate: String(record.target_date ?? ''),
    timeWindow: record.time_window as Alert['timeWindow'],
    languages: parseJsonArray<string>(record.languages),
    formats: parseJsonArray<string>(record.formats),
    channels,
    status: record.status as Alert['status'],
    statusReason: record.status_reason
      ? String(record.status_reason)
      : undefined,
    lastCheckedAt: record.last_checked_at
      ? String(record.last_checked_at)
      : null,
    lastSuccessfulCheckAt: record.last_successful_check_at
      ? String(record.last_successful_check_at)
      : null,
    lastError: record.last_error ? String(record.last_error) : null,
    createdAt: String(record.created ?? ''),
    updatedAt: String(record.updated ?? ''),
    matchedShows: parseJsonArray<ShowListing>(record.matched_shows),
    notifiedShowKeys: parseJsonArray<string>(record.notified_show_keys),
  };
}

function mapNotificationRecord(record: RecordModel): NotificationItem {
  return {
    id: record.id,
    userId: String(record.user ?? ''),
    alertId: String(record.alert ?? ''),
    alertName: String(record.alert_name ?? ''),
    movieTitle: String(record.movie_title ?? ''),
    provider: record.provider as BookingProvider,
    cityName: String(record.city_name ?? ''),
    theatreName: String(record.theatre_name ?? ''),
    showDate: String(record.show_date ?? ''),
    showtimes: parseJsonArray<string>(record.showtimes),
    formats: parseJsonArray<string>(record.formats),
    languages: parseJsonArray<string>(record.languages),
    bookingUrl: String(record.booking_url ?? ''),
    dedupeKey: String(record.dedupe_key ?? ''),
    showKeys: parseJsonArray<string>(record.show_keys),
    channelsDelivered: parseJsonArray<'in_app' | 'email' | 'push'>(
      record.channels_delivered,
    ),
    read: Boolean(record.read),
    createdAt: String(record.created ?? ''),
  };
}

function mapSettingsRecord(record: RecordModel): UserSettings {
  const defaults = buildDefaultUserSettings();
  return {
    name: String(record.name ?? defaults.name),
    email: String(record.email ?? defaults.email),
    preferredCityId: String(
      record.preferred_city_id ?? defaults.preferredCityId,
    ),
    defaultChannels: parseJsonObject(
      record.default_channels,
      defaults.defaultChannels,
    ),
    quietHours: parseJsonObject(record.quiet_hours, defaults.quietHours),
    autoCheckEnabled:
      typeof record.auto_check_enabled === 'boolean'
        ? record.auto_check_enabled
        : defaults.autoCheckEnabled,
  };
}

function isUniqueConstraintError(err: unknown, field: string): boolean {
  if (!(err instanceof ClientResponseError) || err.status !== 400) {
    return false;
  }
  const data = err.response?.data as Record<string, { code?: string }> | undefined;
  const code = data?.[field]?.code;
  return code === 'validation_not_unique';
}

export class PocketBaseStore implements AppStore {
  private readonly config: PocketBaseConfig;
  private readonly pb: PocketBase;
  private authPromise: Promise<void> | null = null;
  private initialized = false;

  constructor(config: PocketBaseConfig) {
    const missing = validatePocketBaseConfig(config);
    if (missing.length > 0) {
      throw new Error(
        `Missing PocketBase server configuration: ${missing.join(', ')}`,
      );
    }
    this.config = config;
    this.pb = new PocketBase(config.url);
    this.pb.autoCancellation(false);
  }

  private createEphemeralClient(): PocketBase {
    const client = new PocketBase(this.config.url);
    client.autoCancellation(false);
    return client;
  }

  private async ensureSuperuserAuth(force = false): Promise<void> {
    if (!force && this.pb.authStore.isValid) {
      return;
    }
    if (this.authPromise) {
      return this.authPromise;
    }
    this.authPromise = (async () => {
      try {
        this.pb.authStore.clear();
        await this.pb
          .collection('_superusers')
          .authWithPassword(
            this.config.superuserEmail,
            this.config.superuserPassword,
          );
      } finally {
        this.authPromise = null;
      }
    })();
    return this.authPromise;
  }

  private async withSuperuser<T>(fn: (pb: PocketBase) => Promise<T>): Promise<T> {
    await this.ensureSuperuserAuth(false);
    try {
      return await fn(this.pb);
    } catch (err) {
      if (
        err instanceof ClientResponseError &&
        (err.status === 401 || err.status === 403)
      ) {
        await this.ensureSuperuserAuth(true);
        return await fn(this.pb);
      }
      throw err;
    }
  }

  async init(): Promise<void> {
    if (this.initialized) return;
    await this.ensureSuperuserAuth(false);
    this.initialized = true;
  }

  async ping(): Promise<boolean> {
    try {
      const health = await this.pb.health.check();
      return health.code === 200;
    } catch {
      return false;
    }
  }

  async registerUser(input: {
    email: string;
    password: string;
    passwordConfirm: string;
    name?: string;
  }): Promise<AuthResponse> {
    const created = await this.withSuperuser(async (pb) => {
      return await pb.collection('users').create({
        email: input.email,
        emailVisibility: false,
        password: input.password,
        passwordConfirm: input.passwordConfirm,
        name: input.name ?? '',
      });
    });

    const defaults = buildDefaultUserSettings({
      name: input.name ?? '',
      email: input.email,
    });
    await this.upsertSettingsForUser(created.id, defaults);

    return await this.loginUser({
      email: input.email,
      password: input.password,
    });
  }

  async loginUser(input: {
    email: string;
    password: string;
  }): Promise<AuthResponse> {
    const client = this.createEphemeralClient();
    const authData = await client
      .collection('users')
      .authWithPassword(input.email, input.password);

    return {
      token: authData.token,
      user: mapUserRecord(authData.record),
    };
  }

  async verifyUserToken(token: string): Promise<AuthUser | null> {
    if (!token) return null;
    const client = this.createEphemeralClient();
    client.authStore.save(token, null);
    try {
      const refreshed = await client.collection('users').authRefresh();
      return mapUserRecord(refreshed.record);
    } catch {
      return null;
    }
  }

  async listAlertsForUser(userId: string): Promise<Alert[]> {
    return await this.withSuperuser(async (pb) => {
      const records = await pb.collection('alerts').getFullList({
        filter: pb.filter('user = {:userId}', { userId }),
        sort: '-created',
      });
      return records.filter((r) => r.user === userId).map(mapAlertRecord);
    });
  }

  async getAlertForUser(userId: string, alertId: string): Promise<Alert | null> {
    return await this.withSuperuser(async (pb) => {
      try {
        const record = await pb.collection('alerts').getOne(alertId);
        if (record.user !== userId) return null;
        return mapAlertRecord(record);
      } catch (err) {
        if (err instanceof ClientResponseError && err.status === 404) {
          return null;
        }
        throw err;
      }
    });
  }

  async createAlertForUser(
    userId: string,
    input: CreateAlertInput,
  ): Promise<Alert> {
    const cityId = input.cityId;
    const theatreId = input.theatreId ?? null;
    const movieTitle = input.movieTitle.trim();
    const formats = Array.isArray(input.formats) ? input.formats : [];
    const languages = Array.isArray(input.languages) ? input.languages : [];

    return await this.withSuperuser(async (pb) => {
      const record = await pb.collection('alerts').create({
        user: userId,
        name:
          input.name?.trim() ||
          generateAlertName({ movieTitle, formats, cityId }),
        movie_id: input.movieId ?? '',
        movie_title: movieTitle,
        provider_selection: input.providerSelection,
        city_id: cityId,
        city_name: resolveCityName(cityId),
        theatre_id: theatreId ?? '',
        theatre_name: resolveTheatreName(theatreId, cityId),
        date_type: input.dateType ?? 'opening_day',
        target_date: input.targetDate,
        time_window: input.timeWindow ?? 'any',
        languages,
        formats,
        channels: {
          email: Boolean(input.channels?.email),
          emailAddress: input.channels?.emailAddress?.trim() ?? '',
          push: Boolean(input.channels?.push),
          telegramConnected: false,
        },
        status: 'watching',
        status_reason: 'Created; queued for provider check',
        last_checked_at: '',
        last_successful_check_at: '',
        last_error: '',
        matched_shows: [],
        notified_show_keys: [],
      });

      return mapAlertRecord(record);
    });
  }

  async updateAlertForUser(
    userId: string,
    alertId: string,
    patch: Partial<Alert>,
  ): Promise<Alert | null> {
    const existing = await this.getAlertForUser(userId, alertId);
    if (!existing) return null;

    const payload: Record<string, unknown> = {};
    if (patch.name !== undefined) payload.name = patch.name;
    if (patch.movieId !== undefined) payload.movie_id = patch.movieId ?? '';
    if (patch.movieTitle !== undefined) payload.movie_title = patch.movieTitle;
    if (patch.providerSelection !== undefined) {
      payload.provider_selection = patch.providerSelection;
    }
    if (patch.cityId !== undefined) payload.city_id = patch.cityId;
    if (patch.cityName !== undefined) payload.city_name = patch.cityName;
    if (patch.theatreId !== undefined) payload.theatre_id = patch.theatreId ?? '';
    if (patch.theatreName !== undefined) payload.theatre_name = patch.theatreName;
    if (patch.dateType !== undefined) payload.date_type = patch.dateType;
    if (patch.targetDate !== undefined) payload.target_date = patch.targetDate;
    if (patch.timeWindow !== undefined) payload.time_window = patch.timeWindow;
    if (patch.languages !== undefined) payload.languages = patch.languages;
    if (patch.formats !== undefined) payload.formats = patch.formats;
    if (patch.channels !== undefined) payload.channels = patch.channels;
    if (patch.status !== undefined) payload.status = patch.status;
    if (patch.statusReason !== undefined) {
      payload.status_reason = patch.statusReason ?? '';
    }
    if (patch.lastCheckedAt !== undefined) {
      payload.last_checked_at = patch.lastCheckedAt ?? '';
    }
    if (patch.lastSuccessfulCheckAt !== undefined) {
      payload.last_successful_check_at = patch.lastSuccessfulCheckAt ?? '';
    }
    if (patch.lastError !== undefined) {
      payload.last_error = patch.lastError ?? '';
    }
    if (patch.matchedShows !== undefined) {
      payload.matched_shows = patch.matchedShows;
    }
    if (patch.notifiedShowKeys !== undefined) {
      payload.notified_show_keys = patch.notifiedShowKeys;
    }

    return await this.withSuperuser(async (pb) => {
      const updated = await pb.collection('alerts').update(alertId, payload);
      return mapAlertRecord(updated);
    });
  }

  async deleteAlertForUser(userId: string, alertId: string): Promise<boolean> {
    const existing = await this.getAlertForUser(userId, alertId);
    if (!existing) return false;
    return await this.withSuperuser(async (pb) => {
      await pb.collection('alerts').delete(alertId);
      return true;
    });
  }

  async listNotificationsForUser(userId: string): Promise<NotificationItem[]> {
    return await this.withSuperuser(async (pb) => {
      const records = await pb.collection('notifications').getFullList({
        filter: pb.filter('user = {:userId}', { userId }),
        sort: '-created',
      });
      return records
        .filter((r) => r.user === userId)
        .map(mapNotificationRecord);
    });
  }

  async setNotificationReadForUser(
    userId: string,
    notificationId: string,
    read: boolean,
  ): Promise<boolean> {
    return await this.withSuperuser(async (pb) => {
      try {
        const existing = await pb
          .collection('notifications')
          .getOne(notificationId);
        if (existing.user !== userId) return false;
        await pb.collection('notifications').update(notificationId, { read });
        return true;
      } catch (err) {
        if (err instanceof ClientResponseError && err.status === 404) {
          return false;
        }
        throw err;
      }
    });
  }

  async markAllNotificationsReadForUser(userId: string): Promise<void> {
    await this.withSuperuser(async (pb) => {
      const unread = await pb.collection('notifications').getFullList({
        filter: pb.filter('user = {:userId} && read = false', { userId }),
      });
      for (const item of unread) {
        if (item.user === userId) {
          await pb.collection('notifications').update(item.id, { read: true });
        }
      }
    });
  }

  async getSettingsForUser(userId: string): Promise<UserSettings> {
    return await this.withSuperuser(async (pb) => {
      const records = await pb.collection('user_settings').getList(1, 1, {
        filter: pb.filter('user = {:userId}', { userId }),
      });
      if (records.items.length > 0) {
        return mapSettingsRecord(records.items[0]);
      }
      const userRecord = await pb.collection('users').getOne(userId);
      const defaults = buildDefaultUserSettings(mapUserRecord(userRecord));
      return await this.upsertSettingsForUser(userId, defaults);
    });
  }

  async upsertSettingsForUser(
    userId: string,
    settings: UserSettings,
  ): Promise<UserSettings> {
    return await this.withSuperuser(async (pb) => {
      const existing = await pb.collection('user_settings').getList(1, 1, {
        filter: pb.filter('user = {:userId}', { userId }),
      });

      const body = {
        user: userId,
        name: settings.name,
        email: settings.email,
        preferred_city_id: settings.preferredCityId,
        default_channels: settings.defaultChannels,
        quiet_hours: settings.quietHours,
        auto_check_enabled: settings.autoCheckEnabled,
      };

      if (existing.items.length > 0) {
        const updated = await pb
          .collection('user_settings')
          .update(existing.items[0].id, body);
        return mapSettingsRecord(updated);
      }

      const created = await pb.collection('user_settings').create(body);
      return mapSettingsRecord(created);
    });
  }

  async listAlertsForMonitoring(filter?: {
    userId?: string;
    alertId?: string;
  }): Promise<Alert[]> {
    return await this.withSuperuser(async (pb) => {
      const clauses: string[] = [];
      const params: Record<string, string> = {};
      if (filter?.userId) {
        clauses.push('user = {:userId}');
        params.userId = filter.userId;
      }
      if (filter?.alertId) {
        clauses.push('id = {:alertId}');
        params.alertId = filter.alertId;
      }
      const filterStr =
        clauses.length > 0 ? pb.filter(clauses.join(' && '), params) : '';
      const records = await pb.collection('alerts').getFullList({
        ...(filterStr ? { filter: filterStr } : {}),
        sort: '-created',
      });
      return records.map(mapAlertRecord);
    });
  }

  async getSettingsMapForUsers(
    userIds: string[],
  ): Promise<Map<string, UserSettings>> {
    const map = new Map<string, UserSettings>();
    if (userIds.length === 0) return map;

    const uniqueIds = Array.from(new Set(userIds));
    await this.withSuperuser(async (pb) => {
      const allSettings = await pb.collection('user_settings').getFullList();
      const targetSet = new Set(uniqueIds);
      for (const rec of allSettings) {
        const uid = String(rec.user ?? '');
        if (targetSet.has(uid)) {
          map.set(uid, mapSettingsRecord(rec));
        }
      }
    });

    for (const uid of uniqueIds) {
      if (!map.has(uid)) {
        map.set(uid, buildDefaultUserSettings());
      }
    }
    return map;
  }

  async saveAlertCheckOutcome(
    alertId: string,
    patch: AlertCheckOutcomePatch,
  ): Promise<Alert | null> {
    return await this.withSuperuser(async (pb) => {
      const body: Record<string, unknown> = {
        status: patch.status,
        status_reason: patch.statusReason,
        last_checked_at: patch.lastCheckedAt,
        last_error: patch.lastError ?? '',
        matched_shows: patch.matchedShows,
        notified_show_keys: patch.notifiedShowKeys,
      };
      if (patch.lastSuccessfulCheckAt !== undefined) {
        body.last_successful_check_at = patch.lastSuccessfulCheckAt ?? '';
      }
      try {
        const updated = await pb.collection('alerts').update(alertId, body);
        return mapAlertRecord(updated);
      } catch (err) {
        if (err instanceof ClientResponseError && err.status === 404) {
          return null;
        }
        throw err;
      }
    });
  }

  async createNotificationIdempotent(
    input: Omit<NotificationItem, 'id' | 'createdAt' | 'read'>,
  ): Promise<{ created: boolean; notification: NotificationItem | null }> {
    return await this.withSuperuser(async (pb) => {
      try {
        const record = await pb.collection('notifications').create({
          user: input.userId,
          alert: input.alertId,
          alert_name: input.alertName,
          movie_title: input.movieTitle,
          provider: input.provider,
          city_name: input.cityName,
          theatre_name: input.theatreName,
          show_date: input.showDate,
          showtimes: input.showtimes,
          formats: input.formats,
          languages: input.languages,
          booking_url: input.bookingUrl,
          dedupe_key: input.dedupeKey,
          show_keys: input.showKeys,
          channels_delivered: input.channelsDelivered,
          read: false,
        });
        return { created: true, notification: mapNotificationRecord(record) };
      } catch (err) {
        if (isUniqueConstraintError(err, 'dedupe_key')) {
          return { created: false, notification: null };
        }
        throw err;
      }
    });
  }

  async saveProviderStatuses(integration: IntegrationStatus): Promise<void> {
    await this.withSuperuser(async (pb) => {
      for (const info of Object.values(integration.providers)) {
        const existing = await pb
          .collection('provider_statuses')
          .getList(1, 1, {
            filter: pb.filter('provider = {:provider}', {
              provider: info.provider,
            }),
          });
        const body = {
          provider: info.provider,
          status: info.status,
          configured: info.configured,
          message: info.message,
          missing_config: info.missingConfig,
          last_checked_at: info.lastCheckedAt ?? '',
          last_successful_check_at: info.lastSuccessfulCheckAt ?? '',
          last_error: info.lastError ?? '',
        };
        if (existing.items.length > 0) {
          await pb
            .collection('provider_statuses')
            .update(existing.items[0].id, body);
        } else {
          await pb.collection('provider_statuses').create(body);
        }
      }
    });
  }

  async getProviderStatuses(): Promise<
    Partial<Record<BookingProvider, ProviderStatusInfo>>
  > {
    return await this.withSuperuser(async (pb) => {
      const records = await pb.collection('provider_statuses').getFullList();
      const out: Partial<Record<BookingProvider, ProviderStatusInfo>> = {};
      for (const r of records) {
        const provider = r.provider as BookingProvider;
        out[provider] = {
          provider,
          name: provider === 'bookmyshow' ? 'BookMyShow' : 'District',
          status: r.status as ProviderStatusInfo['status'],
          configured: Boolean(r.configured),
          message: String(r.message ?? ''),
          missingConfig: parseJsonArray<string>(r.missing_config),
          lastCheckedAt: r.last_checked_at ? String(r.last_checked_at) : null,
          lastSuccessfulCheckAt: r.last_successful_check_at
            ? String(r.last_successful_check_at)
            : null,
          lastError: r.last_error ? String(r.last_error) : null,
        };
      }
      return out;
    });
  }

  async startMonitorRun(
    input: MonitorRunStartInput,
  ): Promise<{ id: string } | null> {
    return await this.withSuperuser(async (pb) => {
      try {
        const created = await pb.collection('monitor_runs').create({
          run_key: input.runKey,
          source: input.source,
          status: 'running',
          checked_count: 0,
          notifications_created: 0,
          providers_connected: input.providersConnected,
          provider_snapshot: input.providerSnapshot,
          error_summary: '',
          started_at: input.startedAt,
          finished_at: '',
        });
        return { id: created.id };
      } catch (err) {
        if (isUniqueConstraintError(err, 'run_key')) {
          return null;
        }
        logWarn('Failed to record monitor run start', {
          runKey: input.runKey,
          error: err instanceof Error ? err.message : 'Unknown error',
        });
        return null;
      }
    });
  }

  async finishMonitorRun(
    runId: string,
    patch: MonitorRunFinishInput,
  ): Promise<void> {
    await this.withSuperuser(async (pb) => {
      try {
        await pb.collection('monitor_runs').update(runId, {
          status: patch.status,
          checked_count: patch.checkedCount,
          notifications_created: patch.notificationsCreated,
          error_summary: patch.errorSummary ?? '',
          finished_at: patch.finishedAt,
        });
      } catch (err) {
        logWarn('Failed to finish monitor run record', {
          runId,
          error: err instanceof Error ? err.message : 'Unknown error',
        });
      }
    });
  }

  async getLatestWorkerStatus(): Promise<MonitorStatusSummary> {
    return await this.withSuperuser(async (pb) => {
      const list = await pb.collection('monitor_runs').getList(1, 1, {
        filter: 'source = "worker"',
        sort: '-started_at',
      });
      if (list.items.length === 0) {
        return {
          workerLastRunAt: null,
          workerLastStatus: 'idle',
          workerLastCheckedCount: 0,
          workerLastError: null,
        };
      }
      const latest = list.items[0];
      return {
        workerLastRunAt: String(latest.finished_at || latest.started_at || ''),
        workerLastStatus:
          (latest.status as MonitorStatusSummary['workerLastStatus']) ??
          'idle',
        workerLastCheckedCount: Number(latest.checked_count ?? 0),
        workerLastError: latest.error_summary
          ? String(latest.error_summary)
          : null,
      };
    });
  }
}
