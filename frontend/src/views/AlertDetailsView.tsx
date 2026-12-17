import type { Alert, IntegrationStatus, NotificationItem } from '@firstshow/shared';
import {
  AlertTriangle,
  ArrowLeft,
  BellRing,
  Clock,
  ExternalLink,
  Info,
  Pause,
  Pencil,
  Play,
  RefreshCw,
  Ticket,
  Trash2,
} from 'lucide-react';
import { formatDisplayDate, formatRelativeTime } from '../components/AlertCard';
import { EmptyState } from '../components/EmptyState';
import { MoviePoster } from '../components/MoviePoster';
import { ProviderConnectionBanner } from '../components/ProviderConnectionBanner';
import { ProviderBadge, StatusBadge } from '../components/StatusBadge';

interface AlertDetailsViewProps {
  alert: Alert;
  integration: IntegrationStatus;
  notifications: NotificationItem[];
  checking: boolean;
  busy: boolean;
  onBack: () => void;
  onEdit: (alertId: string) => void;
  onTogglePause: (alert: Alert) => void;
  onDelete: (alert: Alert) => void;
  onCheckSingle: (alertId: string) => void;
  onOpenSettings: () => void;
}

export function AlertDetailsView({
  alert,
  integration,
  notifications,
  checking,
  busy,
  onBack,
  onEdit,
  onTogglePause,
  onDelete,
  onCheckSingle,
  onOpenSettings,
}: AlertDetailsViewProps) {
  const alertNotifications = notifications.filter((n) => n.alertId === alert.id);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 text-xs font-medium text-zinc-200 hover:bg-white/10"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Back to My Alerts
        </button>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => onEdit(alert.id)}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 text-xs font-medium text-zinc-200 hover:bg-white/10 disabled:opacity-50"
          >
            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
            Edit
          </button>
          {alert.status !== 'expired' && (
            <button
              type="button"
              disabled={busy}
              onClick={() => onTogglePause(alert)}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 text-xs font-medium text-zinc-200 hover:bg-white/10 disabled:opacity-50"
            >
              {alert.status === 'paused' ? (
                <>
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  Resume
                </>
              ) : (
                <>
                  <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                  Pause
                </>
              )}
            </button>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={() => onDelete(alert)}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-rose-500/35 bg-rose-500/10 px-3 text-xs font-medium text-rose-200 hover:bg-rose-500/20 disabled:opacity-50"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            Delete
          </button>
        </div>
      </div>

      <ProviderConnectionBanner
        integration={integration}
        onOpenSettings={onOpenSettings}
      />

      <section className="rounded-2xl border border-white/10 bg-[#13131a] p-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
          <MoviePoster title={alert.movieTitle} size="md" />

          <div className="min-w-0 flex-1 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h1 className="text-xl font-bold text-[#f5f2eb]">{alert.name}</h1>
                <p className="text-sm text-zinc-400">{alert.movieTitle}</p>
              </div>
              <StatusBadge status={alert.status} />
            </div>

            <dl className="grid grid-cols-1 gap-3 border-t border-white/10 pt-3 text-xs sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <dt className="text-zinc-400">Booking service</dt>
                <dd className="mt-1">
                  <ProviderBadge provider={alert.providerSelection} />
                </dd>
              </div>
              <div>
                <dt className="text-zinc-400">City &amp; Theatre</dt>
                <dd className="mt-1 font-medium text-[#f5f2eb]">
                  {alert.theatreName} ({alert.cityName})
                </dd>
              </div>
              <div>
                <dt className="text-zinc-400">Show date &amp; time</dt>
                <dd className="mt-1 font-medium text-[#f5f2eb]">
                  {formatDisplayDate(alert.targetDate)} ·{' '}
                  <span className="capitalize">
                    {alert.timeWindow === 'any' ? 'Any time' : alert.timeWindow}
                  </span>
                </dd>
              </div>
              <div>
                <dt className="text-zinc-400">Languages</dt>
                <dd className="mt-1 font-medium text-[#f5f2eb]">
                  {alert.languages.length ? alert.languages.join(', ') : 'Any language'}
                </dd>
              </div>
              <div>
                <dt className="text-zinc-400">Formats</dt>
                <dd className="mt-1 font-medium text-[#f5f2eb]">
                  {alert.formats.length ? alert.formats.join(', ') : 'Any format'}
                </dd>
              </div>
              <div>
                <dt className="text-zinc-400">Notifications</dt>
                <dd className="mt-1 font-medium text-[#f5f2eb]">
                  {[
                    'In-app',
                    alert.channels.email ? `Email (${alert.channels.emailAddress})` : null,
                    alert.channels.push ? 'Browser Push' : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </dd>
              </div>
            </dl>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#0b0b0f] p-3.5">
          <div className="space-y-1 text-xs">
            <div className="flex flex-wrap items-center gap-2 font-medium text-zinc-200">
              <Clock className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
              <span>Last checked: {formatRelativeTime(alert.lastCheckedAt)}</span>
              {alert.lastSuccessfulCheckAt && (
                <span className="text-zinc-400">
                  · Last successful check: {formatRelativeTime(alert.lastSuccessfulCheckAt)}
                </span>
              )}
            </div>
            {alert.statusReason && (
              <p className="text-zinc-400">{alert.statusReason}</p>
            )}
            {alert.lastError && (
              <p className="flex items-start gap-1.5 text-rose-200">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-400" aria-hidden="true" />
                <span>Latest error: {alert.lastError}</span>
              </p>
            )}
          </div>

          <button
            type="button"
            disabled={checking || busy || alert.status === 'paused'}
            onClick={() => onCheckSingle(alert.id)}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 text-xs font-medium text-zinc-200 hover:bg-white/10 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${checking ? 'animate-spin' : ''}`} aria-hidden="true" />
            Check now
          </button>
        </div>
      </section>

      <div className="flex items-start gap-2.5 rounded-xl border border-sky-400/25 bg-sky-500/10 p-3.5 text-xs text-sky-100">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-300" aria-hidden="true" />
        <span>
          FirstShow does not reserve seats or process payments. Ticket availability can change
          rapidly — complete seat selection and payment directly on BookMyShow or District.
        </span>
      </div>

      <section aria-labelledby="matching-shows-heading" className="space-y-3">
        <h2 id="matching-shows-heading" className="text-lg font-semibold text-[#f5f2eb]">
          Matching Showtimes ({alert.matchedShows.length})
        </h2>

        {alert.matchedShows.length === 0 ? (
          <EmptyState
            icon={<Ticket className="h-5 w-5" aria-hidden="true" />}
            title={
              integration.anyConnected
                ? 'No matching shows returned yet'
                : 'Connect an authorized data source to start monitoring'
            }
            description={
              integration.anyConnected
                ? 'Connected provider APIs did not report matching bookable showtimes for your criteria yet.'
                : 'Show listings appear here only when a connected BookMyShow or District partner API confirms matching bookable shows.'
            }
            action={
              !integration.anyConnected ? (
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="inline-flex min-h-[40px] items-center rounded-xl border border-white/15 bg-white/5 px-4 text-xs font-medium text-zinc-200 hover:bg-white/10"
                >
                  View provider status
                </button>
              ) : undefined
            }
          />
        ) : (
          <div className="space-y-2.5">
            {alert.matchedShows.map((show) => (
              <div
                key={show.id}
                className="flex flex-col justify-between gap-3 rounded-2xl border border-white/10 bg-[#13131a] p-4 sm:flex-row sm:items-center"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-base font-bold text-[#f5f2eb]">{show.displayTime}</span>
                    <ProviderBadge provider={show.provider} />
                    <span className="rounded-md border border-white/10 bg-white/5 px-2 py-0.5 text-[11px] text-zinc-200">
                      {show.format}
                    </span>
                    <span className="rounded-md border border-white/10 bg-white/5 px-2 py-0.5 text-[11px] text-zinc-200">
                      {show.language}
                    </span>
                    <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
                      {show.availabilityLabel}
                    </span>
                  </div>
                  <p className="text-xs text-zinc-300">
                    {show.theatreName}
                    {show.theatreArea ? ` · ${show.theatreArea}` : ''}
                  </p>
                  <p className="text-[11px] text-zinc-400">
                    {formatDisplayDate(show.showDate)}
                    {show.priceRangeInr ? ` · ${show.priceRangeInr}` : ''}
                  </p>
                </div>

                <a
                  href={show.bookingUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[42px] shrink-0 items-center justify-center gap-2 rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-rose-500"
                >
                  Book on {show.provider === 'bookmyshow' ? 'BookMyShow' : 'District'}
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
              </div>
            ))}
          </div>
        )}
      </section>

      <section aria-labelledby="notif-history-heading" className="space-y-3">
        <h2 id="notif-history-heading" className="text-lg font-semibold text-[#f5f2eb]">
          Notification History ({alertNotifications.length})
        </h2>

        {alertNotifications.length === 0 ? (
          <div className="rounded-2xl border border-white/10 bg-[#13131a] p-4 text-xs text-zinc-400">
            No notifications sent for this alert yet.
          </div>
        ) : (
          <div className="space-y-2.5">
            {alertNotifications.map((item) => (
              <div
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#13131a] p-4"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <BellRing className="h-4 w-4 text-amber-400" aria-hidden="true" />
                    <span className="text-sm font-semibold text-[#f5f2eb]">
                      {item.theatreName}
                    </span>
                    <ProviderBadge provider={item.provider} />
                  </div>
                  <p className="text-xs text-zinc-300">
                    Showtimes: {item.showtimes.join(', ')} · {item.formats.join(', ')} (
                    {item.languages.join(', ')})
                  </p>
                  <p className="text-[11px] text-zinc-500">
                    Sent {formatRelativeTime(item.createdAt)} · Channels:{' '}
                    {item.channelsDelivered.join(', ')}
                  </p>
                </div>

                <a
                  href={item.bookingUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 text-xs font-medium text-zinc-100 hover:bg-white/10"
                >
                  Open {item.provider === 'bookmyshow' ? 'BookMyShow' : 'District'}
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
