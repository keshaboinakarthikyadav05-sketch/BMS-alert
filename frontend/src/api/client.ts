import type {
  Alert,
  AppBootstrapResponse,
  AuthResponse,
  AuthUser,
  BookingProvider,
  CreateAlertInput,
  IntegrationStatus,
  NotificationItem,
  UserSettings,
} from '@firstshow/shared';

const TOKEN_STORAGE_KEY = 'firstshow_auth_token';
const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? '')
  .trim()
  .replace(/\/+$/, '');

function apiUrl(path: string): string {
  return `${API_BASE}${path}`;
}

export class ApiError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export function getStoredAuthToken(): string | null {
  try {
    return window.localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setStoredAuthToken(token: string | null): void {
  try {
    if (token) {
      window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
    } else {
      window.localStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors in restricted contexts
  }
}

async function requestJson<T>(
  path: string,
  init?: RequestInit & { skipAuth?: boolean },
): Promise<T> {
  const token = init?.skipAuth ? null : getStoredAuthToken();
  const response = await fetch(apiUrl(path), {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init?.headers ?? {}),
    },
  });

  if (!response.ok) {
    let message = `Request failed (${response.status})`;
    try {
      const errBody = (await response.json()) as { error?: string };
      if (errBody.error) message = errBody.error;
    } catch {
      // ignore non-json error body
    }
    if (response.status === 401 && !init?.skipAuth) {
      setStoredAuthToken(null);
    }
    throw new ApiError(message, response.status);
  }

  return (await response.json()) as T;
}

export const apiClient = {
  async register(input: {
    email: string;
    password: string;
    passwordConfirm: string;
    name?: string;
  }): Promise<AuthResponse> {
    const res = await requestJson<AuthResponse>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(input),
      skipAuth: true,
    });
    setStoredAuthToken(res.token);
    return res;
  },

  async login(input: { email: string; password: string }): Promise<AuthResponse> {
    const res = await requestJson<AuthResponse>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(input),
      skipAuth: true,
    });
    setStoredAuthToken(res.token);
    return res;
  },

  signOut(): void {
    setStoredAuthToken(null);
  },

  me(): Promise<{ user: AuthUser }> {
    return requestJson<{ user: AuthUser }>('/api/auth/me');
  },

  bootstrap(): Promise<AppBootstrapResponse> {
    return requestJson<AppBootstrapResponse>('/api/bootstrap');
  },

  checkProviderHealth(provider?: BookingProvider): Promise<{
    integration: IntegrationStatus;
  }> {
    return requestJson('/api/providers/health', {
      method: 'POST',
      body: JSON.stringify(provider ? { provider } : {}),
    });
  },

  createAlert(input: CreateAlertInput): Promise<{
    alert: Alert;
    newNotifications: NotificationItem[];
    integration: IntegrationStatus;
  }> {
    return requestJson('/api/alerts', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  updateAlert(
    id: string,
    patch: Partial<CreateAlertInput> & { status?: 'watching' | 'paused' },
  ): Promise<{
    alert: Alert;
    newNotifications: NotificationItem[];
    integration: IntegrationStatus;
  }> {
    return requestJson(`/api/alerts/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
  },

  deleteAlert(id: string): Promise<{ ok: boolean }> {
    return requestJson(`/api/alerts/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  },

  checkAlerts(alertId?: string): Promise<{
    checkedCount: number;
    skippedCount: number;
    newNotifications: NotificationItem[];
    alerts: Alert[];
    integration: IntegrationStatus;
  }> {
    return requestJson('/api/alerts/check', {
      method: 'POST',
      body: JSON.stringify(alertId ? { alertId } : {}),
    });
  },

  setNotificationRead(
    id: string,
    read: boolean,
  ): Promise<{ notifications: NotificationItem[] }> {
    return requestJson(`/api/notifications/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ read }),
    });
  },

  markAllNotificationsRead(): Promise<{ notifications: NotificationItem[] }> {
    return requestJson('/api/notifications/mark-all-read', {
      method: 'POST',
    });
  },

  updateSettings(settings: UserSettings): Promise<{ settings: UserSettings }> {
    return requestJson('/api/settings', {
      method: 'PUT',
      body: JSON.stringify(settings),
    });
  },
};
