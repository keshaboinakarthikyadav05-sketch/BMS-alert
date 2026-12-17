import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { INDIAN_CITIES, INDIAN_THEATRES } from '../shared/catalog.js';
import type {
  Alert,
  AppBootstrapResponse,
  BookingProvider,
  CreateAlertInput,
  UserSettings,
} from '../shared/types.js';
import { BookMyShowPartnerAdapter } from './adapters/bookmyshow.js';
import type { AdapterRegistry } from './adapters/bookingSource.js';
import { DistrictPartnerAdapter } from './adapters/district.js';
import type { ServerConfig } from './config.js';
import { AlertMonitor } from './monitor.js';
import { JsonStore, resolveCityName, resolveTheatreName } from './store.js';

function validateAlertInput(body: Partial<CreateAlertInput>): string | null {
  if (!body.movieTitle || !body.movieTitle.trim()) {
    return 'Please enter a movie title.';
  }
  if (
    !body.providerSelection ||
    !['bookmyshow', 'district', 'both'].includes(body.providerSelection)
  ) {
    return 'Please choose BookMyShow, District, or both.';
  }
  if (!body.cityId || !INDIAN_CITIES.some((c) => c.id === body.cityId)) {
    return 'Please select a valid Indian city.';
  }
  if (!body.targetDate || !/^\d{4}-\d{2}-\d{2}$/.test(body.targetDate)) {
    return 'Please select a valid show date.';
  }
  if (
    body.channels?.email &&
    (!body.channels.emailAddress || !body.channels.emailAddress.includes('@'))
  ) {
    return 'Please enter a valid email address when email notifications are enabled.';
  }
  return null;
}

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

export interface CreateAppOptions {
  adapters?: AdapterRegistry;
  skipInitialHealthCheck?: boolean;
}

export async function createApp(
  config: ServerConfig,
  options: CreateAppOptions = {},
) {
  const store = new JsonStore(config.dataFile);
  await store.init();

  const adapters: AdapterRegistry = options.adapters ?? {
    bookmyshow: new BookMyShowPartnerAdapter({
      config: config.providers.bookmyshow,
      timeoutMs: config.requestTimeoutMs,
      minRequestIntervalMs: config.minRequestIntervalMs,
    }),
    district: new DistrictPartnerAdapter({
      config: config.providers.district,
      timeoutMs: config.requestTimeoutMs,
      minRequestIntervalMs: config.minRequestIntervalMs,
    }),
  };

  const monitor = new AlertMonitor(store, adapters);
  if (!options.skipInitialHealthCheck) {
    await monitor.runProviderHealthChecks();
  }

  const app = express();
  app.use(express.json({ limit: '1mb' }));

  // Allow cross-origin requests from configured frontend origins (e.g. Vercel -> Render)
  app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (origin && config.corsOrigins.length > 0) {
      const normalized = origin.replace(/\/+$/, '');
      if (config.corsOrigins.includes('*')) {
        res.setHeader('Access-Control-Allow-Origin', '*');
      } else if (config.corsOrigins.includes(normalized)) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Vary', 'Origin');
      }
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PATCH,PUT,DELETE,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.get('/api/health', (_req, res) => {
    const integration = monitor.getIntegrationStatus();
    res.json({
      ok: true,
      integration,
      timestamp: new Date().toISOString(),
    });
  });

  app.post('/api/providers/health', async (req, res) => {
    const { provider } = (req.body ?? {}) as { provider?: BookingProvider };
    if (provider && provider !== 'bookmyshow' && provider !== 'district') {
      res.status(400).json({ error: 'Invalid provider name.' });
      return;
    }
    const integration = await monitor.runProviderHealthChecks(provider);
    res.json({ integration });
  });

  app.get('/api/bootstrap', async (_req, res) => {
    const state = await store.init();
    const payload: AppBootstrapResponse = {
      integration: monitor.getIntegrationStatus(),
      cities: INDIAN_CITIES,
      theatres: INDIAN_THEATRES,
      alerts: state.alerts,
      notifications: state.notifications,
      settings: state.settings,
    };
    res.json(payload);
  });

  app.post('/api/alerts', async (req, res) => {
    const body = req.body as Partial<CreateAlertInput>;
    const validationError = validateAlertInput(body);
    if (validationError) {
      res.status(400).json({ error: validationError });
      return;
    }

    const nowIso = new Date().toISOString();
    const cityId = body.cityId!;
    const theatreId = body.theatreId ?? null;
    const movieTitle = body.movieTitle!.trim();
    const formats = Array.isArray(body.formats) ? body.formats : [];
    const languages = Array.isArray(body.languages) ? body.languages : [];

    const alert: Alert = {
      id: `alert-${crypto.randomUUID().slice(0, 8)}`,
      name:
        body.name?.trim() || generateAlertName({ movieTitle, formats, cityId }),
      movieId: body.movieId ?? null,
      movieTitle,
      providerSelection: body.providerSelection!,
      cityId,
      cityName: resolveCityName(cityId),
      theatreId,
      theatreName: resolveTheatreName(theatreId, cityId),
      dateType: body.dateType ?? 'opening_day',
      targetDate: body.targetDate!,
      timeWindow: body.timeWindow ?? 'any',
      languages,
      formats,
      channels: {
        email: Boolean(body.channels?.email),
        emailAddress: body.channels?.emailAddress?.trim() ?? '',
        push: Boolean(body.channels?.push),
        telegramConnected: false,
      },
      status: 'watching',
      statusReason: 'Created; queued for provider check',
      lastCheckedAt: null,
      lastSuccessfulCheckAt: null,
      lastError: null,
      createdAt: nowIso,
      updatedAt: nowIso,
      matchedShows: [],
      notifiedShowKeys: [],
    };

    await store.update((state) => {
      state.alerts.unshift(alert);
    });

    const summary = await monitor.checkAlerts(alert.id);
    const updatedAlert = summary.alerts.find((a) => a.id === alert.id) ?? alert;

    res.status(201).json({
      alert: updatedAlert,
      newNotifications: summary.newNotifications,
      integration: summary.integration,
    });
  });

  app.patch('/api/alerts/:id', async (req, res) => {
    const { id } = req.params;
    const patch = req.body as Partial<CreateAlertInput> & {
      status?: 'watching' | 'paused';
    };
    const state = await store.init();
    const existing = state.alerts.find((a) => a.id === id);

    if (!existing) {
      res.status(404).json({ error: 'Alert not found.' });
      return;
    }

    if (patch.status && Object.keys(patch).length === 1) {
      await store.update((s) => {
        const target = s.alerts.find((a) => a.id === id);
        if (!target) return;
        target.status = patch.status!;
        target.statusReason =
          patch.status === 'paused'
            ? 'Monitoring paused by user'
            : 'Monitoring resumed';
        target.updatedAt = new Date().toISOString();
      });

      if (patch.status === 'watching') {
        const summary = await monitor.checkAlerts(id);
        const updated = summary.alerts.find((a) => a.id === id);
        res.json({
          alert: updated,
          newNotifications: summary.newNotifications,
          integration: summary.integration,
        });
        return;
      }

      const latest = store.getState().alerts.find((a) => a.id === id);
      res.json({
        alert: latest,
        newNotifications: [],
        integration: monitor.getIntegrationStatus(),
      });
      return;
    }

    const mergedInput: Partial<CreateAlertInput> = {
      name: patch.name ?? existing.name,
      movieId: patch.movieId !== undefined ? patch.movieId : existing.movieId,
      movieTitle: patch.movieTitle ?? existing.movieTitle,
      providerSelection: patch.providerSelection ?? existing.providerSelection,
      cityId: patch.cityId ?? existing.cityId,
      theatreId:
        patch.theatreId !== undefined ? patch.theatreId : existing.theatreId,
      dateType: patch.dateType ?? existing.dateType,
      targetDate: patch.targetDate ?? existing.targetDate,
      timeWindow: patch.timeWindow ?? existing.timeWindow,
      languages: patch.languages ?? existing.languages,
      formats: patch.formats ?? existing.formats,
      channels: patch.channels ?? {
        email: existing.channels.email,
        emailAddress: existing.channels.emailAddress,
        push: existing.channels.push,
      },
    };

    const validationError = validateAlertInput(mergedInput);
    if (validationError) {
      res.status(400).json({ error: validationError });
      return;
    }

    await store.update((s) => {
      const target = s.alerts.find((a) => a.id === id);
      if (!target) return;

      const cityId = mergedInput.cityId!;
      const theatreId = mergedInput.theatreId ?? null;
      const movieTitle = mergedInput.movieTitle!.trim();

      target.name =
        mergedInput.name?.trim() ||
        generateAlertName({
          movieTitle,
          formats: mergedInput.formats,
          cityId,
        });
      target.movieId = mergedInput.movieId ?? null;
      target.movieTitle = movieTitle;
      target.providerSelection = mergedInput.providerSelection!;
      target.cityId = cityId;
      target.cityName = resolveCityName(cityId);
      target.theatreId = theatreId;
      target.theatreName = resolveTheatreName(theatreId, cityId);
      target.dateType = mergedInput.dateType ?? target.dateType;
      target.targetDate = mergedInput.targetDate!;
      target.timeWindow = mergedInput.timeWindow ?? 'any';
      target.languages = mergedInput.languages ?? [];
      target.formats = mergedInput.formats ?? [];
      target.channels = {
        email: Boolean(mergedInput.channels?.email),
        emailAddress: mergedInput.channels?.emailAddress?.trim() ?? '',
        push: Boolean(mergedInput.channels?.push),
        telegramConnected: false,
      };
      target.updatedAt = new Date().toISOString();
      if (target.status === 'expired' || target.status === 'needs_attention') {
        target.status = 'watching';
      }
    });

    const summary = await monitor.checkAlerts(id);
    const updated = summary.alerts.find((a) => a.id === id);
    res.json({
      alert: updated,
      newNotifications: summary.newNotifications,
      integration: summary.integration,
    });
  });

  app.delete('/api/alerts/:id', async (req, res) => {
    const { id } = req.params;
    let deleted = false;
    await store.update((state) => {
      const before = state.alerts.length;
      state.alerts = state.alerts.filter((a) => a.id !== id);
      deleted = state.alerts.length < before;
    });

    if (!deleted) {
      res.status(404).json({ error: 'Alert not found.' });
      return;
    }
    res.json({ ok: true });
  });

  app.post('/api/alerts/check', async (req, res) => {
    const { alertId } = (req.body ?? {}) as { alertId?: string };
    const summary = await monitor.checkAlerts(alertId);
    res.json(summary);
  });

  app.patch('/api/notifications/:id', async (req, res) => {
    const { id } = req.params;
    const { read } = (req.body ?? {}) as { read?: boolean };
    let found = false;

    await store.update((state) => {
      const item = state.notifications.find((n) => n.id === id);
      if (item) {
        found = true;
        item.read = Boolean(read);
      }
    });

    if (!found) {
      res.status(404).json({ error: 'Notification not found.' });
      return;
    }

    res.json({ notifications: store.getState().notifications });
  });

  app.post('/api/notifications/mark-all-read', async (_req, res) => {
    await store.update((state) => {
      for (const n of state.notifications) {
        n.read = true;
      }
    });
    res.json({ notifications: store.getState().notifications });
  });

  app.put('/api/settings', async (req, res) => {
    const incoming = req.body as Partial<UserSettings>;
    await store.update((state) => {
      state.settings = {
        name:
          incoming.name !== undefined
            ? incoming.name.trim()
            : state.settings.name,
        email:
          incoming.email !== undefined
            ? incoming.email.trim()
            : state.settings.email,
        preferredCityId:
          incoming.preferredCityId ?? state.settings.preferredCityId,
        defaultChannels:
          incoming.defaultChannels ?? state.settings.defaultChannels,
        quietHours: incoming.quietHours ?? state.settings.quietHours,
        autoCheckEnabled:
          typeof incoming.autoCheckEnabled === 'boolean'
            ? incoming.autoCheckEnabled
            : state.settings.autoCheckEnabled,
      };
    });
    res.json({ settings: store.getState().settings });
  });

  const distDir = path.resolve(process.cwd(), 'dist');
  const distIndex = path.join(distDir, 'index.html');
  if (config.nodeEnv === 'production' && fs.existsSync(distIndex)) {
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(distIndex);
    });
  } else {
    app.get('/', (_req, res) => {
      res.json({
        service: 'firstshow-api',
        ok: true,
        health: '/api/health',
      });
    });
  }

  return { app, store, monitor, adapters };
}
