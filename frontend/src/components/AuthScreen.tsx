import { useState } from 'react';
import { Clapperboard, Lock, Mail, ShieldCheck, User } from 'lucide-react';
import { apiClient } from '../api/client';

interface AuthScreenProps {
  initialError?: string | null;
  onAuthenticated: () => void;
}

export function AuthScreen({ initialError, onAuthenticated }: AuthScreenProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [passwordConfirm, setPasswordConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(initialError ?? null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      if (mode === 'login') {
        await apiClient.login({ email: email.trim(), password });
      } else {
        await apiClient.register({
          email: email.trim(),
          password,
          passwordConfirm,
          name: name.trim(),
        });
      }
      onAuthenticated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-[#0b0b0f] px-4 py-10 text-[#f5f2eb]">
      <div className="w-full max-w-md space-y-6 rounded-3xl border border-white/10 bg-[#13131a] p-6 shadow-2xl sm:p-8">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-rose-600 to-amber-500 text-white shadow">
            <Clapperboard className="h-6 w-6" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-[#f5f2eb]">
              FirstShow
            </h1>
            <p className="text-xs text-zinc-400">
              Movie Booking Alerts · BookMyShow &amp; District
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 rounded-xl border border-white/10 bg-[#0b0b0f] p-1">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError(null);
            }}
            className={`min-h-[38px] rounded-lg text-xs font-semibold transition ${
              mode === 'login'
                ? 'bg-rose-600 text-white'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            Sign in
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setError(null);
            }}
            className={`min-h-[38px] rounded-lg text-xs font-semibold transition ${
              mode === 'register'
                ? 'bg-rose-600 text-white'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            Create account
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-xl border border-rose-500/40 bg-rose-500/15 px-3.5 py-2.5 text-xs text-rose-100"
          >
            {error}
          </div>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          {mode === 'register' && (
            <div>
              <label
                htmlFor="auth-name"
                className="block text-xs font-medium text-zinc-300"
              >
                Display name
              </label>
              <div className="relative mt-1.5">
                <User
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500"
                  aria-hidden="true"
                />
                <input
                  id="auth-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Your name"
                  className="min-h-[42px] w-full rounded-xl border border-white/15 bg-[#0b0b0f] pl-9 pr-3 text-sm text-[#f5f2eb]"
                />
              </div>
            </div>
          )}

          <div>
            <label
              htmlFor="auth-email"
              className="block text-xs font-medium text-zinc-300"
            >
              Email address
            </label>
            <div className="relative mt-1.5">
              <Mail
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500"
                aria-hidden="true"
              />
              <input
                id="auth-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.in"
                className="min-h-[42px] w-full rounded-xl border border-white/15 bg-[#0b0b0f] pl-9 pr-3 text-sm text-[#f5f2eb]"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="auth-password"
              className="block text-xs font-medium text-zinc-300"
            >
              Password (minimum 8 characters)
            </label>
            <div className="relative mt-1.5">
              <Lock
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500"
                aria-hidden="true"
              />
              <input
                id="auth-password"
                type="password"
                required
                minLength={8}
                autoComplete={
                  mode === 'login' ? 'current-password' : 'new-password'
                }
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="min-h-[42px] w-full rounded-xl border border-white/15 bg-[#0b0b0f] pl-9 pr-3 text-sm text-[#f5f2eb]"
              />
            </div>
          </div>

          {mode === 'register' && (
            <div>
              <label
                htmlFor="auth-password-confirm"
                className="block text-xs font-medium text-zinc-300"
              >
                Confirm password
              </label>
              <div className="relative mt-1.5">
                <Lock
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500"
                  aria-hidden="true"
                />
                <input
                  id="auth-password-confirm"
                  type="password"
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={passwordConfirm}
                  onChange={(e) => setPasswordConfirm(e.target.value)}
                  placeholder="••••••••"
                  className="min-h-[42px] w-full rounded-xl border border-white/15 bg-[#0b0b0f] pl-9 pr-3 text-sm text-[#f5f2eb]"
                />
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="min-h-[44px] w-full rounded-xl bg-rose-600 text-sm font-semibold text-white shadow-lg shadow-rose-950/40 transition hover:bg-rose-500 disabled:opacity-50"
          >
            {busy
              ? 'Please wait...'
              : mode === 'login'
                ? 'Sign in to FirstShow'
                : 'Create account'}
          </button>
        </form>

        <div className="flex items-start gap-2 rounded-xl border border-white/10 bg-[#0b0b0f] p-3 text-[11px] leading-relaxed text-zinc-400">
          <ShieldCheck
            className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400"
            aria-hidden="true"
          />
          <span>
            Your alerts, settings, and notification history are private to your
            account. FirstShow never asks for BookMyShow or District passwords.
          </span>
        </div>
      </div>
    </div>
  );
}
