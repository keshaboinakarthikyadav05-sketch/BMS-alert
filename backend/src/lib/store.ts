import { INDIAN_CITIES } from '@firstshow/shared';
import type {
  Alert,
  AlertStatus,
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

export function buildDefaultUserSettings(
  user?: Partial<Pick<AuthUser, 'name' | 'email'>>,
): UserSettings {
  return {
    name: user?.name ?? '',
    email: user?.email ?? '',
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
  };
}

export interface AlertCheckOutcomePatch {
  status: AlertStatus;
  statusReason: string;
  lastCheckedAt: string;
  lastSuccessfulCheckAt?: string | null;
  lastError: string | null;
  matchedShows: ShowListing[];
  notifiedShowKeys: string[];
}

export interface MonitorRunStartInput {
  runKey: string;
  source: 'worker' | 'api';
  providersConnected: boolean;
  providerSnapshot: IntegrationStatus;
  startedAt: string;
}

export interface MonitorRunFinishInput {
  status: 'completed' | 'failed' | 'skipped';
  checkedCount: number;
  notificationsCreated: number;
  errorSummary: string | null;
  finishedAt: string;
}

export interface AppStore {
  init(): Promise<void>;
  ping(): Promise<boolean>;

  // Authentication
  registerUser(input: {
    email: string;
    password: string;
    passwordConfirm: string;
    name?: string;
  }): Promise<AuthResponse>;
  loginUser(input: { email: string; password: string }): Promise<AuthResponse>;
  verifyUserToken(token: string): Promise<AuthUser | null>;

  // User-scoped alerts (every call enforces userId ownership)
  listAlertsForUser(userId: string): Promise<Alert[]>;
  getAlertForUser(userId: string, alertId: string): Promise<Alert | null>;
  createAlertForUser(userId: string, input: CreateAlertInput): Promise<Alert>;
  updateAlertForUser(
    userId: string,
    alertId: string,
    patch: Partial<Alert>,
  ): Promise<Alert | null>;
  deleteAlertForUser(userId: string, alertId: string): Promise<boolean>;

  // User-scoped notifications
  listNotificationsForUser(userId: string): Promise<NotificationItem[]>;
  setNotificationReadForUser(
    userId: string,
    notificationId: string,
    read: boolean,
  ): Promise<boolean>;
  markAllNotificationsReadForUser(userId: string): Promise<void>;

  // User-scoped settings
  getSettingsForUser(userId: string): Promise<UserSettings>;
  upsertSettingsForUser(
    userId: string,
    settings: UserSettings,
  ): Promise<UserSettings>;

  // Server/worker monitoring methods
  listAlertsForMonitoring(filter?: {
    userId?: string;
    alertId?: string;
  }): Promise<Alert[]>;
  getSettingsMapForUsers(
    userIds: string[],
  ): Promise<Map<string, UserSettings>>;
  saveAlertCheckOutcome(
    alertId: string,
    patch: AlertCheckOutcomePatch,
  ): Promise<Alert | null>;
  createNotificationIdempotent(
    input: Omit<NotificationItem, 'id' | 'createdAt' | 'read'>,
  ): Promise<{ created: boolean; notification: NotificationItem | null }>;
  saveProviderStatuses(integration: IntegrationStatus): Promise<void>;
  getProviderStatuses(): Promise<Partial<Record<BookingProvider, ProviderStatusInfo>>>;
  startMonitorRun(input: MonitorRunStartInput): Promise<{ id: string } | null>;
  finishMonitorRun(runId: string, patch: MonitorRunFinishInput): Promise<void>;
  getLatestWorkerStatus(): Promise<MonitorStatusSummary>;
}
