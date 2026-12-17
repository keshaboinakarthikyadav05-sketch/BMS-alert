import express, {
  type NextFunction,
  type Request,
  type Response,
} from 'express';
import {
  INDIAN_CITIES,
  INDIAN_THEATRES,
  generateAlertName,
  resolveCityName,
  resolveTheatreName,
  validateAuthCredentials,
  validateCreateAlertInput,
  validateUserSettingsPatch,
} from '@firstshow/shared';
import type {
  AppBootstrapResponse,
  AuthUser,
  BookingProvider,
  CreateAlertInput,
  UserSettings,
} from '@firstshow/shared';
import type { AdapterRegistry } from './adapters/bookingSource.js';
import { BookMyShowPartnerAdapter } from './adapters/bookmyshow.js';
import { DistrictPartnerAdapter } from './adapters/district.js';
import type { ServerConfig } from './config.js';
import { logError, logInfo, logWarn } from './lib/logger.js';
import { NotificationDispatcher } from './lib/notifications.js';
import { PocketBaseStore } from './lib/pocketbaseStore.js';
import type { AppStore } from './lib/store.js';
import { AlertMonitor } from './monitor.js';

interface AuthenticatedRequest extends Request {
  authUser?: AuthUser;
}

export interface CreateAppOptions {
  store?: AppStore;
  adapters?: AdapterRegistry;
  dispatcher?: NotificationDispatcher;
  skipInitialHealthCheck?: boolean;
}

function extractBearerToken(req: Request): string | null {
  const auth = req.headers.authorization;
  if (!auth || typeof auth !== 'string') return null;
  const match = /^Bearer\s+(.+)$/i.exec(auth.trim());
  return match ? match[1].trim() : null;
}

export async function createApp(
  config: ServerConfig,
  options: CreateAppOptions = {},
) {
  const store: AppStore =
    options.store ?? new PocketBaseStore(config.pocketbase);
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

  const dispatcher =
    options.dispatcher ?? new NotificationDispatcher(config.notifications);
  const monitor = new AlertMonitor(store, adapters, dispatcher);

  if (!options.skipInitialHealthCheck) {
    await monitor.runProviderHealthChecks();
  }

  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));

  // Request summary logging without sensitive headers or payloads
  app.use((req, res, next) => {
    const start = Date.now();
    res.on('finish', () => {
      if (req.path === '/api/health') return;
      logInfo('HTTP request', {
        method: req.method,
        path: req.path,
        status: res.statusCode,
        durationMs: Date.now() - start,
      });
    });
    next();
  });

  // Explicit CORS allowlist (Vercel production domain + configured dev URLs)
  app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (origin) {
      const normalized = origin.replace(/\/+$/, '');
      if (config.corsOrigins.includes(normalized)) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Vary', 'Origin');
        res.setHeader(
          'Access-Control-Allow-Methods',
          'GET,POST,PATCH,PUT,DELETE,OPTIONS',
        );
        res.setHeader(
          'Access-Control-Allow-Headers',
          'Content-Type,Authorization',
        );
      }
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  async function requireAuth(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction,
  ): Promise<void> {
    const token = extractBearerToken(req);
    if (!token) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const user = await store.verifyUserToken(token);
    if (!user) {
      res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
      return;
    }
    req.authUser = user;
    next();
  }

  // Render health check endpoint (includes PocketBase connectivity)
  app.get('/api/health', async (_req, res) => {
    const dbOk = await store.ping();
    const integration = monitor.getIntegrationStatus();
    const monitorStatus = dbOk
      ? await store.getLatestWorkerStatus()
      : {
          workerLastRunAt: null,
          workerLastStatus: 'idle' as const,
          workerLastCheckedCount: 0,
          workerLastError: 'Database unreachable',
        };

    res.status(dbOk ? 200 : 503).json({
      ok: dbOk,
      database: dbOk ? 'connected' : 'unreachable',
      integration,
      monitor: monitorStatus,
      timestamp: new Date().toISOString(),
    });
  });

  // Authentication endpoints backed by PocketBase users collection
  app.post('/api/auth/register', async (req, res, next) => {
    try {
      const validation = validateAuthCredentials(req.body ?? {}, 'register');
      if (!validation.ok) {
        res.status(400).json({ error: validation.error });
        return;
      }

      const auth = await store.registerUser({
        email: validation.data.email,
        password: validation.data.password,
        passwordConfirm: validation.data.passwordConfirm ?? validation.data.password,
        name: validation.data.name,
      });

      res.status(201).json(auth);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to register user.';
      if (/unique|already|exists|failed to create/i.test(message)) {
        res.status(409).json({
          error: 'An account with that email address already exists.',
        });
        return;
      }
      next(err);
    }
  });

  app.post('/api/auth/login', async (req, res) => {
    const validation = validateAuthCredentials(req.body ?? {}, 'login');
    if (!validation.ok) {
      res.status(400).json({ error: validation.error });
      return;
    }

    try {
      const auth = await store.loginUser({
        email: validation.data.email,
        password: validation.data.password,
      });
      res.json(auth);
    } catch {
      logWarn('Failed sign-in attempt', { email: validation.data.email });
      res.status(401).json({ error: 'Invalid email or password.' });
    }
  });

  app.get(
    '/api/auth/me',
    requireAuth,
    (req: AuthenticatedRequest, res: Response) => {
      res.json({ user: req.authUser });
    },
  );

  // Provider health check (authenticated)
  app.post(
    '/api/providers/health',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const { provider } = (req.body ?? {}) as { provider?: BookingProvider };
      if (provider && provider !== 'bookmyshow' && provider !== 'district') {
        res.status(400).json({ error: 'Invalid provider name.' });
        return;
      }
      const integration = await monitor.runProviderHealthChecks(provider);
      res.json({ integration });
    },
  );

  // Authenticated bootstrap payload (strictly scoped to current user)
  app.get(
    '/api/bootstrap',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const user = req.authUser!;
      const [alerts, notifications, settings, monitorStatus] = await Promise.all([
        store.listAlertsForUser(user.id),
        store.listNotificationsForUser(user.id),
        store.getSettingsForUser(user.id),
        store.getLatestWorkerStatus(),
      ]);

      const payload: AppBootstrapResponse = {
        user,
        integration: monitor.getIntegrationStatus(),
        monitor: monitorStatus,
        cities: INDIAN_CITIES,
        theatres: INDIAN_THEATRES,
        alerts,
        notifications,
        settings,
      };
      res.json(payload);
    },
  );

  // Create alert (ownership assigned server-side to req.authUser.id)
  app.post(
    '/api/alerts',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const user = req.authUser!;
      const validation = validateCreateAlertInput(
        (req.body ?? {}) as Partial<CreateAlertInput>,
      );
      if (!validation.ok) {
        res.status(400).json({ error: validation.error });
        return;
      }

      const alert = await store.createAlertForUser(user.id, validation.data);
      const summary = await monitor.checkAlerts({
        userId: user.id,
        alertId: alert.id,
        source: 'api',
      });
      const updatedAlert =
        summary.alerts.find((a) => a.id === alert.id) ?? alert;

      res.status(201).json({
        alert: updatedAlert,
        newNotifications: summary.newNotifications,
        integration: summary.integration,
      });
    },
  );

  // Update alert (ownership verified on every call)
  app.patch(
    '/api/alerts/:id',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const user = req.authUser!;
      const id = String(req.params.id);
      const existing = await store.getAlertForUser(user.id, id);
      if (!existing) {
        res.status(404).json({ error: 'Alert not found.' });
        return;
      }

      const patch = (req.body ?? {}) as Partial<CreateAlertInput> & {
        status?: 'watching' | 'paused';
      };

      if (patch.status && Object.keys(patch).length === 1) {
        if (patch.status !== 'watching' && patch.status !== 'paused') {
          res.status(400).json({ error: 'Invalid status transition.' });
          return;
        }

        const updated = await store.updateAlertForUser(user.id, id, {
          status: patch.status,
          statusReason:
            patch.status === 'paused'
              ? 'Monitoring paused by user'
              : 'Monitoring resumed',
        });

        if (patch.status === 'watching') {
          const summary = await monitor.checkAlerts({
            userId: user.id,
            alertId: id,
            source: 'api',
          });
          res.json({
            alert: summary.alerts.find((a) => a.id === id) ?? updated,
            newNotifications: summary.newNotifications,
            integration: summary.integration,
          });
          return;
        }

        res.json({
          alert: updated,
          newNotifications: [],
          integration: monitor.getIntegrationStatus(),
        });
        return;
      }

      const mergedRaw: Partial<CreateAlertInput> = {
        name: patch.name ?? existing.name,
        movieId: patch.movieId !== undefined ? patch.movieId : existing.movieId,
        movieTitle: patch.movieTitle ?? existing.movieTitle,
        providerSelection:
          patch.providerSelection ?? existing.providerSelection,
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

      const validation = validateCreateAlertInput(mergedRaw);
      if (!validation.ok) {
        res.status(400).json({ error: validation.error });
        return;
      }

      const data = validation.data;
      await store.updateAlertForUser(user.id, id, {
        name:
          data.name?.trim() ||
          generateAlertName({
            movieTitle: data.movieTitle,
            formats: data.formats,
            cityId: data.cityId,
          }),
        movieId: data.movieId ?? null,
        movieTitle: data.movieTitle,
        providerSelection: data.providerSelection,
        cityId: data.cityId,
        cityName: resolveCityName(data.cityId),
        theatreId: data.theatreId ?? null,
        theatreName: resolveTheatreName(data.theatreId ?? null, data.cityId),
        dateType: data.dateType,
        targetDate: data.targetDate,
        timeWindow: data.timeWindow,
        languages: data.languages,
        formats: data.formats,
        channels: {
          email: data.channels.email,
          emailAddress: data.channels.emailAddress,
          push: data.channels.push,
          telegramConnected: false,
        },
        ...(existing.status === 'expired' ||
        existing.status === 'needs_attention'
          ? { status: 'watching' as const }
          : {}),
      });

      const summary = await monitor.checkAlerts({
        userId: user.id,
        alertId: id,
        source: 'api',
      });
      res.json({
        alert: summary.alerts.find((a) => a.id === id),
        newNotifications: summary.newNotifications,
        integration: summary.integration,
      });
    },
  );

  // Delete alert (ownership verified)
  app.delete(
    '/api/alerts/:id',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const user = req.authUser!;
      const deleted = await store.deleteAlertForUser(
        user.id,
        String(req.params.id),
      );
      if (!deleted) {
        res.status(404).json({ error: 'Alert not found.' });
        return;
      }
      res.json({ ok: true });
    },
  );

  // Manual check trigger (scoped strictly to req.authUser.id)
  app.post(
    '/api/alerts/check',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const user = req.authUser!;
      const { alertId } = (req.body ?? {}) as { alertId?: string };

      if (alertId) {
        const owned = await store.getAlertForUser(user.id, alertId);
        if (!owned) {
          res.status(404).json({ error: 'Alert not found.' });
          return;
        }
      }

      const summary = await monitor.checkAlerts({
        userId: user.id,
        alertId,
        source: 'api',
      });
      res.json(summary);
    },
  );

  // Toggle read status on user-owned notification
  app.patch(
    '/api/notifications/:id',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const user = req.authUser!;
      const { read } = (req.body ?? {}) as { read?: boolean };
      const updated = await store.setNotificationReadForUser(
        user.id,
        String(req.params.id),
        Boolean(read),
      );
      if (!updated) {
        res.status(404).json({ error: 'Notification not found.' });
        return;
      }
      const notifications = await store.listNotificationsForUser(user.id);
      res.json({ notifications });
    },
  );

  app.post(
    '/api/notifications/mark-all-read',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const user = req.authUser!;
      await store.markAllNotificationsReadForUser(user.id);
      const notifications = await store.listNotificationsForUser(user.id);
      res.json({ notifications });
    },
  );

  app.put(
    '/api/settings',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const user = req.authUser!;
      const current = await store.getSettingsForUser(user.id);
      const validation = validateUserSettingsPatch(
        (req.body ?? {}) as Partial<UserSettings>,
        current,
      );
      if (!validation.ok) {
        res.status(400).json({ error: validation.error });
        return;
      }
      const settings = await store.upsertSettingsForUser(
        user.id,
        validation.data,
      );
      res.json({ settings });
    },
  );

  app.get('/', (_req, res) => {
    res.json({
      service: 'firstshow-api',
      ok: true,
      health: '/api/health',
    });
  });

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    logError('Unhandled API error', {
      error: err instanceof Error ? err.message : 'Unknown error',
    });
    res.status(500).json({ error: 'Internal server error.' });
  });

  return { app, store, monitor, adapters };
}
