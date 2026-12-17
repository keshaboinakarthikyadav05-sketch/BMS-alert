export type BookingProvider = 'bookmyshow' | 'district';
export type ProviderSelection = BookingProvider | 'both';

export type ShowtimeWindow = 'any' | 'morning' | 'afternoon' | 'evening' | 'night';
export type DatePreferenceType = 'premiere' | 'opening_day' | 'custom';

export type AlertStatus =
  | 'watching'
  | 'show_found'
  | 'notified'
  | 'paused'
  | 'expired'
  | 'needs_attention';

export type ProviderHealthStatus =
  | 'connected'
  | 'not_connected'
  | 'temporarily_unavailable';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  verified: boolean;
  createdAt: string;
}

export interface AuthResponse {
  token: string;
  user: AuthUser;
}

export interface City {
  id: string;
  name: string;
  state: string;
}

export interface Theatre {
  id: string;
  name: string;
  cityId: string;
  area: string;
  formats: string[];
}

export interface ShowListing {
  id: string;
  provider: BookingProvider;
  movieId: string | null;
  movieTitle: string;
  cityId: string;
  theatreId: string;
  theatreName: string;
  theatreArea: string;
  showDate: string; // YYYY-MM-DD
  showTime: string; // HH:mm 24h
  displayTime: string; // e.g. 07:30 PM
  timeWindow: Exclude<ShowtimeWindow, 'any'>;
  language: string;
  format: string;
  priceRangeInr?: string;
  availabilityLabel: string;
  bookingUrl: string;
}

export interface AlertChannels {
  email: boolean;
  emailAddress: string;
  push: boolean;
  telegramConnected: boolean;
}

export interface Alert {
  id: string;
  userId: string;
  name: string;
  movieId: string | null;
  movieTitle: string;
  providerSelection: ProviderSelection;
  cityId: string;
  cityName: string;
  theatreId: string | null; // null = Any theatre in city
  theatreName: string;
  dateType: DatePreferenceType;
  targetDate: string; // YYYY-MM-DD
  timeWindow: ShowtimeWindow;
  languages: string[];
  formats: string[];
  channels: AlertChannels;
  status: AlertStatus;
  statusReason?: string;
  lastCheckedAt: string | null;
  lastSuccessfulCheckAt?: string | null;
  lastError?: string | null;
  createdAt: string;
  updatedAt: string;
  matchedShows: ShowListing[];
  notifiedShowKeys: string[];
}

export interface CreateAlertInput {
  name?: string;
  movieId?: string | null;
  movieTitle: string;
  providerSelection: ProviderSelection;
  cityId: string;
  theatreId: string | null;
  dateType: DatePreferenceType;
  targetDate: string;
  timeWindow: ShowtimeWindow;
  languages: string[];
  formats: string[];
  channels: {
    email: boolean;
    emailAddress: string;
    push: boolean;
  };
}

export interface NotificationItem {
  id: string;
  userId: string;
  alertId: string;
  alertName: string;
  movieTitle: string;
  provider: BookingProvider;
  cityName: string;
  theatreName: string;
  showDate: string;
  showtimes: string[];
  formats: string[];
  languages: string[];
  bookingUrl: string;
  dedupeKey: string;
  showKeys: string[];
  channelsDelivered: Array<'in_app' | 'email' | 'push'>;
  read: boolean;
  createdAt: string;
}

export interface UserSettings {
  name: string;
  email: string;
  preferredCityId: string;
  defaultChannels: {
    email: boolean;
    push: boolean;
  };
  quietHours: {
    enabled: boolean;
    start: string; // HH:mm
    end: string; // HH:mm
  };
  autoCheckEnabled: boolean;
}

export interface ProviderStatusInfo {
  provider: BookingProvider;
  name: string;
  status: ProviderHealthStatus;
  configured: boolean;
  message: string;
  missingConfig: string[];
  lastCheckedAt: string | null;
  lastSuccessfulCheckAt: string | null;
  lastError: string | null;
}

export interface IntegrationStatus {
  anyConnected: boolean;
  providers: Record<BookingProvider, ProviderStatusInfo>;
}

export interface MonitorStatusSummary {
  workerLastRunAt: string | null;
  workerLastStatus: 'idle' | 'running' | 'completed' | 'failed' | 'skipped';
  workerLastCheckedCount: number;
  workerLastError: string | null;
}

export interface AppBootstrapResponse {
  user: AuthUser;
  integration: IntegrationStatus;
  monitor: MonitorStatusSummary;
  cities: City[];
  theatres: Theatre[];
  alerts: Alert[];
  notifications: NotificationItem[];
  settings: UserSettings;
}
