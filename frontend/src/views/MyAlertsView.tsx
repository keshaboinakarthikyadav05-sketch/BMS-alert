import { useMemo, useState } from 'react';
import type { Alert } from '@firstshow/shared';
import { BellOff, Plus, RefreshCw, Search } from 'lucide-react';
import { AlertCard } from '../components/AlertCard';
import { EmptyState } from '../components/EmptyState';

type FilterTab = 'all' | 'active' | 'triggered' | 'paused' | 'attention';

interface MyAlertsViewProps {
  alerts: Alert[];
  checking: boolean;
  busyAlertId: string | null;
  onCreateAlert: () => void;
  onRunCheck: () => void;
  onViewDetails: (alertId: string) => void;
  onEdit: (alertId: string) => void;
  onTogglePause: (alert: Alert) => void;
  onDelete: (alert: Alert) => void;
}

export function MyAlertsView({
  alerts,
  checking,
  busyAlertId,
  onCreateAlert,
  onRunCheck,
  onViewDetails,
  onEdit,
  onTogglePause,
  onDelete,
}: MyAlertsViewProps) {
  const [filter, setFilter] = useState<FilterTab>('all');
  const [search, setSearch] = useState('');

  const counts = useMemo(() => {
    return {
      all: alerts.length,
      active: alerts.filter((a) => a.status === 'watching').length,
      triggered: alerts.filter(
        (a) => a.status === 'show_found' || a.status === 'notified',
      ).length,
      paused: alerts.filter((a) => a.status === 'paused').length,
      attention: alerts.filter(
        (a) => a.status === 'expired' || a.status === 'needs_attention',
      ).length,
    };
  }, [alerts]);

  const filteredAlerts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return alerts.filter((alert) => {
      if (filter === 'active' && alert.status !== 'watching') return false;
      if (
        filter === 'triggered' &&
        alert.status !== 'show_found' &&
        alert.status !== 'notified'
      ) {
        return false;
      }
      if (filter === 'paused' && alert.status !== 'paused') return false;
      if (
        filter === 'attention' &&
        alert.status !== 'expired' &&
        alert.status !== 'needs_attention'
      ) {
        return false;
      }
      if (!q) return true;
      return (
        alert.name.toLowerCase().includes(q) ||
        alert.movieTitle.toLowerCase().includes(q) ||
        alert.cityName.toLowerCase().includes(q) ||
        alert.theatreName.toLowerCase().includes(q)
      );
    });
  }, [alerts, filter, search]);

  const tabs: Array<{ id: FilterTab; label: string; count: number }> = [
    { id: 'all', label: 'All', count: counts.all },
    { id: 'active', label: 'Watching', count: counts.active },
    { id: 'triggered', label: 'Triggered', count: counts.triggered },
    { id: 'paused', label: 'Paused', count: counts.paused },
    { id: 'attention', label: 'Attention / Expired', count: counts.attention },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#f5f2eb] sm:text-2xl">My Alerts</h1>
          <p className="text-xs text-zinc-400">
            Track alert status, last check times, and confirmed show matches.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={checking || alerts.length === 0}
            onClick={onRunCheck}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3.5 text-xs font-medium text-zinc-200 transition hover:bg-white/10 disabled:opacity-50"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${checking ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            {checking ? 'Checking...' : 'Check all now'}
          </button>

          <button
            type="button"
            onClick={onCreateAlert}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-rose-600 px-4 text-xs font-semibold text-white transition hover:bg-rose-500"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            New alert
          </button>
        </div>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div role="tablist" aria-label="Filter alerts by status" className="flex flex-wrap gap-1.5">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={filter === tab.id}
              onClick={() => setFilter(tab.id)}
              className={`min-h-[36px] rounded-xl px-3 py-1.5 text-xs font-medium transition ${
                filter === tab.id
                  ? 'bg-rose-600 text-white'
                  : 'border border-white/10 bg-[#13131a] text-zinc-300 hover:bg-white/5'
              }`}
            >
              {tab.label} <span className="ml-1 opacity-75">({tab.count})</span>
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400"
            aria-hidden="true"
          />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by movie, city, theatre..."
            aria-label="Filter alerts"
            className="min-h-[38px] w-full rounded-xl border border-white/10 bg-[#13131a] pl-9 pr-3 text-xs text-[#f5f2eb] placeholder:text-zinc-500"
          />
        </div>
      </div>

      {filteredAlerts.length === 0 ? (
        <EmptyState
          icon={<BellOff className="h-5 w-5" aria-hidden="true" />}
          title={alerts.length === 0 ? 'No alerts yet' : 'No alerts match this filter'}
          description={
            alerts.length === 0
              ? 'Create an alert to watch BookMyShow or District once an authorized data source is connected.'
              : 'Try switching status tabs or clearing your search text.'
          }
          action={
            alerts.length === 0 ? (
              <button
                type="button"
                onClick={onCreateAlert}
                className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-rose-600 px-5 text-sm font-semibold text-white hover:bg-rose-500"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Create an alert
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setFilter('all');
                  setSearch('');
                }}
                className="inline-flex min-h-[40px] items-center rounded-xl border border-white/15 bg-white/5 px-4 text-xs font-medium text-zinc-200 hover:bg-white/10"
              >
                Reset filters
              </button>
            )
          }
        />
      ) : (
        <div className="space-y-3">
          {filteredAlerts.map((alert) => (
            <AlertCard
              key={alert.id}
              alert={alert}
              busy={busyAlertId === alert.id}
              onViewDetails={onViewDetails}
              onEdit={onEdit}
              onTogglePause={onTogglePause}
              onDelete={onDelete}
            />
          ))}
        </div>
      )}
    </div>
  );
}
