import crypto from 'node:crypto';
import {
  evaluateAlertAgainstListings,
  isAlertExpired,
} from '../shared/matcher.js';
import type {
  Alert,
  BookingProvider,
  IntegrationStatus,
  NotificationItem,
  ShowListing,
} from '../shared/types.js';
import {
  getAdaptersForSelection,
  type AdapterRegistry,
} from './adapters/bookingSource.js';
import { JsonStore } from './store.js';

export interface CheckSummary {
  checkedCount: number;
  newNotifications: NotificationItem[];
  alerts: Alert[];
  integration: IntegrationStatus;
}

export class AlertMonitor {
  private readonly store: JsonStore;
  private readonly adapters: AdapterRegistry;

  constructor(store: JsonStore, adapters: AdapterRegistry) {
    this.store = store;
    this.adapters = adapters;
  }

  getIntegrationStatus(): IntegrationStatus {
    const bookmyshow = this.adapters.bookmyshow.getStatus();
    const district = this.adapters.district.getStatus();
    return {
      anyConnected: bookmyshow.status === 'connected' || district.status === 'connected',
      providers: {
        bookmyshow,
        district,
      },
    };
  }

  async runProviderHealthChecks(provider?: BookingProvider): Promise<IntegrationStatus> {
    if (provider) {
      await this.adapters[provider].healthCheck();
    } else {
      await Promise.all([
        this.adapters.bookmyshow.healthCheck(),
        this.adapters.district.healthCheck(),
      ]);
    }
    return this.getIntegrationStatus();
  }

  async checkAlerts(targetAlertId?: string): Promise<CheckSummary> {
    const nowIso = new Date().toISOString();
    let checkedCount = 0;
    const createdNotifications: NotificationItem[] = [];

    await this.store.update(async (state) => {
      const targets = targetAlertId
        ? state.alerts.filter((a) => a.id === targetAlertId)
        : state.alerts;

      for (const alert of targets) {
        if (alert.status === 'paused') {
          continue;
        }

        checkedCount += 1;

        if (isAlertExpired(alert.targetDate, nowIso)) {
          alert.status = 'expired';
          alert.statusReason = `Target date ${alert.targetDate} has passed`;
          alert.lastCheckedAt = nowIso;
          alert.updatedAt = nowIso;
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
            providerErrors.join(' | ') || 'No authorized booking source connected.';
          alert.matchedShows = [];
          alert.status = 'needs_attention';
          alert.statusReason = combinedError;
          alert.lastError = combinedError;
          alert.lastCheckedAt = nowIso;
          alert.updatedAt = nowIso;
          continue;
        }

        const evaluation = evaluateAlertAgainstListings(alert, successfulListings, {
          nowIso,
          quietHours: state.settings.quietHours,
        });

        alert.matchedShows = evaluation.matchedShows;
        alert.status = evaluation.nextStatus;
        alert.statusReason =
          providerErrors.length > 0
            ? `${evaluation.statusReason} (Partial check warning: ${providerErrors.join('; ')})`
            : evaluation.statusReason;
        alert.lastCheckedAt = nowIso;
        alert.lastSuccessfulCheckAt = nowIso;
        alert.lastError = providerErrors.length > 0 ? providerErrors.join(' | ') : null;
        alert.updatedAt = nowIso;

        if (evaluation.newlyNotifiedShowKeys.length > 0) {
          const existingSet = new Set(alert.notifiedShowKeys);
          for (const key of evaluation.newlyNotifiedShowKeys) {
            existingSet.add(key);
          }
          alert.notifiedShowKeys = Array.from(existingSet);
        }

        const existingDedupeKeys = new Set(state.notifications.map((n) => n.dedupeKey));
        for (const candidate of evaluation.newNotifications) {
          if (existingDedupeKeys.has(candidate.dedupeKey)) {
            continue;
          }
          const created: NotificationItem = {
            ...candidate,
            id: `notif-${crypto.randomUUID().slice(0, 8)}`,
            read: false,
            createdAt: nowIso,
          };
          state.notifications.unshift(created);
          createdNotifications.push(created);
          existingDedupeKeys.add(candidate.dedupeKey);
        }
      }
    });

    const state = this.store.getState();
    return {
      checkedCount,
      newNotifications: createdNotifications,
      alerts: state.alerts,
      integration: this.getIntegrationStatus(),
    };
  }
}
