import type {
  Alert,
  BookingProvider,
  IntegrationStatus,
  MonitorStatusSummary,
  NotificationItem,
} from '@firstshow/shared';
import {
  Bell,
  CheckCircle2,
  PlugZap,
  Plus,
  Radar,
  RefreshCw,
  Server,
  Settings,
} from 'lucide-react';
import { formatRelativeTime } from '../components/AlertCard';
import { EmptyState } from '../components/EmptyState';
import {
  ProviderConnectionBanner,
  ProviderHealthPill,
} from '../components/ProviderConnectionBanner';
import { StatusBadge } from '../components/StatusBadge';

interface DashboardViewProps {
  integration: IntegrationStatus;
  monitor: MonitorStatusSummary;
  alerts: Alert[];
  notifications: NotificationItem[];
  checking: boolean;
  testingProvider: BookingProvider | 'all' | null;
  onCreateAlert: () => void;
  onOpenMyAlerts: () => void;
  onOpenAlertDetails: (alertId: string) => void;
  onOpenNotifications: () => void;
  onOpenSettings: () => void;
  onRunCheck: () => void;
  onTestProvider: (provider?: BookingProvider) => void;
}

export function DashboardView({
  integration,
  monitor,
  alerts,
  notifications,
  checking,
  testingProvider,
  onCreateAlert,
  onOpenMyAlerts,
  onOpenAlertDetails,
  onOpenNotifications,
  onOpenSettings,
  onRunCheck,
  onTestProvider,
}: DashboardViewProps) {
  const activeAlertsCount = alerts.filter(
    (a) =>
      a.status === 'watching' ||
      a.status === 'show_found' ||
      a.status === 'notified',
  ).length;
  const showsFoundCount = alerts.reduce(
    (sum, a) => sum + a.matchedShows.length,
    0,
  );
  const unreadNotifCount = notifications.filter((n) => !n.read).length;
  const recentAlerts = alerts.slice(0, 3);
  const providerList = Object.values(integration.providers);

  return (
    <div className="space-y-6">
      <ProviderConnectionBanner
        integration={integration}
        onOpenSettings={onOpenSettings}
      />

      {/* Cinema Hero */}
      <section className="relative overflow-hidden rounded-3xl border border-white/10 bg-gradient-to-br from-[#231018] via-[#15131d] to-[#0f0f15] p-5 sm:p-7 shadow-2xl">
        <div
          className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-rose-600/20 blur-3xl"
          aria-hidden="true"
        />

        <div className="relative max-w-2xl">
          <div className="inline-flex items-center gap-2 rounded-full border border-rose-400/30 bg-rose-500/10 px-3 py-1 text-xs font-medium text-rose-200">
            BookMyShow &amp; District Alert Watch · India
          </div>

          <h1 className="mt-3.5 text-2xl font-bold tracking-tight text-[#f5f2eb] sm:text-3xl">
            Get notified when movie bookings open.
          </h1>
          <p className="mt-2.5 text-sm leading-relaxed text-zinc-300 sm:text-base">
            Configure your movie, city, theatre, and format preferences. When an
            authorized provider reports matching bookable shows, FirstShow alerts
            you with an official booking link so you can select seats and pay on
            BookMyShow or District.
          </p>

          <div className="mt-5 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={onCreateAlert}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-rose-600 px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-rose-950/50 transition hover:bg-rose-500"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Create an alert
            </button>

            <button
              type="button"
              disabled={checking || alerts.length === 0}
              onClick={onRunCheck}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 py-2.5 text-sm font-medium text-zinc-100 transition hover:bg-white/10 disabled:opacity-50"
            >
              <RefreshCw
                className={`h-4 w-4 ${checking ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              {checking ? 'Checking providers...' : 'Check alerts now'}
            </button>
          </div>
        </div>
      </section>

      {/* Summary Cards */}
      <section aria-label="Monitoring summary" className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <button
          type="button"
          onClick={onOpenMyAlerts}
          className="flex items-center justify-between rounded-2xl border border-white/10 bg-[#13131a] p-4 text-left transition hover:border-white/20"
        >
          <div>
            <p className="text-xs font-medium uppercase tracking-wider text-zinc-400">
              Active Alerts
            </p>
            <p className="mt-1 text-2xl font-bold text-[#f5f2eb]">{activeAlertsCount}</p>
            <p className="mt-0.5 text-xs text-zinc-400">{alerts.length} total saved</p>
          </div>
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-sky-500/15 text-sky-300">
            <Radar className="h-5 w-5" aria-hidden="true" />
          </div>
        </button>

        <button
          type="button"
          onClick={onOpenMyAlerts}
          className="flex items-center justify-between rounded-2xl border border-white/10 bg-[#13131a] p-4 text-left transition hover:border-white/20"
        >
          <div>
            <p className="text-xs font-medium uppercase tracking-wider text-zinc-400">
              Shows Found
            </p>
            <p className="mt-1 text-2xl font-bold text-[#f5f2eb]">{showsFoundCount}</p>
            <p className="mt-0.5 text-xs text-zinc-400">Confirmed by providers</p>
          </div>
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-300">
            <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
          </div>
        </button>

        <button
          type="button"
          onClick={onOpenNotifications}
          className="flex items-center justify-between rounded-2xl border border-white/10 bg-[#13131a] p-4 text-left transition hover:border-white/20"
        >
          <div>
            <p className="text-xs font-medium uppercase tracking-wider text-zinc-400">
              Notifications
            </p>
            <p className="mt-1 text-2xl font-bold text-[#f5f2eb]">{notifications.length}</p>
            <p className="mt-0.5 text-xs text-amber-300">
              {unreadNotifCount > 0 ? `${unreadNotifCount} unread` : 'All caught up'}
            </p>
          </div>
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-500/15 text-amber-300">
            <Bell className="h-5 w-5" aria-hidden="true" />
          </div>
        </button>
      </section>

      {/* Server Worker Monitoring Status */}
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#13131a] px-4 py-3 text-xs">
        <div className="flex items-center gap-2.5 text-zinc-300">
          <Server className="h-4 w-4 text-amber-400" aria-hidden="true" />
          <span>
            <strong className="font-semibold text-[#f5f2eb]">Background Worker:</strong>{' '}
            {integration.anyConnected
              ? `Monitoring runs on server (${monitor.workerLastStatus})`
              : 'Standby — waiting for connected provider API'}
          </span>
        </div>
        <span className="text-zinc-400">
          {monitor.workerLastRunAt
            ? `Last worker cycle: ${formatRelativeTime(monitor.workerLastRunAt)} (${monitor.workerLastCheckedCount} checked)`
            : 'No worker cycle recorded yet'}
        </span>
      </section>

      {/* Live Provider Status */}
      <section aria-labelledby="provider-status-heading" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 id="provider-status-heading" className="text-lg font-semibold text-[#f5f2eb]">
              Data Source Connections
            </h2>
            <p className="text-xs text-zinc-400">
              Providers show as Connected only after a real server-side API health check succeeds.
            </p>
          </div>
          <button
            type="button"
            disabled={testingProvider !== null}
            onClick={() => onTestProvider()}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 text-xs font-medium text-zinc-200 hover:bg-white/10 disabled:opacity-50"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${testingProvider ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            Verify connections
          </button>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {providerList.map((p) => (
            <div
              key={p.provider}
              className="rounded-2xl border border-white/10 bg-[#13131a] p-4 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-[#f5f2eb]">{p.name}</span>
                <ProviderHealthPill status={p.status} />
              </div>

              <p className="text-xs text-zinc-300 leading-relaxed">{p.message}</p>

              {p.missingConfig.length > 0 && (
                <p className="rounded-lg border border-white/10 bg-[#0b0b0f] px-2.5 py-2 text-[11px] font-mono text-zinc-400">
                  Missing server env: {p.missingConfig.join(', ')}
                </p>
              )}

              {p.lastError && (
                <p className="text-xs text-rose-200">Latest error: {p.lastError}</p>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-zinc-500">
                <span>
                  Last successful check:{' '}
                  {p.lastSuccessfulCheckAt
                    ? formatRelativeTime(p.lastSuccessfulCheckAt)
                    : 'Never'}
                </span>
                <button
                  type="button"
                  disabled={testingProvider !== null}
                  onClick={() => onTestProvider(p.provider)}
                  className="text-xs font-medium text-amber-300 hover:text-amber-200 disabled:opacity-50"
                >
                  {testingProvider === p.provider ? 'Checking...' : 'Check health'}
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Empty State or Recent Alerts */}
      {!integration.anyConnected && alerts.length === 0 ? (
        <EmptyState
          icon={<PlugZap className="h-5 w-5 text-amber-400" aria-hidden="true" />}
          title="Connect an authorized data source to start monitoring."
          description="FirstShow requires official BookMyShow or District partner API credentials configured in server environment variables. You can still prepare alerts in advance or review provider setup."
          action={
            <div className="flex flex-wrap justify-center gap-2.5">
              <button
                type="button"
                onClick={onOpenSettings}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-4 text-xs font-medium text-zinc-200 hover:bg-white/10"
              >
                <Settings className="h-3.5 w-3.5" aria-hidden="true" />
                Provider setup &amp; status
              </button>
              <button
                type="button"
                onClick={onCreateAlert}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-rose-600 px-4 text-xs font-semibold text-white hover:bg-rose-500"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Create an alert
              </button>
            </div>
          }
        />
      ) : recentAlerts.length > 0 ? (
        <section aria-labelledby="recent-alerts-heading" className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 id="recent-alerts-heading" className="text-lg font-semibold text-[#f5f2eb]">
              Saved Alerts
            </h2>
            <button
              type="button"
              onClick={onOpenMyAlerts}
              className="text-xs font-medium text-amber-300 hover:text-amber-200"
            >
              View all ({alerts.length}) →
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            {recentAlerts.map((alert) => (
              <button
                key={alert.id}
                type="button"
                onClick={() => onOpenAlertDetails(alert.id)}
                className="flex flex-col justify-between rounded-2xl border border-white/10 bg-[#13131a] p-4 text-left transition hover:border-white/25"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-semibold text-sm text-[#f5f2eb] line-clamp-1">
                      {alert.name}
                    </span>
                    <StatusBadge status={alert.status} />
                  </div>
                  <p className="mt-1.5 text-xs text-zinc-400">
                    {alert.theatreName} · {alert.cityName}
                  </p>
                </div>
                <p className="mt-3 text-[11px] text-zinc-500">
                  Checked {formatRelativeTime(alert.lastCheckedAt)}
                </p>
              </button>
            ))}
          </div>
        </section>
      ) : (
        <EmptyState
          icon={<Radar className="h-5 w-5" aria-hidden="true" />}
          title="No alerts created yet"
          description="Create an alert to define your movie, city, theatre, and format preferences."
          action={
            <button
              type="button"
              onClick={onCreateAlert}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-rose-600 px-4 text-xs font-semibold text-white hover:bg-rose-500"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Create an alert
            </button>
          }
        />
      )}
    </div>
  );
}
