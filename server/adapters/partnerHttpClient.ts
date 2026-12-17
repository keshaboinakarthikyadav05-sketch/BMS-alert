import { getTimeWindowFromHour } from '../../shared/matcher.js';
import type {
  BookingProvider,
  ProviderStatusInfo,
  ShowListing,
} from '../../shared/types.js';
import {
  validateProviderConfig,
  type PartnerProviderConfig,
} from '../config.js';
import type { ProviderFetchResult, ShowQuery } from './bookingSource.js';

export interface PartnerClientOptions {
  provider: BookingProvider;
  displayName: string;
  envPrefix: 'BOOKMYSHOW' | 'DISTRICT';
  config: PartnerProviderConfig;
  timeoutMs: number;
  minRequestIntervalMs: number;
  fetchImpl?: typeof fetch;
}

function formatTime12h(time24: string): string {
  const [hStr, mStr] = time24.split(':');
  const h = Number.parseInt(hStr ?? '0', 10);
  const m = Number.parseInt(mStr ?? '0', 10);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return time24;
  const period = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${String(h12).padStart(2, '0')}:${String(m).padStart(2, '0')} ${period}`;
}

function isSafeExternalBookingUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === 'https:') return true;
    const isLocal = parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost';
    return parsed.protocol === 'http:' && isLocal;
  } catch {
    return false;
  }
}

function parseRetryAfterSeconds(headerVal: string | null): number {
  if (!headerVal) return 30;
  const numeric = Number.parseInt(headerVal, 10);
  if (Number.isFinite(numeric) && numeric > 0) {
    return Math.min(numeric, 120);
  }
  const dateMs = Date.parse(headerVal);
  if (Number.isFinite(dateMs)) {
    const diffSec = Math.ceil((dateMs - Date.now()) / 1000);
    return Math.min(Math.max(diffSec, 5), 120);
  }
  return 30;
}

/**
 * Shared conservative HTTP client for authorized ticketing partner APIs.
 * - Reads server-only credentials
 * - Enforces request timeouts and conservative pacing / 429 backoff
 * - Never fabricates endpoints or showtimes when unconfigured or offline
 */
export class PartnerHttpClient {
  private readonly provider: BookingProvider;
  private readonly displayName: string;
  private readonly config: PartnerProviderConfig;
  private readonly missingConfig: string[];
  private readonly timeoutMs: number;
  private readonly minRequestIntervalMs: number;
  private readonly fetchImpl: typeof fetch;

  private statusState: ProviderStatusInfo;
  private rateLimitedUntilMs = 0;
  private lastRequestStartMs = 0;

  constructor(options: PartnerClientOptions) {
    this.provider = options.provider;
    this.displayName = options.displayName;
    this.config = options.config;
    this.missingConfig = validateProviderConfig(options.envPrefix, options.config);
    this.timeoutMs = options.timeoutMs;
    this.minRequestIntervalMs = options.minRequestIntervalMs;
    this.fetchImpl = options.fetchImpl ?? fetch;

    const configured = this.missingConfig.length === 0;
    this.statusState = {
      provider: this.provider,
      name: this.displayName,
      status: 'not_connected',
      configured,
      message: configured
        ? 'Configured; awaiting API health check.'
        : `Not connected. Missing ${this.missingConfig.join(', ')}.`,
      missingConfig: this.missingConfig,
      lastCheckedAt: null,
      lastSuccessfulCheckAt: null,
      lastError: null,
    };
  }

  getStatus(): ProviderStatusInfo {
    return { ...this.statusState, missingConfig: [...this.statusState.missingConfig] };
  }

  private buildUrl(relativePath: string, params?: Record<string, string>): string {
    const base = this.config.apiBaseUrl.replace(/\/+$/, '');
    const cleanPath = relativePath.startsWith('/') ? relativePath : `/${relativePath}`;
    const url = new URL(`${base}${cleanPath}`);
    if (params) {
      for (const [k, v] of Object.entries(params)) {
        if (v) url.searchParams.set(k, v);
      }
    }
    return url.toString();
  }

  private buildHeaders(): Record<string, string> {
    const headers: Record<string, string> = {
      Accept: 'application/json',
      Authorization: `Bearer ${this.config.apiKey}`,
    };
    if (this.config.partnerId) {
      headers['X-Partner-Id'] = this.config.partnerId;
    }
    return headers;
  }

  private async executeGet(url: string): Promise<Response> {
    const now = Date.now();
    if (now < this.rateLimitedUntilMs) {
      const waitSec = Math.ceil((this.rateLimitedUntilMs - now) / 1000);
      throw new PartnerRateLimitError(
        `${this.displayName} API rate limit active. Retry in ${waitSec}s.`,
      );
    }

    const sinceLast = now - this.lastRequestStartMs;
    if (this.minRequestIntervalMs > 0 && sinceLast < this.minRequestIntervalMs) {
      await new Promise((r) => setTimeout(r, this.minRequestIntervalMs - sinceLast));
    }
    this.lastRequestStartMs = Date.now();

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const response = await this.fetchImpl(url, {
        method: 'GET',
        headers: this.buildHeaders(),
        signal: controller.signal,
      });

      if (response.status === 429) {
        const retrySec = parseRetryAfterSeconds(response.headers.get('retry-after'));
        this.rateLimitedUntilMs = Date.now() + retrySec * 1000;
        throw new PartnerRateLimitError(
          `${this.displayName} API rate-limited (HTTP 429). Retry after ${retrySec}s.`,
        );
      }

      return response;
    } catch (err) {
      if (err instanceof PartnerRateLimitError) {
        throw err;
      }
      if (err instanceof Error && err.name === 'AbortError') {
        throw new Error(`${this.displayName} API request timed out after ${this.timeoutMs}ms.`);
      }
      throw new Error(
        `${this.displayName} API network error: ${err instanceof Error ? err.message : 'Request failed'}`,
      );
    } finally {
      clearTimeout(timer);
    }
  }

  async healthCheck(): Promise<ProviderStatusInfo> {
    const nowIso = new Date().toISOString();

    if (this.missingConfig.length > 0) {
      this.statusState = {
        provider: this.provider,
        name: this.displayName,
        status: 'not_connected',
        configured: false,
        message: `Not connected. Official partner API configuration missing: ${this.missingConfig.join(', ')}.`,
        missingConfig: [...this.missingConfig],
        lastCheckedAt: nowIso,
        lastSuccessfulCheckAt: this.statusState.lastSuccessfulCheckAt,
        lastError: null,
      };
      return this.getStatus();
    }

    try {
      const url = this.buildUrl(this.config.healthPath);
      const res = await this.executeGet(url);

      if (res.status === 401 || res.status === 403) {
        const msg = `${this.displayName} API rejected credentials (HTTP ${res.status}). Check partner key permissions.`;
        this.statusState = {
          ...this.statusState,
          status: 'not_connected',
          configured: true,
          message: msg,
          lastCheckedAt: nowIso,
          lastError: msg,
        };
        return this.getStatus();
      }

      if (!res.ok) {
        const msg = `${this.displayName} API health check failed (HTTP ${res.status}).`;
        this.statusState = {
          ...this.statusState,
          status: 'temporarily_unavailable',
          configured: true,
          message: msg,
          lastCheckedAt: nowIso,
          lastError: msg,
        };
        return this.getStatus();
      }

      this.statusState = {
        ...this.statusState,
        status: 'connected',
        configured: true,
        message: `Connected to authorized ${this.displayName} API.`,
        lastCheckedAt: nowIso,
        lastSuccessfulCheckAt: nowIso,
        lastError: null,
      };
      return this.getStatus();
    } catch (err) {
      const msg = err instanceof Error ? err.message : `${this.displayName} API unavailable.`;
      this.statusState = {
        ...this.statusState,
        status: 'temporarily_unavailable',
        configured: true,
        message: msg,
        lastCheckedAt: nowIso,
        lastError: msg,
      };
      return this.getStatus();
    }
  }

  async fetchShowListings(
    query: ShowQuery,
    normalizeRecord: (raw: unknown) => ShowListing | null,
  ): Promise<ProviderFetchResult> {
    const nowIso = new Date().toISOString();

    if (this.missingConfig.length > 0) {
      const status = await this.healthCheck();
      return {
        ok: false,
        listings: [],
        status,
        error: status.message,
      };
    }

    if (!query.cityId.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(query.targetDate)) {
      const errMsg = 'Invalid city or date query parameters.';
      return {
        ok: false,
        listings: [],
        status: this.getStatus(),
        error: errMsg,
      };
    }

    try {
      const url = this.buildUrl(this.config.showtimesPath, {
        city: query.cityId.trim(),
        date: query.targetDate,
        ...(query.movieTitle?.trim() ? { movie: query.movieTitle.trim() } : {}),
      });

      const res = await this.executeGet(url);

      if (res.status === 401 || res.status === 403) {
        const msg = `${this.displayName} API authorization failed (HTTP ${res.status}).`;
        this.statusState = {
          ...this.statusState,
          status: 'not_connected',
          message: msg,
          lastCheckedAt: nowIso,
          lastError: msg,
        };
        return { ok: false, listings: [], status: this.getStatus(), error: msg };
      }

      if (!res.ok) {
        const msg = `${this.displayName} API returned HTTP ${res.status}.`;
        this.statusState = {
          ...this.statusState,
          status: 'temporarily_unavailable',
          message: msg,
          lastCheckedAt: nowIso,
          lastError: msg,
        };
        return { ok: false, listings: [], status: this.getStatus(), error: msg };
      }

      let payload: unknown;
      try {
        payload = await res.json();
      } catch {
        const msg = `${this.displayName} API returned invalid JSON.`;
        this.statusState = {
          ...this.statusState,
          status: 'temporarily_unavailable',
          message: msg,
          lastCheckedAt: nowIso,
          lastError: msg,
        };
        return { ok: false, listings: [], status: this.getStatus(), error: msg };
      }

      const rawItems = extractRecordList(payload);
      if (!rawItems) {
        const msg = `${this.displayName} API returned an unexpected payload shape.`;
        this.statusState = {
          ...this.statusState,
          status: 'temporarily_unavailable',
          message: msg,
          lastCheckedAt: nowIso,
          lastError: msg,
        };
        return { ok: false, listings: [], status: this.getStatus(), error: msg };
      }

      const listings = rawItems
        .map(normalizeRecord)
        .filter((item): item is ShowListing => item !== null);

      this.statusState = {
        ...this.statusState,
        status: 'connected',
        configured: true,
        message: `Connected to authorized ${this.displayName} API.`,
        lastCheckedAt: nowIso,
        lastSuccessfulCheckAt: nowIso,
        lastError: null,
      };

      return {
        ok: true,
        listings,
        status: this.getStatus(),
        error: null,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : `${this.displayName} API request failed.`;
      this.statusState = {
        ...this.statusState,
        status: 'temporarily_unavailable',
        message: msg,
        lastCheckedAt: nowIso,
        lastError: msg,
      };
      return {
        ok: false,
        listings: [],
        status: this.getStatus(),
        error: msg,
      };
    }
  }
}

class PartnerRateLimitError extends Error {}

function extractRecordList(payload: unknown): unknown[] | null {
  if (Array.isArray(payload)) return payload;
  if (payload && typeof payload === 'object') {
    const obj = payload as Record<string, unknown>;
    if (Array.isArray(obj.shows)) return obj.shows;
    if (Array.isArray(obj.data)) return obj.data;
    if (Array.isArray(obj.listings)) return obj.listings;
  }
  return null;
}

/**
 * Normalizes a raw provider show record into FirstShow's ShowListing format.
 * Rejects incomplete items or unsafe booking URLs.
 */
export function normalizePartnerShowRecord(
  provider: BookingProvider,
  raw: unknown,
): ShowListing | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;

  const id = typeof r.id === 'string' && r.id.trim() ? r.id.trim() : null;
  const movieTitle =
    typeof r.movieTitle === 'string' && r.movieTitle.trim()
      ? r.movieTitle.trim()
      : typeof r.movie_title === 'string' && r.movie_title.trim()
        ? r.movie_title.trim()
        : null;
  const cityId =
    typeof r.cityId === 'string' && r.cityId.trim()
      ? r.cityId.trim()
      : typeof r.city === 'string' && r.city.trim()
        ? r.city.trim().toLowerCase()
        : null;
  const theatreId =
    typeof r.theatreId === 'string' && r.theatreId.trim()
      ? r.theatreId.trim()
      : typeof r.theatre_id === 'string' && r.theatre_id.trim()
        ? r.theatre_id.trim()
        : '';
  const theatreName =
    typeof r.theatreName === 'string' && r.theatreName.trim()
      ? r.theatreName.trim()
      : typeof r.theatre_name === 'string' && r.theatre_name.trim()
        ? r.theatre_name.trim()
        : null;
  const showDate =
    typeof r.showDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.showDate)
      ? r.showDate
      : typeof r.show_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.show_date)
        ? r.show_date
        : null;
  const showTime =
    typeof r.showTime === 'string' && /^\d{2}:\d{2}$/.test(r.showTime)
      ? r.showTime
      : typeof r.show_time === 'string' && /^\d{2}:\d{2}$/.test(r.show_time)
        ? r.show_time
        : null;
  const bookingUrl =
    typeof r.bookingUrl === 'string' && isSafeExternalBookingUrl(r.bookingUrl)
      ? r.bookingUrl
      : typeof r.booking_url === 'string' && isSafeExternalBookingUrl(r.booking_url)
        ? r.booking_url
        : null;

  if (!id || !movieTitle || !cityId || !theatreName || !showDate || !showTime || !bookingUrl) {
    return null;
  }

  const language =
    typeof r.language === 'string' && r.language.trim() ? r.language.trim() : 'Unspecified';
  const format = typeof r.format === 'string' && r.format.trim() ? r.format.trim() : '2D';
  const theatreArea =
    typeof r.theatreArea === 'string' && r.theatreArea.trim()
      ? r.theatreArea.trim()
      : typeof r.area === 'string' && r.area.trim()
        ? r.area.trim()
        : '';
  const displayTime =
    typeof r.displayTime === 'string' && r.displayTime.trim()
      ? r.displayTime.trim()
      : formatTime12h(showTime);
  const availabilityLabel =
    typeof r.availabilityLabel === 'string' && r.availabilityLabel.trim()
      ? r.availabilityLabel.trim()
      : 'Bookable';
  const priceRangeInr =
    typeof r.priceRangeInr === 'string' && r.priceRangeInr.trim()
      ? r.priceRangeInr.trim()
      : undefined;
  const movieId =
    typeof r.movieId === 'string' && r.movieId.trim() ? r.movieId.trim() : null;

  return {
    id,
    provider,
    movieId,
    movieTitle,
    cityId,
    theatreId: theatreId || theatreName.toLowerCase().replace(/\s+/g, '-'),
    theatreName,
    theatreArea,
    showDate,
    showTime,
    displayTime,
    timeWindow: getTimeWindowFromHour(showTime),
    language,
    format,
    ...(priceRangeInr ? { priceRangeInr } : {}),
    availabilityLabel,
    bookingUrl,
  };
}
