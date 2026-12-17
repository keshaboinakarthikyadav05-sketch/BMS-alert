import { useCallback, useState } from 'react';
import type { NotificationItem } from '@firstshow/shared';

export type BrowserPushPermission = NotificationPermission | 'unsupported';

function getCurrentPermission(): BrowserPushPermission {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

export function useBrowserNotifications() {
  const [permission, setPermission] = useState<BrowserPushPermission>(getCurrentPermission);

  const requestPermission = useCallback(async (): Promise<BrowserPushPermission> => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setPermission('unsupported');
      return 'unsupported';
    }
    const result = await Notification.requestPermission();
    setPermission(result);
    return result;
  }, []);

  const showNotificationPreview = useCallback((item: NotificationItem) => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    if (Notification.permission !== 'granted') return;

    const providerLabel = item.provider === 'bookmyshow' ? 'BookMyShow' : 'District';
    const title = `${item.movieTitle} tickets open on ${providerLabel}`;
    const body = `${item.theatreName} · ${item.showDate} · ${item.showtimes.slice(0, 3).join(', ')}`;

    try {
      new Notification(title, {
        body,
        icon: '/icons/icon-192.png',
        tag: item.dedupeKey,
      });
    } catch {
      // Ignore environments where direct Notification constructor is restricted
    }
  }, []);

  return {
    permission,
    requestPermission,
    showNotificationPreview,
  };
}
