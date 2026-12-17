import type { IntegrationStatus, ProviderHealthStatus } from '@firstshow/shared';
import { AlertTriangle, CheckCircle2, PlugZap } from 'lucide-react';

interface ProviderConnectionBannerProps {
  integration: IntegrationStatus;
  compact?: boolean;
  onOpenSettings?: () => void;
}

export function ProviderHealthPill({ status }: { status: ProviderHealthStatus }) {
  if (status === 'connected') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/35 bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-medium text-emerald-200">
        <CheckCircle2 className="h-3 w-3 text-emerald-400" aria-hidden="true" />
        Connected
      </span>
    );
  }
  if (status === 'temporarily_unavailable') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/35 bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-medium text-amber-200">
        <AlertTriangle className="h-3 w-3 text-amber-400" aria-hidden="true" />
        Temporarily unavailable
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-zinc-500/35 bg-zinc-700/25 px-2.5 py-0.5 text-[11px] font-medium text-zinc-300">
      <PlugZap className="h-3 w-3 text-zinc-400" aria-hidden="true" />
      Not connected
    </span>
  );
}

export function ProviderConnectionBanner({
  integration,
  compact = false,
  onOpenSettings,
}: ProviderConnectionBannerProps) {
  const providers = Object.values(integration.providers);
  const connectedCount = providers.filter((p) => p.status === 'connected').length;
  const unavailableCount = providers.filter(
    (p) => p.status === 'temporarily_unavailable',
  ).length;

  if (compact) {
    if (connectedCount > 0) {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-2.5 py-1 text-xs font-medium text-emerald-200">
          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
          {connectedCount}/2 connected
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-zinc-500/35 bg-zinc-800/60 px-2.5 py-1 text-xs font-medium text-zinc-200">
        <PlugZap className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
        {unavailableCount > 0 ? 'Providers unavailable' : 'Not connected'}
      </span>
    );
  }

  if (connectedCount === providers.length) {
    return (
      <div
        role="status"
        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-400/25 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-100"
      >
        <div className="flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
          <span>
            <strong className="font-semibold text-emerald-200">Authorized APIs connected:</strong>{' '}
            BookMyShow and District health checks passed.
          </span>
        </div>
      </div>
    );
  }

  return (
    <div
      role="status"
      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-400/25 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-100"
    >
      <div className="flex items-center gap-2">
        <PlugZap className="h-4 w-4 shrink-0 text-amber-400" aria-hidden="true" />
        <span>
          {connectedCount === 0 ? (
            <>
              <strong className="font-semibold text-amber-200">No authorized data source connected:</strong>{' '}
              Configure official BookMyShow or District partner API credentials on the server to monitor live showtimes.
            </>
          ) : (
            <>
              <strong className="font-semibold text-amber-200">Partial connectivity:</strong>{' '}
              {connectedCount} of {providers.length} providers connected.
            </>
          )}
        </span>
      </div>
      {onOpenSettings && (
        <button
          type="button"
          onClick={onOpenSettings}
          className="rounded-lg border border-amber-400/35 bg-amber-500/15 px-2.5 py-1 text-[11px] font-semibold text-amber-100 hover:bg-amber-500/25"
        >
          Provider status
        </button>
      )}
    </div>
  );
}
