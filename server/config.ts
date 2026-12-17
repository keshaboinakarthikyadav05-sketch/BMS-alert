import path from 'node:path';

export interface PartnerProviderConfig {
  apiBaseUrl: string;
  apiKey: string;
  partnerId: string;
  healthPath: string;
  showtimesPath: string;
}

export interface ServerConfig {
  port: number;
  nodeEnv: string;
  dataFile: string;
  corsOrigins: string[];
  requestTimeoutMs: number;
  minRequestIntervalMs: number;
  providers: {
    bookmyshow: PartnerProviderConfig;
    district: PartnerProviderConfig;
  };
}

function clampInt(raw: string | undefined, fallback: number, min: number, max: number): number {
  const parsed = Number.parseInt(raw ?? '', 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

export function loadConfig(): ServerConfig {
  const port = clampInt(process.env.PORT, 3001, 0, 65535);
  const nodeEnv = process.env.NODE_ENV ?? 'development';
  const dataFile = path.resolve(process.cwd(), process.env.DATA_FILE ?? './data/store.json');
  const corsOrigins = (process.env.CORS_ORIGIN ?? '')
    .split(',')
    .map((s) => s.trim().replace(/\/+$/, ''))
    .filter(Boolean);
  const requestTimeoutMs = clampInt(process.env.PROVIDER_REQUEST_TIMEOUT_MS, 8000, 500, 30000);
  const minRequestIntervalMs = clampInt(
    process.env.PROVIDER_MIN_REQUEST_INTERVAL_MS,
    2000,
    0,
    60000,
  );

  return {
    port,
    nodeEnv,
    dataFile,
    corsOrigins,
    requestTimeoutMs,
    minRequestIntervalMs,
    providers: {
      bookmyshow: {
        apiBaseUrl: (process.env.BOOKMYSHOW_API_BASE_URL ?? '').trim(),
        apiKey: (process.env.BOOKMYSHOW_API_KEY ?? '').trim(),
        partnerId: (process.env.BOOKMYSHOW_PARTNER_ID ?? '').trim(),
        healthPath: (process.env.BOOKMYSHOW_HEALTH_PATH ?? '').trim(),
        showtimesPath: (process.env.BOOKMYSHOW_SHOWTIMES_PATH ?? '').trim(),
      },
      district: {
        apiBaseUrl: (process.env.DISTRICT_API_BASE_URL ?? '').trim(),
        apiKey: (process.env.DISTRICT_API_KEY ?? '').trim(),
        partnerId: (process.env.DISTRICT_PARTNER_ID ?? '').trim(),
        healthPath: (process.env.DISTRICT_HEALTH_PATH ?? '').trim(),
        showtimesPath: (process.env.DISTRICT_SHOWTIMES_PATH ?? '').trim(),
      },
    },
  };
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
      const isLocal = parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost';
      if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && isLocal)) {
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
