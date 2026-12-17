import type { AlertStatus, BookingProvider, ProviderSelection } from '@firstshow/shared';
import {
  AlertTriangle,
  BellRing,
  CheckCircle2,
  Clock,
  PauseCircle,
  Radar,
} from 'lucide-react';

const STATUS_META: Record<
  AlertStatus,
  { label: string; className: string; Icon: typeof Radar }
> = {
  watching: {
    label: 'Watching',
    className: 'border-sky-400/30 bg-sky-500/10 text-sky-200',
    Icon: Radar,
  },
  show_found: {
    label: 'Show found',
    className: 'border-amber-400/35 bg-amber-500/15 text-amber-200',
    Icon: CheckCircle2,
  },
  notified: {
    label: 'Notified',
    className: 'border-emerald-400/35 bg-emerald-500/15 text-emerald-200',
    Icon: BellRing,
  },
  paused: {
    label: 'Paused',
    className: 'border-zinc-500/30 bg-zinc-500/15 text-zinc-300',
    Icon: PauseCircle,
  },
  expired: {
    label: 'Expired',
    className: 'border-zinc-600/40 bg-zinc-700/20 text-zinc-400',
    Icon: Clock,
  },
  needs_attention: {
    label: 'Needs attention',
    className: 'border-rose-400/40 bg-rose-500/15 text-rose-200',
    Icon: AlertTriangle,
  },
};

export function StatusBadge({ status }: { status: AlertStatus }) {
  const { label, className, Icon } = STATUS_META[status];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${className}`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      {label}
    </span>
  );
}

export function ProviderBadge({ provider }: { provider: BookingProvider | ProviderSelection }) {
  if (provider === 'both') {
    return (
      <span className="inline-flex items-center gap-1">
        <ProviderBadge provider="bookmyshow" />
        <ProviderBadge provider="district" />
      </span>
    );
  }

  if (provider === 'bookmyshow') {
    return (
      <span className="inline-flex items-center rounded-md border border-rose-500/30 bg-rose-500/10 px-2 py-0.5 text-[11px] font-semibold text-rose-200">
        BookMyShow
      </span>
    );
  }

  return (
    <span className="inline-flex items-center rounded-md border border-violet-400/30 bg-violet-500/10 px-2 py-0.5 text-[11px] font-semibold text-violet-200">
      District
    </span>
  );
}
