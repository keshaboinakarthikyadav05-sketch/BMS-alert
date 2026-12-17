import 'dotenv/config';

export interface PartnerProviderConfig {
  apiBaseUrl: string;
  apiKey: string;
  partnerId: string;
  healthPath: string;
  showtimesPath: string;
}

export interface PocketBaseConfig {
  url: string;
  superuserEmail: string;
  superuserPassword: string;
}

export interface WorkerConfig {
  pollIntervalMs: number;
  minAlertCheckGapMs: number;
  healthPort: number | null;
}

export interface NotificationIntegrationConfig {
  emailProviderApiKey: string;
  emailFromAddress: string;
  pushVapidPublicKey: string;
  pushVapidPrivateKey: string;
  pushVapidSubject: string;
}

export interface ServerConfig {
  port: number;
  nodeEnv: string;
  corsOrigins: string[];
  pocketbase: PocketBaseConfig;
  worker: WorkerConfig;
  notifications: NotificationIntegrationConfig;
  requestTimeoutMs: number;
  minRequestIntervalMs: number;
  providers: {
    bookmyshow: PartnerProviderConfig;
    district: PartnerProviderConfig;
  };
}

function clampInt(
  raw: string | undefined,
  fallback: number,
  min: number,
  max: number,
): number {
  const parsed = Number.parseInt(raw ?? '', 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

function parseOrigins(raw: string | undefined): string[] {
  return (raw ?? '')
    .split(',')
    .map((s) => s.trim().replace(/\/+$/, ''))
    .filter(Boolean);
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): ServerConfig {
  const port = clampInt(env.PORT, 3001, 0, 65535);
  const nodeEnv = env.NODE_ENV ?? 'development';

  const appOrigins = parseOrigins(env.APP_ORIGINS);
  const legacyCors = parseOrigins(env.CORS_ORIGIN);
  const defaultDevOrigins =
    nodeEnv === 'development'
      ? ['http://localhost:5173', 'http://127.0.0.1:5173']
      : [];
  const corsOrigins = Array.from(
    new Set([...appOrigins, ...legacyCors, ...defaultDevOrigins]),
  );

  const requestTimeoutMs = clampInt(
    env.PROVIDER_REQUEST_TIMEOUT_MS,
    8000,
    500,
    30000,
  );
  const minRequestIntervalMs = clampInt(
    env.PROVIDER_MIN_REQUEST_INTERVAL_MS,
    2000,
    0,
    60000,
  );

  const pollIntervalMs = clampInt(
    env.WORKER_POLL_INTERVAL_MS,
    60000,
    5000,
    3600000,
  );
  const minAlertCheckGapMs = clampInt(
    env.WORKER_MIN_ALERT_CHECK_GAP_MS,
    45000,
    0,
    3600000,
  );
  const rawHealthPort = env.WORKER_HEALTH_PORT?.trim();
  const healthPort = rawHealthPort
    ? clampInt(rawHealthPort, 3002, 1, 65535)
    : null;

  return {
    port,
    nodeEnv,
    corsOrigins,
    pocketbase: {
      url: (env.POCKETBASE_URL ?? 'http://127.0.0.1:8090')
        .trim()
        .replace(/\/+$/, ''),
      superuserEmail: (env.POCKETBASE_SUPERUSER_EMAIL ?? '').trim(),
      superuserPassword: env.POCKETBASE_SUPERUSER_PASSWORD ?? '',
    },
    worker: {
      pollIntervalMs,
      minAlertCheckGapMs,
      healthPort,
    },
    notifications: {
      emailProviderApiKey: (env.EMAIL_PROVIDER_API_KEY ?? '').trim(),
      emailFromAddress: (env.EMAIL_FROM_ADDRESS ?? '').trim(),
      pushVapidPublicKey: (env.PUSH_VAPID_PUBLIC_KEY ?? '').trim(),
      pushVapidPrivateKey: (env.PUSH_VAPID_PRIVATE_KEY ?? '').trim(),
      pushVapidSubject: (env.PUSH_VAPID_SUBJECT ?? '').trim(),
    },
    requestTimeoutMs,
    minRequestIntervalMs,
    providers: {
      bookmyshow: {
        apiBaseUrl: (env.BOOKMYSHOW_API_BASE_URL ?? '').trim(),
        apiKey: (env.BOOKMYSHOW_API_KEY ?? '').trim(),
        partnerId: (env.BOOKMYSHOW_PARTNER_ID ?? '').trim(),
        healthPath: (env.BOOKMYSHOW_HEALTH_PATH ?? '').trim(),
        showtimesPath: (env.BOOKMYSHOW_SHOWTIMES_PATH ?? '').trim(),
      },
      district: {
        apiBaseUrl: (env.DISTRICT_API_BASE_URL ?? '').trim(),
        apiKey: (env.DISTRICT_API_KEY ?? '').trim(),
        partnerId: (env.DISTRICT_PARTNER_ID ?? '').trim(),
        healthPath: (env.DISTRICT_HEALTH_PATH ?? '').trim(),
        showtimesPath: (env.DISTRICT_SHOWTIMES_PATH ?? '').trim(),
      },
    },
  };
}

export function validatePocketBaseConfig(cfg: PocketBaseConfig): string[] {
  const missing: string[] = [];
  if (!cfg.url) {
    missing.push('POCKETBASE_URL');
  } else {
    try {
      const parsed = new URL(cfg.url);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        missing.push('POCKETBASE_URL (must be http:// or https://)');
      }
    } catch {
      missing.push('POCKETBASE_URL (invalid URL)');
    }
  }
  if (!cfg.superuserEmail) missing.push('POCKETBASE_SUPERUSER_EMAIL');
  if (!cfg.superuserPassword) missing.push('POCKETBASE_SUPERUSER_PASSWORD');
  return missing;
}

export function validateProviderConfig(
  prefix: 'BOOKMYSHOW' | 'DISTRICT',
  cfg: PartnerProviderConfig,
): string[] {
  const missing: string[] = [];

  if (!cfg.apiBaseUrl) {
    missing.push(`${prefix}_API_BASE_URL`);
  } else {
    try {
      const parsed = new URL(cfg.apiBaseUrl);
      const isLocal =
        parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost';
      if (
        parsed.protocol !== 'https:' &&
        !(parsed.protocol === 'http:' && isLocal)
      ) {
        missing.push(`${prefix}_API_BASE_URL (must use https://)`);
      }
    } catch {
      missing.push(`${prefix}_API_BASE_URL (invalid URL)`);
    }
  }

  if (!cfg.apiKey) {
    missing.push(`${prefix}_API_KEY`);
  }

  if (!cfg.healthPath || !cfg.healthPath.startsWith('/')) {
    missing.push(`${prefix}_HEALTH_PATH`);
  }

  if (!cfg.showtimesPath || !cfg.showtimesPath.startsWith('/')) {
    missing.push(`${prefix}_SHOWTIMES_PATH`);
  }

  return missing;
}
