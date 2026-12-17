import {
  evaluateAlertAgainstListings,
  isAlertExpired,
} from '@firstshow/shared';
import type {
  Alert,
  BookingProvider,
  IntegrationStatus,
  NotificationItem,
  ShowListing,
} from '@firstshow/shared';
import {
  getAdaptersForSelection,
  type AdapterRegistry,
} from './adapters/bookingSource.js';
import { logError, logInfo, logWarn } from './lib/logger.js';
import { NotificationDispatcher } from './lib/notifications.js';
import type { AppStore } from './lib/store.js';

export interface CheckSummary {
  checkedCount: number;
  skippedCount: number;
  newNotifications: NotificationItem[];
  alerts: Alert[];
  integration: IntegrationStatus;
}

export interface CheckAlertsOptions {
  userId?: string;
  alertId?: string;
  source?: 'worker' | 'api';
  minAlertCheckGapMs?: number;
  runKey?: string;
}

export class AlertMonitor {
  private readonly store: AppStore;
  private readonly adapters: AdapterRegistry;
  private readonly dispatcher: NotificationDispatcher;
  private inFlightWorkerRun: Promise<CheckSummary> | null = null;

  constructor(
    store: AppStore,
    adapters: AdapterRegistry,
    dispatcher: NotificationDispatcher,
  ) {
    this.store = store;
    this.adapters = adapters;
    this.dispatcher = dispatcher;
  }

  getIntegrationStatus(): IntegrationStatus {
    const bookmyshow = this.adapters.bookmyshow.getStatus();
    const district = this.adapters.district.getStatus();
    return {
      anyConnected:
        bookmyshow.status === 'connected' || district.status === 'connected',
      providers: {
        bookmyshow,
        district,
      },
    };
  }

  async runProviderHealthChecks(
    provider?: BookingProvider,
  ): Promise<IntegrationStatus> {
    if (provider) {
      await this.adapters[provider].healthCheck();
    } else {
      await Promise.all([
        this.adapters.bookmyshow.healthCheck(),
        this.adapters.district.healthCheck(),
      ]);
    }
    const integration = this.getIntegrationStatus();
    try {
      await this.store.saveProviderStatuses(integration);
    } catch (err) {
      logWarn('Unable to persist provider statuses', {
        error: err instanceof Error ? err.message : 'Unknown error',
      });
    }
    return integration;
  }

  async runWorkerCycle(options: {
    minAlertCheckGapMs: number;
  }): Promise<CheckSummary> {
    if (this.inFlightWorkerRun) {
      logInfo('Skipping overlapping worker cycle because previous cycle is still running');
      return await this.inFlightWorkerRun;
    }

    const minuteBucket = new Date().toISOString().slice(0, 16);
    const runKey = `worker:${minuteBucket}`;

    this.inFlightWorkerRun = (async () => {
      await this.runProviderHealthChecks();
      return await this.checkAlerts({
        source: 'worker',
        minAlertCheckGapMs: options.minAlertCheckGapMs,
        runKey,
      });
    })();

    try {
      return await this.inFlightWorkerRun;
    } finally {
      this.inFlightWorkerRun = null;
    }
  }

  async checkAlerts(options: CheckAlertsOptions = {}): Promise<CheckSummary> {
    const source = options.source ?? 'api';
    const nowIso = new Date().toISOString();
    const nowMs = Date.now();
    const integration = this.getIntegrationStatus();

    const runRecord = options.runKey
      ? await this.store.startMonitorRun({
          runKey: options.runKey,
          source,
          providersConnected: integration.anyConnected,
          providerSnapshot: integration,
          startedAt: nowIso,
        })
      : null;

    if (options.runKey && !runRecord) {
      logInfo('Skipping duplicate monitor run key', { runKey: options.runKey });
      const existingAlerts = options.userId
        ? await this.store.listAlertsForUser(options.userId)
        : [];
      return {
        checkedCount: 0,
        skippedCount: 0,
        newNotifications: [],
        alerts: existingAlerts,
        integration,
      };
    }

    let checkedCount = 0;
    let skippedCount = 0;
    const createdNotifications: NotificationItem[] = [];

    try {
      const targets = await this.store.listAlertsForMonitoring({
        userId: options.userId,
        alertId: options.alertId,
      });

      const userIds = Array.from(new Set(targets.map((a) => a.userId)));
      const settingsMap = await this.store.getSettingsMapForUsers(userIds);

      for (const alert of targets) {
        if (alert.status === 'paused') {
          skippedCount += 1;
          continue;
        }

        const userSettings = settingsMap.get(alert.userId);
        if (source === 'worker' && userSettings && !userSettings.autoCheckEnabled) {
          skippedCount += 1;
          continue;
        }

        if (
          source === 'worker' &&
          options.minAlertCheckGapMs &&
          options.minAlertCheckGapMs > 0 &&
          alert.lastCheckedAt
        ) {
          const lastMs = Date.parse(alert.lastCheckedAt);
          if (
            Number.isFinite(lastMs) &&
            nowMs - lastMs < options.minAlertCheckGapMs
          ) {
            skippedCount += 1;
            continue;
          }
        }

        checkedCount += 1;

        if (isAlertExpired(alert.targetDate, nowIso)) {
          await this.store.saveAlertCheckOutcome(alert.id, {
            status: 'expired',
            statusReason: `Target date ${alert.targetDate} has passed`,
            lastCheckedAt: nowIso,
            lastError: alert.lastError ?? null,
            matchedShows: alert.matchedShows,
            notifiedShowKeys: alert.notifiedShowKeys,
          });
          continue;
        }

        const selectedAdapters = getAdaptersForSelection(
          alert.providerSelection,
          this.adapters,
        );

        const providerResults = await Promise.all(
          selectedAdapters.map((adapter) =>
            adapter.fetchShowListings({
              cityId: alert.cityId,
              targetDate: alert.targetDate,
              movieId: alert.movieId,
              movieTitle: alert.movieTitle,
            }),
          ),
        );

        const successfulListings: ShowListing[] = [];
        const providerErrors: string[] = [];
        let successCount = 0;

        for (const res of providerResults) {
          if (res.ok) {
            successCount += 1;
            successfulListings.push(...res.listings);
          } else if (res.error) {
            providerErrors.push(res.error);
          }
        }

        if (successCount === 0) {
          const combinedError =
            providerErrors.join(' | ') ||
            'No authorized booking source connected.';
          await this.store.saveAlertCheckOutcome(alert.id, {
            status: 'needs_attention',
            statusReason: combinedError,
            lastCheckedAt: nowIso,
            lastError: combinedError,
            matchedShows: [],
            notifiedShowKeys: alert.notifiedShowKeys,
          });
          continue;
        }

        const evaluation = evaluateAlertAgainstListings(
          alert,
          successfulListings,
          {
            nowIso,
            quietHours: userSettings?.quietHours,
            enabledChannels: {
              email: this.dispatcher.isEmailConfigured(),
              push: this.dispatcher.isPushConfigured(),
            },
          },
        );

        const mergedNotifiedKeys = Array.from(
          new Set([
            ...alert.notifiedShowKeys,
            ...evaluation.newlyNotifiedShowKeys,
          ]),
        );

        const statusReason =
          providerErrors.length > 0
            ? `${evaluation.statusReason} (Partial check warning: ${providerErrors.join('; ')})`
            : evaluation.statusReason;

        await this.store.saveAlertCheckOutcome(alert.id, {
          status: evaluation.nextStatus,
          statusReason,
          lastCheckedAt: nowIso,
          lastSuccessfulCheckAt: nowIso,
          lastError:
            providerErrors.length > 0 ? providerErrors.join(' | ') : null,
          matchedShows: evaluation.matchedShows,
          notifiedShowKeys: mergedNotifiedKeys,
        });

        for (const candidate of evaluation.newNotifications) {
          const { created, notification } =
            await this.store.createNotificationIdempotent(candidate);
          if (created && notification) {
            const recipientEmail =
              alert.channels.email && alert.channels.emailAddress
                ? alert.channels.emailAddress
                : userSettings?.email || null;
            await this.dispatcher.dispatch(notification, recipientEmail);
            createdNotifications.push(notification);
          }
        }
      }

      const finalIntegration = this.getIntegrationStatus();
      try {
        await this.store.saveProviderStatuses(finalIntegration);
      } catch {
        // Non-fatal
      }

      if (runRecord) {
        await this.store.finishMonitorRun(runRecord.id, {
          status: 'completed',
          checkedCount,
          notificationsCreated: createdNotifications.length,
          errorSummary: null,
          finishedAt: new Date().toISOString(),
        });
      }

      const alerts = options.userId
        ? await this.store.listAlertsForUser(options.userId)
        : [];

      return {
        checkedCount,
        skippedCount,
        newNotifications: createdNotifications,
        alerts,
        integration: finalIntegration,
      };
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unexpected monitor failure';
      logError('Alert monitor cycle failed', { source, error: message });
      if (runRecord) {
        await this.store.finishMonitorRun(runRecord.id, {
          status: 'failed',
          checkedCount,
          notificationsCreated: createdNotifications.length,
          errorSummary: message,
          finishedAt: new Date().toISOString(),
        });
      }
      throw err;
    }
  }
}
