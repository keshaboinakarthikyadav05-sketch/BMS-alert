import { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  Alert,
  AppBootstrapResponse,
  BookingProvider,
  CreateAlertInput,
  NotificationItem,
  UserSettings,
} from '@firstshow/shared';
import {
  AlertTriangle,
  Bell,
  Clapperboard,
  Home,
  ListChecks,
  LogOut,
  Plus,
  RefreshCw,
  Settings,
  X,
} from 'lucide-react';
import { ApiError, apiClient, getStoredAuthToken } from './api/client';
import { AuthScreen } from './components/AuthScreen';
import { ConfirmDialog } from './components/ConfirmDialog';
import { ProviderConnectionBanner } from './components/ProviderConnectionBanner';
import { useBrowserNotifications } from './hooks/useBrowserNotifications';
import { AlertDetailsView } from './views/AlertDetailsView';
import { CreateAlertView } from './views/CreateAlertView';
import { DashboardView } from './views/DashboardView';
import { MyAlertsView } from './views/MyAlertsView';
import { NotificationsView } from './views/NotificationsView';
import { SettingsView } from './views/SettingsView';

type ActiveRoute =
  | { name: 'home' }
  | { name: 'alerts' }
  | { name: 'notifications' }
  | { name: 'settings' }
  | { name: 'create'; editingAlertId?: string | null }
  | { name: 'details'; alertId: string };

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export function App() {
  const [authenticated, setAuthenticated] = useState<boolean>(() =>
    Boolean(getStoredAuthToken()),
  );
  const [authError, setAuthError] = useState<string | null>(null);
  const [data, setData] = useState<AppBootstrapResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(() =>
    Boolean(getStoredAuthToken()),
  );
  const [loadError, setLoadError] = useState<string | null>(null);

  const [route, setRoute] = useState<ActiveRoute>({ name: 'home' });
  const [checking, setChecking] = useState(false);
  const [testingProvider, setTestingProvider] = useState<
    BookingProvider | 'all' | null
  >(null);
  const [busyAlertId, setBusyAlertId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Alert | null>(null);
  const [toast, setToast] = useState<{
    kind: 'success' | 'info' | 'error';
    message: string;
  } | null>(null);
  const [installPrompt, setInstallPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);

  const {
    permission: pushPermission,
    requestPermission,
    showNotificationPreview,
  } = useBrowserNotifications();

  const showToast = useCallback(
    (kind: 'success' | 'info' | 'error', message: string) => {
      setToast({ kind, message });
    },
    [],
  );

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 5000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    const handler = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  const loadBootstrap = useCallback(async () => {
    if (!getStoredAuthToken()) {
      setAuthenticated(false);
      setData(null);
      setLoading(false);
      return;
    }

    setLoading(true);
    setLoadError(null);
    setAuthError(null);
    try {
      const payload = await apiClient.bootstrap();
      setData(payload);
      setAuthenticated(true);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setAuthenticated(false);
        setData(null);
        setAuthError(err.message);
      } else {
        setLoadError(
          err instanceof Error ? err.message : 'Unable to load FirstShow data.',
        );
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (authenticated) {
      void loadBootstrap();
    }
  }, [authenticated, loadBootstrap]);

  const handleSignOut = useCallback(() => {
    apiClient.signOut();
    setAuthenticated(false);
    setData(null);
    setRoute({ name: 'home' });
    setAuthError(null);
  }, []);

  const handleNewNotifications = useCallback(
    (items: NotificationItem[], pushAlertIds?: Set<string>) => {
      if (items.length === 0) return;
      setData((prev) => {
        if (!prev) return prev;
        const existingIds = new Set(prev.notifications.map((n) => n.id));
        const fresh = items.filter((n) => !existingIds.has(n.id));
        if (fresh.length === 0) return prev;
        return {
          ...prev,
          notifications: [...fresh, ...prev.notifications],
        };
      });

      for (const item of items) {
        if (!pushAlertIds || pushAlertIds.has(item.alertId)) {
          showNotificationPreview(item);
        }
      }
    },
    [showNotificationPreview],
  );

  const handleTestProvider = useCallback(
    async (provider?: BookingProvider) => {
      setTestingProvider(provider ?? 'all');
      try {
        const res = await apiClient.checkProviderHealth(provider);
        setData((prev) =>
          prev ? { ...prev, integration: res.integration } : prev,
        );
        if (res.integration.anyConnected) {
          showToast('success', 'Provider health check completed.');
        } else {
          showToast(
            'info',
            'Provider check completed — no authorized data sources are connected.',
          );
        }
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          handleSignOut();
          return;
        }
        showToast(
          'error',
          err instanceof Error ? err.message : 'Provider health check failed.',
        );
      } finally {
        setTestingProvider(null);
      }
    },
    [handleSignOut, showToast],
  );

  const handleRunCheck = useCallback(
    async (alertId?: string) => {
      setChecking(true);
      try {
        const result = await apiClient.checkAlerts(alertId);
        setData((prev) =>
          prev
            ? {
                ...prev,
                alerts: result.alerts,
                integration: result.integration,
              }
            : prev,
        );
        const pushEnabledIds = new Set(
          result.alerts.filter((a) => a.channels.push).map((a) => a.id),
        );
        handleNewNotifications(result.newNotifications, pushEnabledIds);

        if (result.newNotifications.length > 0) {
          showToast(
            'success',
            `Confirmed matching shows! Created ${result.newNotifications.length} alert notification(s).`,
          );
        } else if (!result.integration.anyConnected) {
          showToast(
            'error',
            'Check could not fetch live listings because no authorized provider is connected.',
          );
        } else {
          showToast(
            'info',
            `Checked ${result.checkedCount} active alert(s) — no new matching shows.`,
          );
        }
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          handleSignOut();
          return;
        }
        showToast(
          'error',
          err instanceof Error ? err.message : 'Provider check failed.',
        );
      } finally {
        setChecking(false);
      }
    },
    [handleNewNotifications, handleSignOut, showToast],
  );

  async function handleCreateOrUpdateAlert(
    input: CreateAlertInput,
    editingAlertId?: string,
  ) {
    if (editingAlertId) {
      const res = await apiClient.updateAlert(editingAlertId, input);
      setData((prev) =>
        prev
          ? {
              ...prev,
              integration: res.integration,
              alerts: prev.alerts.map((a) =>
                a.id === editingAlertId ? res.alert : a,
              ),
            }
          : prev,
      );
      handleNewNotifications(
        res.newNotifications,
        res.alert.channels.push ? new Set([res.alert.id]) : new Set(),
      );
      showToast('success', `Updated “${res.alert.name}”.`);
      setRoute({ name: 'details', alertId: res.alert.id });
    } else {
      const res = await apiClient.createAlert(input);
      setData((prev) =>
        prev
          ? {
              ...prev,
              integration: res.integration,
              alerts: [res.alert, ...prev.alerts],
            }
          : prev,
      );
      handleNewNotifications(
        res.newNotifications,
        res.alert.channels.push ? new Set([res.alert.id]) : new Set(),
      );
      showToast('success', `Saved alert “${res.alert.name}”.`);
      setRoute({ name: 'details', alertId: res.alert.id });
    }
  }

  async function handleTogglePause(alert: Alert) {
    const nextStatus = alert.status === 'paused' ? 'watching' : 'paused';
    setBusyAlertId(alert.id);
    try {
      const res = await apiClient.updateAlert(alert.id, { status: nextStatus });
      setData((prev) =>
        prev
          ? {
              ...prev,
              integration: res.integration,
              alerts: prev.alerts.map((a) =>
                a.id === alert.id ? res.alert : a,
              ),
            }
          : prev,
      );
      handleNewNotifications(
        res.newNotifications,
        res.alert.channels.push ? new Set([res.alert.id]) : new Set(),
      );
      showToast(
        'info',
        nextStatus === 'paused'
          ? `Paused “${alert.name}”.`
          : `Resumed “${alert.name}”.`,
      );
    } catch (err) {
      showToast(
        'error',
        err instanceof Error ? err.message : 'Unable to update alert.',
      );
    } finally {
      setBusyAlertId(null);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setBusyAlertId(target.id);
    try {
      await apiClient.deleteAlert(target.id);
      setData((prev) =>
        prev
          ? {
              ...prev,
              alerts: prev.alerts.filter((a) => a.id !== target.id),
            }
          : prev,
      );
      setDeleteTarget(null);
      if (route.name === 'details' && route.alertId === target.id) {
        setRoute({ name: 'alerts' });
      }
      showToast('info', `Deleted “${target.name}”.`);
    } catch (err) {
      showToast(
        'error',
        err instanceof Error ? err.message : 'Failed to delete alert.',
      );
    } finally {
      setBusyAlertId(null);
    }
  }

  async function handleToggleRead(id: string, read: boolean) {
    try {
      const res = await apiClient.setNotificationRead(id, read);
      setData((prev) =>
        prev ? { ...prev, notifications: res.notifications } : prev,
      );
    } catch (err) {
      showToast(
        'error',
        err instanceof Error ? err.message : 'Failed to update notification.',
      );
    }
  }

  async function handleMarkAllRead() {
    try {
      const res = await apiClient.markAllNotificationsRead();
      setData((prev) =>
        prev ? { ...prev, notifications: res.notifications } : prev,
      );
      showToast('info', 'All notifications marked as read.');
    } catch (err) {
      showToast(
        'error',
        err instanceof Error
          ? err.message
          : 'Failed to mark notifications read.',
      );
    }
  }

  async function handleSaveSettings(next: UserSettings) {
    const res = await apiClient.updateSettings(next);
    setData((prev) => (prev ? { ...prev, settings: res.settings } : prev));
    showToast('success', 'Preferences saved.');
  }

  async function handleInstallPwa() {
    if (!installPrompt) return;
    await installPrompt.prompt();
    await installPrompt.userChoice;
    setInstallPrompt(null);
  }

  const unreadCount = useMemo(
    () => data?.notifications.filter((n) => !n.read).length ?? 0,
    [data?.notifications],
  );

  const navItems = [
    { id: 'home' as const, label: 'Home', Icon: Home },
    { id: 'alerts' as const, label: 'My Alerts', Icon: ListChecks },
    {
      id: 'notifications' as const,
      label: 'Notifications',
      Icon: Bell,
      badge: unreadCount,
    },
    { id: 'settings' as const, label: 'Settings', Icon: Settings },
  ];

  const activeNavKey =
    route.name === 'details' || route.name === 'create' ? 'alerts' : route.name;

  if (!authenticated) {
    return (
      <AuthScreen
        initialError={authError}
        onAuthenticated={() => {
          setAuthenticated(true);
          void loadBootstrap();
        }}
      />
    );
  }

  if (loading) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-3 bg-[#0b0b0f] p-6 text-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-rose-500/30 bg-rose-500/10 text-rose-400">
          <RefreshCw className="h-6 w-6 animate-spin" aria-hidden="true" />
        </div>
        <p className="text-sm font-medium text-[#f5f2eb]">Loading FirstShow...</p>
        <p className="text-xs text-zinc-400">
          Checking provider status &amp; saved alerts
        </p>
      </div>
    );
  }

  if (loadError || !data) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-[#0b0b0f] p-6 text-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-rose-500/30 bg-rose-500/15 text-rose-300">
          <AlertTriangle className="h-6 w-6" aria-hidden="true" />
        </div>
        <div className="max-w-sm space-y-1">
          <h1 className="text-lg font-semibold text-[#f5f2eb]">
            Could not connect to FirstShow API
          </h1>
          <p className="text-xs text-zinc-400">{loadError ?? 'Unknown error'}</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadBootstrap()}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-rose-600 px-5 text-xs font-semibold text-white hover:bg-rose-500"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            Retry
          </button>
          <button
            type="button"
            onClick={handleSignOut}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 text-xs font-medium text-zinc-200 hover:bg-white/10"
          >
            Sign out
          </button>
        </div>
      </div>
    );
  }

  const editingAlert =
    route.name === 'create' && route.editingAlertId
      ? data.alerts.find((a) => a.id === route.editingAlertId) ?? null
      : null;

  const detailAlert =
    route.name === 'details'
      ? data.alerts.find((a) => a.id === route.alertId) ?? null
      : null;

  return (
    <div className="min-h-dvh bg-[#0b0b0f] text-[#f5f2eb] md:flex">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex md:w-64 md:shrink-0 md:flex-col md:border-r md:border-white/10 md:bg-[#0f0f15] md:p-5">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-rose-600 to-amber-500 text-white shadow">
            <Clapperboard className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <span className="block text-base font-bold tracking-tight text-[#f5f2eb]">
              FirstShow
            </span>
            <span className="block text-[11px] text-zinc-400">
              India Movie Alerts
            </span>
          </div>
        </div>

        <div className="mt-4">
          <ProviderConnectionBanner integration={data.integration} compact />
        </div>

        <button
          type="button"
          onClick={() => setRoute({ name: 'create' })}
          className="mt-5 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-rose-600 px-4 text-sm font-semibold text-white shadow-lg shadow-rose-950/40 transition hover:bg-rose-500"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Create an alert
        </button>

        <nav aria-label="Primary navigation" className="mt-6 flex-1 space-y-1">
          {navItems.map(({ id, label, Icon, badge }) => {
            const active = activeNavKey === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setRoute({ name: id } as ActiveRoute)}
                aria-current={active ? 'page' : undefined}
                className={`flex min-h-[44px] w-full items-center justify-between rounded-xl px-3.5 text-sm font-medium transition ${
                  active
                    ? 'bg-white/10 text-white'
                    : 'text-zinc-400 hover:bg-white/5 hover:text-zinc-100'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon
                    className={`h-4 w-4 ${active ? 'text-rose-400' : 'text-zinc-400'}`}
                    aria-hidden="true"
                  />
                  {label}
                </span>
                {badge !== undefined && badge > 0 && (
                  <span className="rounded-full bg-amber-500 px-2 py-0.5 text-[11px] font-bold text-black">
                    {badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="mt-auto space-y-3">
          <div className="rounded-2xl border border-white/10 bg-[#13131a] p-3.5 text-xs text-zinc-400">
            <p className="font-medium text-zinc-200">External Checkout</p>
            <p className="mt-1 leading-relaxed">
              Seat selection and payment always happen directly on BookMyShow or
              District.
            </p>
          </div>

          <div className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#13131a] px-3 py-2 text-xs">
            <span className="truncate text-zinc-300">{data.user.email}</span>
            <button
              type="button"
              onClick={handleSignOut}
              aria-label="Sign out"
              title="Sign out"
              className="rounded-lg p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile Top Bar */}
        <header className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-white/10 bg-[#0b0b0f]/90 px-4 py-3 backdrop-blur-md md:hidden">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-rose-600 to-amber-500 text-white">
              <Clapperboard className="h-4 w-4" aria-hidden="true" />
            </div>
            <span className="text-sm font-bold tracking-tight">FirstShow</span>
            <ProviderConnectionBanner integration={data.integration} compact />
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setRoute({ name: 'create' })}
              className="inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-rose-600 px-3 text-xs font-semibold text-white hover:bg-rose-500"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Alert
            </button>
          </div>
        </header>

        {/* Toast Feedback */}
        {toast && (
          <div className="px-4 pt-4 sm:px-6 lg:px-8">
            <div
              role="status"
              className={`mx-auto flex max-w-5xl items-center justify-between gap-3 rounded-xl border px-4 py-2.5 text-xs font-medium ${
                toast.kind === 'error'
                  ? 'border-rose-500/40 bg-rose-500/15 text-rose-100'
                  : toast.kind === 'success'
                    ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-100'
                    : 'border-amber-400/35 bg-amber-500/15 text-amber-100'
              }`}
            >
              <span>{toast.message}</span>
              <button
                type="button"
                onClick={() => setToast(null)}
                aria-label="Dismiss notification"
                className="rounded p-1 hover:bg-white/10"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        )}

        <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-5 pb-24 sm:px-6 lg:px-8 md:pb-8">
          {route.name === 'home' && (
            <DashboardView
              integration={data.integration}
              monitor={data.monitor}
              alerts={data.alerts}
              notifications={data.notifications}
              checking={checking}
              testingProvider={testingProvider}
              onCreateAlert={() => setRoute({ name: 'create' })}
              onOpenMyAlerts={() => setRoute({ name: 'alerts' })}
              onOpenAlertDetails={(alertId) =>
                setRoute({ name: 'details', alertId })
              }
              onOpenNotifications={() => setRoute({ name: 'notifications' })}
              onOpenSettings={() => setRoute({ name: 'settings' })}
              onRunCheck={() => void handleRunCheck()}
              onTestProvider={(provider) => void handleTestProvider(provider)}
            />
          )}

          {route.name === 'create' && (
            <CreateAlertView
              integration={data.integration}
              cities={data.cities}
              theatres={data.theatres}
              settings={data.settings}
              editingAlert={editingAlert}
              pushPermission={pushPermission}
              onRequestPushPermission={requestPermission}
              onCancel={() =>
                setRoute(
                  editingAlert
                    ? { name: 'details', alertId: editingAlert.id }
                    : { name: 'alerts' },
                )
              }
              onSubmit={handleCreateOrUpdateAlert}
            />
          )}

          {route.name === 'alerts' && (
            <MyAlertsView
              alerts={data.alerts}
              checking={checking}
              busyAlertId={busyAlertId}
              onCreateAlert={() => setRoute({ name: 'create' })}
              onRunCheck={() => void handleRunCheck()}
              onViewDetails={(alertId) =>
                setRoute({ name: 'details', alertId })
              }
              onEdit={(alertId) =>
                setRoute({ name: 'create', editingAlertId: alertId })
              }
              onTogglePause={(alert) => void handleTogglePause(alert)}
              onDelete={(alert) => setDeleteTarget(alert)}
            />
          )}

          {route.name === 'details' && detailAlert && (
            <AlertDetailsView
              alert={detailAlert}
              integration={data.integration}
              notifications={data.notifications}
              checking={checking}
              busy={busyAlertId === detailAlert.id}
              onBack={() => setRoute({ name: 'alerts' })}
              onEdit={(alertId) =>
                setRoute({ name: 'create', editingAlertId: alertId })
              }
              onTogglePause={(alert) => void handleTogglePause(alert)}
              onDelete={(alert) => setDeleteTarget(alert)}
              onCheckSingle={(alertId) => void handleRunCheck(alertId)}
              onOpenSettings={() => setRoute({ name: 'settings' })}
            />
          )}

          {route.name === 'details' && !detailAlert && (
            <div className="rounded-2xl border border-white/10 bg-[#13131a] p-6 text-center space-y-3">
              <p className="text-sm font-medium text-zinc-200">
                Alert not found.
              </p>
              <button
                type="button"
                onClick={() => setRoute({ name: 'alerts' })}
                className="min-h-[38px] rounded-xl bg-rose-600 px-4 text-xs font-semibold text-white"
              >
                Go to My Alerts
              </button>
            </div>
          )}

          {route.name === 'notifications' && (
            <NotificationsView
              notifications={data.notifications}
              onToggleRead={(id, read) => void handleToggleRead(id, read)}
              onMarkAllRead={() => void handleMarkAllRead()}
              onOpenAlert={(alertId) =>
                setRoute({ name: 'details', alertId })
              }
            />
          )}

          {route.name === 'settings' && (
            <SettingsView
              user={data.user}
              settings={data.settings}
              cities={data.cities}
              integration={data.integration}
              monitor={data.monitor}
              pushPermission={pushPermission}
              canInstallPwa={Boolean(installPrompt)}
              testingProvider={testingProvider}
              onInstallPwa={() => void handleInstallPwa()}
              onRequestPushPermission={requestPermission}
              onSaveSettings={handleSaveSettings}
              onTestProvider={(provider) => void handleTestProvider(provider)}
              onSignOut={handleSignOut}
            />
          )}
        </main>
      </div>

      {/* Mobile Persistent Bottom Navigation */}
      <nav
        aria-label="Mobile navigation"
        className="fixed bottom-0 left-0 right-0 z-40 grid grid-cols-4 border-t border-white/10 bg-[#0f0f15]/95 backdrop-blur-md md:hidden"
      >
        {navItems.map(({ id, label, Icon, badge }) => {
          const active = activeNavKey === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setRoute({ name: id } as ActiveRoute)}
              aria-current={active ? 'page' : undefined}
              className={`relative flex min-h-[60px] flex-col items-center justify-center gap-1 px-1 py-2 text-[11px] font-medium transition ${
                active
                  ? 'text-rose-400'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <div className="relative">
                <Icon className="h-5 w-5" aria-hidden="true" />
                {badge !== undefined && badge > 0 && (
                  <span className="absolute -right-2 -top-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-amber-500 px-1 text-[10px] font-bold text-black">
                    {badge}
                  </span>
                )}
              </div>
              <span>{label}</span>
            </button>
          );
        })}
      </nav>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete this alert?"
        description={
          deleteTarget
            ? `“${deleteTarget.name}” will stop watching for ${deleteTarget.movieTitle} shows.`
            : ''
        }
        confirmLabel="Delete alert"
        danger
        busy={Boolean(deleteTarget && busyAlertId === deleteTarget.id)}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
