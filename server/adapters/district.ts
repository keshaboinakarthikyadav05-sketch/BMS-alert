import type { ProviderStatusInfo } from '../../shared/types.js';
import type { PartnerProviderConfig } from '../config.js';
import type {
  BookingSourceAdapter,
  ProviderFetchResult,
  ShowQuery,
} from './bookingSource.js';
import {
  PartnerHttpClient,
  normalizePartnerShowRecord,
} from './partnerHttpClient.js';

export interface DistrictAdapterOptions {
  config: PartnerProviderConfig;
  timeoutMs: number;
  minRequestIntervalMs: number;
  fetchImpl?: typeof fetch;
}

/**
 * Authorized District partner API adapter.
 * Does not scrape District or invent undocumented endpoints.
 * Remains "Not connected" until official partner API URL, paths, and credentials are configured.
 */
export class DistrictPartnerAdapter implements BookingSourceAdapter {
  readonly provider = 'district' as const;
  readonly displayName = 'District';
  private readonly client: PartnerHttpClient;

  constructor(options: DistrictAdapterOptions) {
    this.client = new PartnerHttpClient({
      provider: this.provider,
      displayName: this.displayName,
      envPrefix: 'DISTRICT',
      config: options.config,
      timeoutMs: options.timeoutMs,
      minRequestIntervalMs: options.minRequestIntervalMs,
      fetchImpl: options.fetchImpl,
    });
  }

  getStatus(): ProviderStatusInfo {
    return this.client.getStatus();
  }

  healthCheck(): Promise<ProviderStatusInfo> {
    return this.client.healthCheck();
  }

  fetchShowListings(query: ShowQuery): Promise<ProviderFetchResult> {
    return this.client.fetchShowListings(query, (raw) =>
      normalizePartnerShowRecord(this.provider, raw),
    );
  }
}
