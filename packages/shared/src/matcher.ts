import type {
  Alert,
  BookingProvider,
  NotificationItem,
  ShowListing,
  ShowtimeWindow,
} from './types.js';

export function normalizeText(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}

export function getTimeWindowFromHour(time24: string): Exclude<ShowtimeWindow, 'any'> {
  const [hourStr] = time24.split(':');
  const hour = Number.parseInt(hourStr ?? '0', 10);
  if (hour >= 5 && hour < 12) return 'morning';
  if (hour >= 12 && hour < 16) return 'afternoon';
  if (hour >= 16 && hour < 20) return 'evening';
  return 'night';
}

export function doesProviderMatch(
  selection: Alert['providerSelection'],
  provider: BookingProvider,
): boolean {
  if (selection === 'both') return true;
  return selection === provider;
}

export function doesShowMatchAlert(alert: Alert, show: ShowListing): boolean {
  if (!doesProviderMatch(alert.providerSelection, show.provider)) {
    return false;
  }

  if (alert.movieId && show.movieId) {
    if (
      alert.movieId !== show.movieId &&
      normalizeText(alert.movieTitle) !== normalizeText(show.movieTitle)
    ) {
      return false;
    }
  } else if (normalizeText(alert.movieTitle) !== normalizeText(show.movieTitle)) {
    return false;
  }

  if (normalizeText(alert.cityId) !== normalizeText(show.cityId)) {
    return false;
  }

  if (alert.theatreId !== null && alert.theatreId !== show.theatreId) {
    // Allow theatreName match when provider returns external theatre IDs
    if (normalizeText(alert.theatreName) !== normalizeText(show.theatreName)) {
      return false;
    }
  }

  if (alert.targetDate !== show.showDate) {
    return false;
  }

  if (alert.timeWindow !== 'any' && alert.timeWindow !== show.timeWindow) {
    return false;
  }

  if (alert.languages.length > 0) {
    const allowedLangs = new Set(alert.languages.map(normalizeText));
    if (!allowedLangs.has(normalizeText(show.language))) {
      return false;
    }
  }

  if (alert.formats.length > 0) {
    const allowedFormats = new Set(alert.formats.map(normalizeText));
    if (!allowedFormats.has(normalizeText(show.format))) {
      return false;
    }
  }

  return true;
}

export function computeShowKey(show: ShowListing): string {
  return [
    show.provider,
    show.movieId || normalizeText(show.movieTitle),
    show.theatreId || normalizeText(show.theatreName),
    show.showDate,
    show.showTime,
    normalizeText(show.language),
    normalizeText(show.format),
  ].join('|');
}

export function matchShowsForAlert(alert: Alert, listings: ShowListing[]): ShowListing[] {
  return listings
    .filter((show) => doesShowMatchAlert(alert, show))
    .sort((a, b) => a.showTime.localeCompare(b.showTime));
}

export interface EvaluationResult {
  matchedShows: ShowListing[];
  newNotifications: Omit<NotificationItem, 'id' | 'createdAt' | 'read'>[];
  newlyNotifiedShowKeys: string[];
  nextStatus: Alert['status'];
  statusReason: string;
}

export function isAlertExpired(targetDate: string, nowIso: string): boolean {
  const todayStr = nowIso.slice(0, 10);
  return targetDate < todayStr;
}

export function isQuietHoursActive(
  quietHours: { enabled: boolean; start: string; end: string },
  nowDate: Date,
): boolean {
  if (!quietHours.enabled) return false;
  const hh = String(nowDate.getHours()).padStart(2, '0');
  const mm = String(nowDate.getMinutes()).padStart(2, '0');
  const current = `${hh}:${mm}`;
  const { start, end } = quietHours;
  if (start === end) return false;
  if (start < end) {
    return current >= start && current < end;
  }
  return current >= start || current < end;
}

/**
 * Deterministically evaluates an alert against verified provider show listings,
 * groups unseen matching shows by (provider, theatreId, showDate) into
 * deduplicated notification payloads, and computes the next alert status.
 */
export function evaluateAlertAgainstListings(
  alert: Alert,
  listings: ShowListing[],
  options: {
    nowIso: string;
    quietHours?: { enabled: boolean; start: string; end: string };
    enabledChannels?: { email?: boolean; push?: boolean };
  },
): EvaluationResult {
  if (alert.status === 'paused') {
    return {
      matchedShows: alert.matchedShows,
      newNotifications: [],
      newlyNotifiedShowKeys: [],
      nextStatus: 'paused',
      statusReason: 'Monitoring paused by user',
    };
  }

  if (isAlertExpired(alert.targetDate, options.nowIso)) {
    return {
      matchedShows: alert.matchedShows,
      newNotifications: [],
      newlyNotifiedShowKeys: [],
      nextStatus: 'expired',
      statusReason: `Target date ${alert.targetDate} has passed`,
    };
  }

  if (!alert.movieTitle.trim() || !alert.cityId) {
    return {
      matchedShows: [],
      newNotifications: [],
      newlyNotifiedShowKeys: [],
      nextStatus: 'needs_attention',
      statusReason: 'Missing movie or city selection',
    };
  }

  if (alert.channels.email && !alert.channels.emailAddress.trim()) {
    return {
      matchedShows: [],
      newNotifications: [],
      newlyNotifiedShowKeys: [],
      nextStatus: 'needs_attention',
      statusReason: 'Email alerts enabled without an email address',
    };
  }

  const matchedShows = matchShowsForAlert(alert, listings);

  if (matchedShows.length === 0) {
    return {
      matchedShows: [],
      newNotifications: [],
      newlyNotifiedShowKeys: [],
      nextStatus: 'watching',
      statusReason: 'No matching bookable shows returned by connected provider(s)',
    };
  }

  const alreadyNotified = new Set(alert.notifiedShowKeys);
  const unseenShows = matchedShows.filter((s) => !alreadyNotified.has(computeShowKey(s)));

  if (unseenShows.length === 0) {
    return {
      matchedShows,
      newNotifications: [],
      newlyNotifiedShowKeys: [],
      nextStatus: alert.notifiedShowKeys.length > 0 ? 'notified' : 'show_found',
      statusReason: `${matchedShows.length} matching show(s) open; notification already sent`,
    };
  }

  const inQuietHours = options.quietHours
    ? isQuietHoursActive(options.quietHours, new Date(options.nowIso))
    : false;

  if (inQuietHours) {
    return {
      matchedShows,
      newNotifications: [],
      newlyNotifiedShowKeys: [],
      nextStatus: 'show_found',
      statusReason: `${matchedShows.length} matching show(s) open; notification deferred during quiet hours`,
    };
  }

  const groups = new Map<string, ShowListing[]>();
  for (const show of unseenShows) {
    const groupKey = `${show.provider}|${show.theatreId}|${show.showDate}`;
    const existing = groups.get(groupKey) ?? [];
    existing.push(show);
    groups.set(groupKey, existing);
  }

  const channelsDelivered: Array<'in_app' | 'email' | 'push'> = ['in_app'];
  if (
    options.enabledChannels?.email &&
    alert.channels.email &&
    alert.channels.emailAddress.trim()
  ) {
    channelsDelivered.push('email');
  }
  if (options.enabledChannels?.push && alert.channels.push) {
    channelsDelivered.push('push');
  }

  const newNotifications: Omit<NotificationItem, 'id' | 'createdAt' | 'read'>[] = [];
  const newlyNotifiedShowKeys: string[] = [];

  for (const [groupKey, groupShows] of groups.entries()) {
    const first = groupShows[0];
    const showKeys = groupShows.map(computeShowKey);
    newlyNotifiedShowKeys.push(...showKeys);

    newNotifications.push({
      userId: alert.userId,
      alertId: alert.id,
      alertName: alert.name,
      movieTitle: first.movieTitle,
      provider: first.provider,
      cityName: alert.cityName,
      theatreName: first.theatreName,
      showDate: first.showDate,
      showtimes: groupShows.map((s) => s.displayTime),
      formats: Array.from(new Set(groupShows.map((s) => s.format))),
      languages: Array.from(new Set(groupShows.map((s) => s.language))),
      bookingUrl: first.bookingUrl,
      dedupeKey: `${alert.id}::${groupKey}::${showKeys.join(',')}`,
      showKeys,
      channelsDelivered,
    });
  }

  return {
    matchedShows,
    newNotifications,
    newlyNotifiedShowKeys,
    nextStatus: 'notified',
    statusReason: `${matchedShows.length} matching bookable show(s) confirmed`,
  };
}
