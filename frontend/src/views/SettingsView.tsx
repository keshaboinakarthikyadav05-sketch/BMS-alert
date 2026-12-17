import { useState } from 'react';
import type {
  AuthUser,
  BookingProvider,
  City,
  IntegrationStatus,
  MonitorStatusSummary,
  UserSettings,
} from '@firstshow/shared';
import {
  Bell,
  CheckCircle2,
  Download,
  HelpCircle,
  LogOut,
  Moon,
  PlugZap,
  RefreshCw,
  Save,
  ShieldCheck,
  User,
} from 'lucide-react';
import type { BrowserPushPermission } from '../hooks/useBrowserNotifications';
import { formatRelativeTime } from '../components/AlertCard';
import { ProviderHealthPill } from '../components/ProviderConnectionBanner';

interface SettingsViewProps {
  user: AuthUser;
  settings: UserSettings;
  cities: City[];
  integration: IntegrationStatus;
  monitor: MonitorStatusSummary;
  pushPermission: BrowserPushPermission;
  canInstallPwa: boolean;
  testingProvider: BookingProvider | 'all' | null;
  onInstallPwa: () => void;
  onRequestPushPermission: () => Promise<BrowserPushPermission>;
  onSaveSettings: (next: UserSettings) => Promise<void>;
  onTestProvider: (provider?: BookingProvider) => void;
  onSignOut: () => void;
}

const FAQS = [
  {
    q: 'How do FirstShow movie alerts work?',
    a: 'You define your movie, booking service (BookMyShow, District, or both), city, theatre, and show filters. A dedicated background worker checks connected provider APIs on the server—even while your browser is closed—and emits a deduplicated notification once matching shows appear.',
  },
  {
    q: 'Why does a provider show “Not connected”?',
    a: 'FirstShow only connects through official, authorized partner APIs using server-side environment variables. It never scrapes websites or invents endpoints. Until valid partner API configuration and credentials are added on the server, the provider stays marked Not connected.',
  },
  {
    q: 'Why can ticket availability change after I receive an alert?',
    a: 'Premiere and IMAX seats can sell out rapidly. Because FirstShow does not reserve or hold seats, availability reflects the provider response at the time of the check.',
  },
  {
    q: 'Does FirstShow reserve seats, store passwords, or process payments?',
    a: 'No. FirstShow never asks for BookMyShow or District logins, never stores payment credentials, and never automates checkout. Seat selection and payment happen directly on BookMyShow or District.',
  },
];

export function SettingsView({
  user,
  settings,
  cities,
  integration,
  monitor,
  pushPermission,
  canInstallPwa,
  testingProvider,
  onInstallPwa,
  onRequestPushPermission,
  onSaveSettings,
  onTestProvider,
  onSignOut,
}: SettingsViewProps) {
  const [draft, setDraft] = useState<UserSettings>(settings);
  const [saving, setSaving] = useState(false);
  const [savedBanner, setSavedBanner] = useState(false);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setSavedBanner(false);
    try {
      await onSaveSettings(draft);
      setSavedBanner(true);
    } finally {
      setSaving(false);
    }
  }

  async function handlePushToggle(checked: boolean) {
    setDraft((prev) => ({
      ...prev,
      defaultChannels: { ...prev.defaultChannels, push: checked },
    }));
    if (checked) {
      await onRequestPushPermission();
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#f5f2eb] sm:text-2xl">Settings &amp; Help</h1>
          <p className="text-xs text-zinc-400">
            Signed in as <span className="text-zinc-200">{user.email}</span>
          </p>
        </div>

        <button
          type="button"
          onClick={onSignOut}
          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3.5 text-xs font-medium text-zinc-200 hover:bg-white/10"
        >
          <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
          Sign out
        </button>
      </div>

      {/* PWA Install Banner */}
      <section className="rounded-2xl border border-white/10 bg-[#13131a] p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-500/15 text-rose-300">
            <Download className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-[#f5f2eb]">Install FirstShow App (PWA)</h2>
            <p className="text-xs text-zinc-400">
              {canInstallPwa
                ? 'Install directly on your phone or desktop for quick access.'
                : 'Use your browser’s “Add to Home Screen” or “Install app” menu to install this PWA.'}
            </p>
          </div>
        </div>
        {canInstallPwa && (
          <button
            type="button"
            onClick={onInstallPwa}
            className="min-h-[40px] rounded-xl bg-rose-600 px-4 text-xs font-semibold text-white hover:bg-rose-500"
          >
            Install app
          </button>
        )}
      </section>

      {/* Provider Integrations */}
      <section className="rounded-2xl border border-white/10 bg-[#13131a] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-sm font-semibold text-[#f5f2eb]">
              <PlugZap className="h-4 w-4 text-amber-400" aria-hidden="true" />
              Authorized Provider Connections
            </div>
            <p className="mt-0.5 text-[11px] text-zinc-400">
              Background worker last run:{' '}
              {monitor.workerLastRunAt
                ? `${formatRelativeTime(monitor.workerLastRunAt)} (${monitor.workerLastStatus})`
                : 'Not recorded yet'}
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
            Run health checks
          </button>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {Object.values(integration.providers).map((p) => (
            <div key={p.provider} className="rounded-xl border border-white/10 bg-[#0b0b0f] p-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-[#f5f2eb]">{p.name}</span>
                <ProviderHealthPill status={p.status} />
              </div>
              <p className="text-xs text-zinc-300">{p.message}</p>
              {p.missingConfig.length > 0 && (
                <p className="rounded border border-white/10 bg-[#13131a] px-2 py-1.5 text-[11px] font-mono text-zinc-400">
                  Required server env: {p.missingConfig.join(', ')}
                </p>
              )}
              {p.lastError && (
                <p className="text-xs text-rose-200">Latest error: {p.lastError}</p>
              )}
              <div className="flex items-center justify-between pt-1 text-[11px] text-zinc-500">
                <span>
                  Last success:{' '}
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
                  {testingProvider === p.provider ? 'Testing...' : 'Test'}
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      <form onSubmit={(e) => void handleSave(e)} className="space-y-5">
        <section className="rounded-2xl border border-white/10 bg-[#13131a] p-5 space-y-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#f5f2eb]">
            <User className="h-4 w-4 text-amber-400" aria-hidden="true" />
            Profile &amp; Preferred City
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="pref-name" className="block text-xs font-medium text-zinc-300">
                Display name
              </label>
              <input
                id="pref-name"
                type="text"
                value={draft.name}
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                placeholder="Your name"
                className="mt-1.5 min-h-[42px] w-full rounded-xl border border-white/15 bg-[#0b0b0f] px-3 text-sm text-[#f5f2eb]"
              />
            </div>

            <div>
              <label htmlFor="pref-email" className="block text-xs font-medium text-zinc-300">
                Default alert email
              </label>
              <input
                id="pref-email"
                type="email"
                value={draft.email}
                onChange={(e) => setDraft({ ...draft, email: e.target.value })}
                placeholder="you@example.in"
                className="mt-1.5 min-h-[42px] w-full rounded-xl border border-white/15 bg-[#0b0b0f] px-3 text-sm text-[#f5f2eb]"
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="pref-city" className="block text-xs font-medium text-zinc-300">
                Preferred Indian city
              </label>
              <select
                id="pref-city"
                value={draft.preferredCityId}
                onChange={(e) => setDraft({ ...draft, preferredCityId: e.target.value })}
                className="mt-1.5 min-h-[42px] w-full rounded-xl border border-white/15 bg-[#0b0b0f] px-3 text-sm text-[#f5f2eb] sm:w-72"
              >
                {cities.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.state})
                  </option>
                ))}
              </select>
            </div>
          </div>
        </section>

        <section className="rounded-2xl border border-white/10 bg-[#13131a] p-5 space-y-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#f5f2eb]">
            <Bell className="h-4 w-4 text-rose-400" aria-hidden="true" />
            Notification Preferences &amp; Quiet Hours
          </div>

          <div className="space-y-3">
            <label className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#0b0b0f] p-3.5 cursor-pointer">
              <div>
                <p className="text-sm font-medium text-[#f5f2eb]">Default email notifications</p>
                <p className="text-xs text-zinc-400">
                  Pre-select email alerts when creating new alerts
                </p>
              </div>
              <input
                type="checkbox"
                checked={draft.defaultChannels.email}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    defaultChannels: { ...draft.defaultChannels, email: e.target.checked },
                  })
                }
                className="h-5 w-5 accent-rose-600"
              />
            </label>

            <label className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#0b0b0f] p-3.5 cursor-pointer">
              <div>
                <p className="text-sm font-medium text-[#f5f2eb]">
                  Default browser push notifications
                </p>
                <p className="text-xs text-zinc-400">
                  Browser status: <span className="capitalize text-zinc-200">{pushPermission}</span>
                </p>
              </div>
              <input
                type="checkbox"
                checked={draft.defaultChannels.push}
                onChange={(e) => void handlePushToggle(e.target.checked)}
                className="h-5 w-5 accent-rose-600"
              />
            </label>

            <label className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#0b0b0f] p-3.5 cursor-pointer">
              <div>
                <p className="text-sm font-medium text-[#f5f2eb]">
                  Background worker monitoring
                </p>
                <p className="text-xs text-zinc-400">
                  Allow the server worker to check connected providers for your alerts while offline
                </p>
              </div>
              <input
                type="checkbox"
                checked={draft.autoCheckEnabled}
                onChange={(e) => setDraft({ ...draft, autoCheckEnabled: e.target.checked })}
                className="h-5 w-5 accent-rose-600"
              />
            </label>

            <div className="rounded-xl border border-white/10 bg-[#0b0b0f] p-3.5 space-y-3">
              <label className="flex items-center justify-between gap-3 cursor-pointer">
                <span className="flex items-center gap-2">
                  <Moon className="h-4 w-4 text-amber-400" aria-hidden="true" />
                  <span>
                    <span className="block text-sm font-medium text-[#f5f2eb]">Quiet hours</span>
                    <span className="block text-xs text-zinc-400">
                      Defer notifications during overnight hours (shows still appear as Show found)
                    </span>
                  </span>
                </span>
                <input
                  type="checkbox"
                  checked={draft.quietHours.enabled}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      quietHours: { ...draft.quietHours, enabled: e.target.checked },
                    })
                  }
                  className="h-5 w-5 accent-rose-600"
                />
              </label>

              {draft.quietHours.enabled && (
                <div className="flex flex-wrap items-center gap-4 pt-1">
                  <div>
                    <label htmlFor="quiet-start" className="block text-[11px] text-zinc-400">
                      Start time
                    </label>
                    <input
                      id="quiet-start"
                      type="time"
                      value={draft.quietHours.start}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          quietHours: { ...draft.quietHours, start: e.target.value },
                        })
                      }
                      className="mt-1 min-h-[38px] rounded-lg border border-white/15 bg-[#13131a] px-2.5 text-xs text-[#f5f2eb]"
                    />
                  </div>
                  <div>
                    <label htmlFor="quiet-end" className="block text-[11px] text-zinc-400">
                      End time
                    </label>
                    <input
                      id="quiet-end"
                      type="time"
                      value={draft.quietHours.end}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          quietHours: { ...draft.quietHours, end: e.target.value },
                        })
                      }
                      className="mt-1 min-h-[38px] rounded-lg border border-white/15 bg-[#13131a] px-2.5 text-xs text-[#f5f2eb]"
                    />
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            {savedBanner ? (
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-300">
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                Settings saved
              </span>
            ) : (
              <span />
            )}

            <button
              type="submit"
              disabled={saving}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-rose-600 px-5 text-xs font-semibold text-white hover:bg-rose-500 disabled:opacity-50"
            >
              <Save className="h-4 w-4" aria-hidden="true" />
              {saving ? 'Saving...' : 'Save preferences'}
            </button>
          </div>
        </section>
      </form>

      {/* FAQ */}
      <section aria-labelledby="faq-heading" className="rounded-2xl border border-white/10 bg-[#13131a] p-5 space-y-4">
        <div className="flex items-center gap-2 text-sm font-semibold text-[#f5f2eb]">
          <HelpCircle className="h-4 w-4 text-sky-400" aria-hidden="true" />
          <h2 id="faq-heading">Frequently Asked Questions</h2>
        </div>

        <div className="divide-y divide-white/10">
          {FAQS.map((item) => (
            <div key={item.q} className="py-3 first:pt-0 last:pb-0">
              <h3 className="text-sm font-medium text-[#f5f2eb]">{item.q}</h3>
              <p className="mt-1 text-xs leading-relaxed text-zinc-400">{item.a}</p>
            </div>
          ))}
        </div>

        <div className="flex items-center gap-2 rounded-xl border border-emerald-500/20 bg-emerald-500/5 px-3 py-2.5 text-xs text-emerald-200">
          <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
          <span>
            Privacy &amp; compliance: Official partner APIs only. No scraping, no ticketing logins, and no payment data stored.
          </span>
        </div>
      </section>
    </div>
  );
}
