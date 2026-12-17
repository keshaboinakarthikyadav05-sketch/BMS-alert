import crypto from 'node:crypto';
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
  UserSettings,
} from '@firstshow/shared';
import {
  buildDefaultUserSettings,
  type AlertCheckOutcomePatch,
  type AppStore,
  type MonitorRunFinishInput,
  type MonitorRunStartInput,
} from '../src/lib/store.js';

interface StoredUser {
  user: AuthUser;
  password: string;
}

/**
 * In-memory AppStore test double for unit/API integration tests.
 * Production and dev servers always use PocketBaseStore.
 */
export class MemoryTestStore implements AppStore {
  private users = new Map<string, StoredUser>();
  private tokens = new Map<string, string>(); // token -> userId
  private alerts = new Map<string, Alert>();
  private notifications = new Map<string, NotificationItem>();
  private settings = new Map<string, UserSettings>();
  private providerStatuses: Partial<Record<BookingProvider, ProviderStatusInfo>> = {};
  private monitorRuns = new Map<
    string,
    MonitorRunStartInput & Partial<MonitorRunFinishInput> & { id: string }
  >();
  private runKeys = new Set<string>();
  private dedupeKeys = new Set<string>();

  async init(): Promise<void> {}
  async ping(): Promise<boolean> {
    return true;
  }

  async registerUser(input: {
    email: string;
    password: string;
    passwordConfirm: string;
    name?: string;
  }): Promise<AuthResponse> {
    for (const u of this.users.values()) {
      if (u.user.email === input.email) {
        throw new Error('User already exists');
      }
    }
    const id = `usr_${crypto.randomUUID().slice(0, 12)}`;
    const user: AuthUser = {
      id,
      email: input.email,
      name: input.name ?? '',
      verified: true,
      createdAt: new Date().toISOString(),
    };
    this.users.set(id, { user, password: input.password });
    this.settings.set(
      id,
      buildDefaultUserSettings({ name: user.name, email: user.email }),
    );
    const token = `tok_${crypto.randomUUID()}`;
    this.tokens.set(token, id);
    return { token, user };
  }

  async loginUser(input: {
    email: string;
    password: string;
  }): Promise<AuthResponse> {
    for (const rec of this.users.values()) {
      if (rec.user.email === input.email && rec.password === input.password) {
        const token = `tok_${crypto.randomUUID()}`;
        this.tokens.set(token, rec.user.id);
        return { token, user: rec.user };
      }
    }
    throw new Error('Invalid credentials');
  }

  async verifyUserToken(token: string): Promise<AuthUser | null> {
    const uid = this.tokens.get(token);
    if (!uid) return null;
    return this.users.get(uid)?.user ?? null;
  }

  async listAlertsForUser(userId: string): Promise<Alert[]> {
    return Array.from(this.alerts.values())
      .filter((a) => a.userId === userId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async getAlertForUser(userId: string, alertId: string): Promise<Alert | null> {
    const alert = this.alerts.get(alertId);
    if (!alert || alert.userId !== userId) return null;
    return alert;
  }

  async createAlertForUser(
    userId: string,
    input: CreateAlertInput,
  ): Promise<Alert> {
    const nowIso = new Date().toISOString();
    const id = `alt_${crypto.randomUUID().slice(0, 12)}`;
    const alert: Alert = {
      id,
      userId,
      name:
        input.name?.trim() ||
        generateAlertName({
          movieTitle: input.movieTitle,
          formats: input.formats,
          cityId: input.cityId,
        }),
      movieId: input.movieId ?? null,
      movieTitle: input.movieTitle.trim(),
      providerSelection: input.providerSelection,
      cityId: input.cityId,
      cityName: resolveCityName(input.cityId),
      theatreId: input.theatreId ?? null,
      theatreName: resolveTheatreName(input.theatreId ?? null, input.cityId),
      dateType: input.dateType,
      targetDate: input.targetDate,
      timeWindow: input.timeWindow,
      languages: [...input.languages],
      formats: [...input.formats],
      channels: {
        email: Boolean(input.channels.email),
        emailAddress: input.channels.emailAddress.trim(),
        push: Boolean(input.channels.push),
        telegramConnected: false,
      },
      status: 'watching',
      statusReason: 'Created; queued for provider check',
      lastCheckedAt: null,
      lastSuccessfulCheckAt: null,
      lastError: null,
      createdAt: nowIso,
      updatedAt: nowIso,
      matchedShows: [],
      notifiedShowKeys: [],
    };
    this.alerts.set(id, alert);
    return alert;
  }

  async updateAlertForUser(
    userId: string,
    alertId: string,
    patch: Partial<Alert>,
  ): Promise<Alert | null> {
    const existing = await this.getAlertForUser(userId, alertId);
    if (!existing) return null;
    const updated: Alert = {
      ...existing,
      ...patch,
      id: existing.id,
      userId: existing.userId,
      updatedAt: new Date().toISOString(),
    };
    this.alerts.set(alertId, updated);
    return updated;
  }

  async deleteAlertForUser(userId: string, alertId: string): Promise<boolean> {
    const existing = await this.getAlertForUser(userId, alertId);
    if (!existing) return false;
    return this.alerts.delete(alertId);
  }

  async listNotificationsForUser(userId: string): Promise<NotificationItem[]> {
    return Array.from(this.notifications.values())
      .filter((n) => n.userId === userId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async setNotificationReadForUser(
    userId: string,
    notificationId: string,
    read: boolean,
  ): Promise<boolean> {
    const item = this.notifications.get(notificationId);
    if (!item || item.userId !== userId) return false;
    item.read = read;
    return true;
  }

  async markAllNotificationsReadForUser(userId: string): Promise<void> {
    for (const item of this.notifications.values()) {
      if (item.userId === userId) {
        item.read = true;
      }
    }
  }

  async getSettingsForUser(userId: string): Promise<UserSettings> {
    const existing = this.settings.get(userId);
    if (existing) return existing;
    const user = this.users.get(userId)?.user;
    const defaults = buildDefaultUserSettings(user);
    this.settings.set(userId, defaults);
    return defaults;
  }

  async upsertSettingsForUser(
    userId: string,
    settings: UserSettings,
  ): Promise<UserSettings> {
    this.settings.set(userId, settings);
    return settings;
  }

  async listAlertsForMonitoring(filter?: {
    userId?: string;
    alertId?: string;
  }): Promise<Alert[]> {
    return Array.from(this.alerts.values()).filter((a) => {
      if (filter?.userId && a.userId !== filter.userId) return false;
      if (filter?.alertId && a.id !== filter.alertId) return false;
      return true;
    });
  }

  async getSettingsMapForUsers(
    userIds: string[],
  ): Promise<Map<string, UserSettings>> {
    const out = new Map<string, UserSettings>();
    for (const uid of userIds) {
      out.set(uid, await this.getSettingsForUser(uid));
    }
    return out;
  }

  async saveAlertCheckOutcome(
    alertId: string,
    patch: AlertCheckOutcomePatch,
  ): Promise<Alert | null> {
    const existing = this.alerts.get(alertId);
    if (!existing) return null;
    const updated: Alert = {
      ...existing,
      status: patch.status,
      statusReason: patch.statusReason,
      lastCheckedAt: patch.lastCheckedAt,
      lastSuccessfulCheckAt:
        patch.lastSuccessfulCheckAt !== undefined
          ? patch.lastSuccessfulCheckAt
          : existing.lastSuccessfulCheckAt,
      lastError: patch.lastError,
      matchedShows: patch.matchedShows,
      notifiedShowKeys: patch.notifiedShowKeys,
      updatedAt: new Date().toISOString(),
    };
    this.alerts.set(alertId, updated);
    return updated;
  }

  async createNotificationIdempotent(
    input: Omit<NotificationItem, 'id' | 'createdAt' | 'read'>,
  ): Promise<{ created: boolean; notification: NotificationItem | null }> {
    if (this.dedupeKeys.has(input.dedupeKey)) {
      return { created: false, notification: null };
    }
    this.dedupeKeys.add(input.dedupeKey);
    const created: NotificationItem = {
      ...input,
      id: `ntf_${crypto.randomUUID().slice(0, 12)}`,
      read: false,
      createdAt: new Date().toISOString(),
    };
    this.notifications.set(created.id, created);
    return { created: true, notification: created };
  }

  async saveProviderStatuses(integration: IntegrationStatus): Promise<void> {
    this.providerStatuses = { ...integration.providers };
  }

  async getProviderStatuses(): Promise<
    Partial<Record<BookingProvider, ProviderStatusInfo>>
  > {
    return this.providerStatuses;
  }

  async startMonitorRun(
    input: MonitorRunStartInput,
  ): Promise<{ id: string } | null> {
    if (this.runKeys.has(input.runKey)) return null;
    this.runKeys.add(input.runKey);
    const id = `run_${crypto.randomUUID().slice(0, 12)}`;
    this.monitorRuns.set(id, { ...input, id });
    return { id };
  }

  async finishMonitorRun(
    runId: string,
    patch: MonitorRunFinishInput,
  ): Promise<void> {
    const existing = this.monitorRuns.get(runId);
    if (existing) {
      this.monitorRuns.set(runId, { ...existing, ...patch });
    }
  }

  async getLatestWorkerStatus(): Promise<MonitorStatusSummary> {
    const workerRuns = Array.from(this.monitorRuns.values())
      .filter((r) => r.source === 'worker')
      .sort((a, b) => b.startedAt.localeCompare(a.startedAt));
    if (workerRuns.length === 0) {
      return {
        workerLastRunAt: null,
        workerLastStatus: 'idle',
        workerLastCheckedCount: 0,
        workerLastError: null,
      };
    }
    const latest = workerRuns[0];
    return {
      workerLastRunAt: latest.finishedAt ?? latest.startedAt,
      workerLastStatus: latest.status ?? 'running',
      workerLastCheckedCount: latest.checkedCount ?? 0,
      workerLastError: latest.errorSummary ?? null,
    };
  }
}
