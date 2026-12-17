import type { Alert } from '@firstshow/shared';
import {
  AlertTriangle,
  Calendar,
  Clock,
  ExternalLink,
  MapPin,
  Pause,
  Pencil,
  Play,
  Trash2,
} from 'lucide-react';
import { MoviePoster } from './MoviePoster';
import { ProviderBadge, StatusBadge } from './StatusBadge';

export function formatRelativeTime(iso: string | null | undefined): string {
  if (!iso) return 'Not checked yet';
  const diffMs = Date.now() - new Date(iso).getTime();
  if (diffMs < 60_000) return 'Just now';
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

export function formatDisplayDate(dateStr: string): string {
  const parsed = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  return parsed.toLocaleDateString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

interface AlertCardProps {
  alert: Alert;
  busy?: boolean;
  onViewDetails: (alertId: string) => void;
  onEdit: (alertId: string) => void;
  onTogglePause: (alert: Alert) => void;
  onDelete: (alert: Alert) => void;
}

export function AlertCard({
  alert,
  busy = false,
  onViewDetails,
  onEdit,
  onTogglePause,
  onDelete,
}: AlertCardProps) {
  const topMatch = alert.matchedShows[0];

  return (
    <article className="group rounded-2xl border border-white/10 bg-[#13131a] p-4 transition-colors hover:border-white/20">
      <div className="flex items-start gap-3.5">
        <MoviePoster title={alert.movieTitle} size="md" />

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <button
                type="button"
                onClick={() => onViewDetails(alert.id)}
                className="text-left text-base font-semibold text-[#f5f2eb] hover:text-amber-300 focus-visible:rounded"
              >
                {alert.name}
              </button>
              <p className="mt-0.5 text-xs text-zinc-400">{alert.movieTitle}</p>
            </div>
            <StatusBadge status={alert.status} />
          </div>

          <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-zinc-300">
            <span className="inline-flex items-center gap-1.5">
              <MapPin className="h-3.5 w-3.5 text-zinc-400" aria-hidden="true" />
              <span className="truncate">
                {alert.theatreName} ({alert.cityName})
              </span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Calendar className="h-3.5 w-3.5 text-zinc-400" aria-hidden="true" />
              {formatDisplayDate(alert.targetDate)}
            </span>
          </div>

          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
            <ProviderBadge provider={alert.providerSelection} />
            {alert.formats.map((fmt) => (
              <span
                key={fmt}
                className="rounded-md border border-white/10 bg-white/5 px-2 py-0.5 text-[11px] text-zinc-300"
              >
                {fmt}
              </span>
            ))}
            {alert.languages.map((lang) => (
              <span
                key={lang}
                className="rounded-md border border-white/10 bg-white/5 px-2 py-0.5 text-[11px] text-zinc-300"
              >
                {lang}
              </span>
            ))}
            {alert.timeWindow !== 'any' && (
              <span className="rounded-md border border-white/10 bg-white/5 px-2 py-0.5 text-[11px] capitalize text-zinc-300">
                {alert.timeWindow}
              </span>
            )}
          </div>

          {alert.lastError && (
            <p className="mt-2.5 flex items-start gap-1.5 text-xs text-rose-200">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-400" aria-hidden="true" />
              <span>{alert.lastError}</span>
            </p>
          )}
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-400">
          <span className="inline-flex items-center gap-1.5">
            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
            Checked {formatRelativeTime(alert.lastCheckedAt)}
          </span>
          {alert.lastSuccessfulCheckAt && (
            <span className="text-zinc-500">
              · Last success {formatRelativeTime(alert.lastSuccessfulCheckAt)}
            </span>
          )}
          {alert.matchedShows.length > 0 && (
            <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
              {alert.matchedShows.length} show{alert.matchedShows.length > 1 ? 's' : ''}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {topMatch && (
            <a
              href={topMatch.bookingUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-rose-500"
            >
              Book ({topMatch.provider === 'bookmyshow' ? 'BookMyShow' : 'District'})
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          )}

          <button
            type="button"
            onClick={() => onViewDetails(alert.id)}
            className="inline-flex min-h-[36px] items-center rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs font-medium text-zinc-200 transition hover:bg-white/10"
          >
            Details
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => onEdit(alert.id)}
            aria-label={`Edit ${alert.name}`}
            className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg border border-white/10 bg-white/5 text-zinc-300 transition hover:bg-white/10 hover:text-white disabled:opacity-50"
          >
            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
          </button>

          {alert.status !== 'expired' && (
            <button
              type="button"
              disabled={busy}
              onClick={() => onTogglePause(alert)}
              aria-label={alert.status === 'paused' ? `Resume ${alert.name}` : `Pause ${alert.name}`}
              className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg border border-white/10 bg-white/5 text-zinc-300 transition hover:bg-white/10 hover:text-white disabled:opacity-50"
              title={alert.status === 'paused' ? 'Resume alert' : 'Pause alert'}
            >
              {alert.status === 'paused' ? (
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Pause className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </button>
          )}

          <button
            type="button"
            disabled={busy}
            onClick={() => onDelete(alert)}
            aria-label={`Delete ${alert.name}`}
            className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg border border-white/10 bg-white/5 text-zinc-400 transition hover:border-rose-500/40 hover:bg-rose-500/15 hover:text-rose-200 disabled:opacity-50"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>
    </article>
  );
}
