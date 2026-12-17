import { useState } from 'react';
import type { NotificationItem } from '@firstshow/shared';
import { Bell, CheckCheck, ExternalLink, MailOpen } from 'lucide-react';
import { formatDisplayDate, formatRelativeTime } from '../components/AlertCard';
import { EmptyState } from '../components/EmptyState';
import { ProviderBadge } from '../components/StatusBadge';

interface NotificationsViewProps {
  notifications: NotificationItem[];
  onToggleRead: (id: string, read: boolean) => void;
  onMarkAllRead: () => void;
  onOpenAlert: (alertId: string) => void;
}

export function NotificationsView({
  notifications,
  onToggleRead,
  onMarkAllRead,
  onOpenAlert,
}: NotificationsViewProps) {
  const [onlyUnread, setOnlyUnread] = useState(false);

  const unreadCount = notifications.filter((n) => !n.read).length;
  const visible = onlyUnread ? notifications.filter((n) => !n.read) : notifications;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#f5f2eb] sm:text-2xl">Notifications</h1>
          <p className="text-xs text-zinc-400">
            Alerts emitted when a connected provider confirms matching bookable showtimes.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setOnlyUnread((u) => !u)}
            className={`min-h-[38px] rounded-xl border px-3 text-xs font-medium transition ${
              onlyUnread
                ? 'border-amber-400 bg-amber-500/15 text-amber-100'
                : 'border-white/10 bg-[#13131a] text-zinc-300 hover:bg-white/5'
            }`}
          >
            Unread only ({unreadCount})
          </button>

          {unreadCount > 0 && (
            <button
              type="button"
              onClick={onMarkAllRead}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 text-xs font-medium text-zinc-200 hover:bg-white/10"
            >
              <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
              Mark all read
            </button>
          )}
        </div>
      </div>

      {visible.length === 0 ? (
        <EmptyState
          icon={<Bell className="h-5 w-5" aria-hidden="true" />}
          title={onlyUnread ? 'No unread notifications' : 'No notifications yet'}
          description={
            onlyUnread
              ? 'You have read all booking notifications.'
              : 'Notifications appear here only when an authorized provider confirms matching bookable shows.'
          }
        />
      ) : (
        <div className="space-y-3">
          {visible.map((item) => {
            const providerName = item.provider === 'bookmyshow' ? 'BookMyShow' : 'District';
            return (
              <article
                key={item.id}
                className={`rounded-2xl border p-4 transition ${
                  item.read
                    ? 'border-white/10 bg-[#13131a]'
                    : 'border-amber-400/35 bg-gradient-to-br from-[#1a1612] to-[#13131a]'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      {!item.read && (
                        <span
                          className="h-2 w-2 rounded-full bg-amber-400"
                          aria-label="Unread notification"
                        />
                      )}
                      <h2 className="text-base font-semibold text-[#f5f2eb]">
                        {item.movieTitle} tickets open on {providerName}
                      </h2>
                      <ProviderBadge provider={item.provider} />
                    </div>

                    <p className="text-xs text-zinc-300">
                      <strong>{item.theatreName}</strong> · {item.cityName} ·{' '}
                      {formatDisplayDate(item.showDate)}
                    </p>
                  </div>

                  <span className="text-[11px] text-zinc-400">
                    {formatRelativeTime(item.createdAt)}
                  </span>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                  {item.showtimes.map((t) => (
                    <span
                      key={t}
                      className="rounded-lg border border-emerald-400/30 bg-emerald-500/10 px-2.5 py-1 text-xs font-semibold text-emerald-200"
                    >
                      {t}
                    </span>
                  ))}
                  {item.formats.map((f) => (
                    <span
                      key={f}
                      className="rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-[11px] text-zinc-300"
                    >
                      {f}
                    </span>
                  ))}
                  {item.languages.map((l) => (
                    <span
                      key={l}
                      className="rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-[11px] text-zinc-300"
                    >
                      {l}
                    </span>
                  ))}
                </div>

                <p className="mt-2.5 text-[11px] text-zinc-400">
                  Seat selection and payment take place directly on {providerName}.
                </p>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onToggleRead(item.id, !item.read)}
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2.5 text-xs text-zinc-300 hover:bg-white/10"
                    >
                      <MailOpen className="h-3.5 w-3.5" aria-hidden="true" />
                      {item.read ? 'Mark unread' : 'Mark read'}
                    </button>

                    <button
                      type="button"
                      onClick={() => onOpenAlert(item.alertId)}
                      className="inline-flex min-h-[36px] items-center rounded-lg border border-white/10 bg-white/5 px-2.5 text-xs text-zinc-300 hover:bg-white/10"
                    >
                      View alert
                    </button>
                  </div>

                  <a
                    href={item.bookingUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-rose-600 px-3.5 text-xs font-semibold text-white transition hover:bg-rose-500"
                  >
                    Book on {providerName}
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  </a>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
