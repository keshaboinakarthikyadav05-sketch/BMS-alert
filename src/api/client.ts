import type {
  Alert,
  AppBootstrapResponse,
  BookingProvider,
  CreateAlertInput,
  IntegrationStatus,
  NotificationItem,
  UserSettings,
} from '@shared/types';

const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? '').trim().replace(/\/+$/, '');

function apiUrl(path: string): string {
  return `${API_BASE}${path}`;
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(apiUrl(path), {
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
    ...init,
  });

  if (!response.ok) {
    let message = `Request failed (${response.status})`;
    try {
      const errBody = (await response.json()) as { error?: string };
      if (errBody.error) message = errBody.error;
    } catch {
      // ignore non-json error body
    }
    throw new Error(message);
  }

  return (await response.json()) as T;
}

export const apiClient = {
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
