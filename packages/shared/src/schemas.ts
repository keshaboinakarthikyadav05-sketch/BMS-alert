import { INDIAN_CITIES, resolveCityName } from './catalog.js';
import type { CreateAlertInput, UserSettings } from './types.js';

export type ValidationResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string };

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

export function generateAlertName(input: {
  movieTitle: string;
  formats?: string[];
  cityId: string;
}): string {
  const cityName = resolveCityName(input.cityId);
  const formatPart =
    input.formats && input.formats.length > 0 ? ` · ${input.formats[0]}` : '';
  return `${input.movieTitle.trim()}${formatPart} · ${cityName}`;
}

export function validateCreateAlertInput(
  raw: Partial<CreateAlertInput>,
): ValidationResult<CreateAlertInput> {
  const movieTitle = typeof raw.movieTitle === 'string' ? raw.movieTitle.trim() : '';
  if (!movieTitle) {
    return { ok: false, error: 'Please enter a movie title.' };
  }
  if (movieTitle.length > 200) {
    return { ok: false, error: 'Movie title must be 200 characters or fewer.' };
  }

  if (
    !raw.providerSelection ||
    !['bookmyshow', 'district', 'both'].includes(raw.providerSelection)
  ) {
    return { ok: false, error: 'Please choose BookMyShow, District, or both.' };
  }

  if (!raw.cityId || !INDIAN_CITIES.some((c) => c.id === raw.cityId)) {
    return { ok: false, error: 'Please select a valid Indian city.' };
  }

  if (!raw.targetDate || !DATE_RE.test(raw.targetDate)) {
    return { ok: false, error: 'Please select a valid show date (YYYY-MM-DD).' };
  }

  const dateType = raw.dateType ?? 'opening_day';
  if (!['premiere', 'opening_day', 'custom'].includes(dateType)) {
    return { ok: false, error: 'Invalid date preference type.' };
  }

  const timeWindow = raw.timeWindow ?? 'any';
  if (!['any', 'morning', 'afternoon', 'evening', 'night'].includes(timeWindow)) {
    return { ok: false, error: 'Invalid showtime window.' };
  }

  const emailEnabled = Boolean(raw.channels?.email);
  const emailAddress =
    typeof raw.channels?.emailAddress === 'string' ? raw.channels.emailAddress.trim() : '';

  if (emailEnabled && !EMAIL_RE.test(emailAddress)) {
    return {
      ok: false,
      error: 'Please enter a valid email address when email notifications are enabled.',
    };
  }

  const languages = Array.isArray(raw.languages)
    ? raw.languages.filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
    : [];
  const formats = Array.isArray(raw.formats)
    ? raw.formats.filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
    : [];

  return {
    ok: true,
    data: {
      name:
        typeof raw.name === 'string' && raw.name.trim()
          ? raw.name.trim().slice(0, 200)
          : generateAlertName({ movieTitle, formats, cityId: raw.cityId }),
      movieId: typeof raw.movieId === 'string' && raw.movieId.trim() ? raw.movieId.trim() : null,
      movieTitle,
      providerSelection: raw.providerSelection,
      cityId: raw.cityId,
      theatreId:
        typeof raw.theatreId === 'string' && raw.theatreId.trim() ? raw.theatreId.trim() : null,
      dateType,
      targetDate: raw.targetDate,
      timeWindow,
      languages,
      formats,
      channels: {
        email: emailEnabled,
        emailAddress,
        push: Boolean(raw.channels?.push),
      },
    },
  };
}

export function validateUserSettingsPatch(
  incoming: Partial<UserSettings>,
  fallback: UserSettings,
): ValidationResult<UserSettings> {
  const name =
    incoming.name !== undefined ? String(incoming.name).trim().slice(0, 120) : fallback.name;
  const email =
    incoming.email !== undefined ? String(incoming.email).trim().slice(0, 200) : fallback.email;

  if (email && !EMAIL_RE.test(email)) {
    return { ok: false, error: 'Please enter a valid email address.' };
  }

  const preferredCityId = incoming.preferredCityId ?? fallback.preferredCityId;
  if (!INDIAN_CITIES.some((c) => c.id === preferredCityId)) {
    return { ok: false, error: 'Please select a valid Indian city.' };
  }

  const quietStart = incoming.quietHours?.start ?? fallback.quietHours.start;
  const quietEnd = incoming.quietHours?.end ?? fallback.quietHours.end;
  if (!TIME_RE.test(quietStart) || !TIME_RE.test(quietEnd)) {
    return { ok: false, error: 'Quiet hours must use valid HH:mm times.' };
  }

  return {
    ok: true,
    data: {
      name,
      email,
      preferredCityId,
      defaultChannels: {
        email:
          typeof incoming.defaultChannels?.email === 'boolean'
            ? incoming.defaultChannels.email
            : fallback.defaultChannels.email,
        push:
          typeof incoming.defaultChannels?.push === 'boolean'
            ? incoming.defaultChannels.push
            : fallback.defaultChannels.push,
      },
      quietHours: {
        enabled:
          typeof incoming.quietHours?.enabled === 'boolean'
            ? incoming.quietHours.enabled
            : fallback.quietHours.enabled,
        start: quietStart,
        end: quietEnd,
      },
      autoCheckEnabled:
        typeof incoming.autoCheckEnabled === 'boolean'
          ? incoming.autoCheckEnabled
          : fallback.autoCheckEnabled,
    },
  };
}

export function validateAuthCredentials(raw: {
  email?: unknown;
  password?: unknown;
  passwordConfirm?: unknown;
  name?: unknown;
}, mode: 'login' | 'register'): ValidationResult<{
  email: string;
  password: string;
  passwordConfirm?: string;
  name?: string;
}> {
  const email = typeof raw.email === 'string' ? raw.email.trim().toLowerCase() : '';
  const password = typeof raw.password === 'string' ? raw.password : '';

  if (!EMAIL_RE.test(email)) {
    return { ok: false, error: 'Please enter a valid email address.' };
  }

  if (password.length < 8) {
    return { ok: false, error: 'Password must be at least 8 characters long.' };
  }

  if (mode === 'register') {
    const passwordConfirm =
      typeof raw.passwordConfirm === 'string' ? raw.passwordConfirm : password;
    if (password !== passwordConfirm) {
      return { ok: false, error: 'Passwords do not match.' };
    }
    const name = typeof raw.name === 'string' ? raw.name.trim().slice(0, 120) : '';
    return { ok: true, data: { email, password, passwordConfirm, name } };
  }

  return { ok: true, data: { email, password } };
}
