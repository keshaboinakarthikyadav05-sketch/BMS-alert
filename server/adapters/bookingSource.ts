import type {
  BookingProvider,
  ProviderSelection,
  ProviderStatusInfo,
  ShowListing,
} from '../../shared/types.js';

export interface ShowQuery {
  cityId: string;
  targetDate: string;
  movieId?: string | null;
  movieTitle?: string;
}

export interface ProviderFetchResult {
  ok: boolean;
  listings: ShowListing[];
  status: ProviderStatusInfo;
  error: string | null;
}

/**
 * Modular interface for authorized ticketing service data sources.
 * Each adapter owns its provider credentials (server-side only), health check,
 * conservative HTTP handling, and response normalization.
 */
export interface BookingSourceAdapter {
  readonly provider: BookingProvider;
  readonly displayName: string;
  getStatus(): ProviderStatusInfo;
  healthCheck(): Promise<ProviderStatusInfo>;
  fetchShowListings(query: ShowQuery): Promise<ProviderFetchResult>;
}

export type AdapterRegistry = Record<BookingProvider, BookingSourceAdapter>;

export function getAdaptersForSelection(
  selection: ProviderSelection,
  registry: AdapterRegistry,
): BookingSourceAdapter[] {
  if (selection === 'both') {
    return [registry.bookmyshow, registry.district];
  }
  return [registry[selection]];
}
