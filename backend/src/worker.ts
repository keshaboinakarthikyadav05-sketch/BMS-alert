import http from 'node:http';
import { BookMyShowPartnerAdapter } from './adapters/bookmyshow.js';
import { DistrictPartnerAdapter } from './adapters/district.js';
import { loadConfig } from './config.js';
import { logError, logInfo } from './lib/logger.js';
import { NotificationDispatcher } from './lib/notifications.js';
import { PocketBaseStore } from './lib/pocketbaseStore.js';
import { AlertMonitor } from './monitor.js';

const config = loadConfig();
const store = new PocketBaseStore(config.pocketbase);
await store.init();

const adapters = {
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

const dispatcher = new NotificationDispatcher(config.notifications);
const monitor = new AlertMonitor(store, adapters, dispatcher);

let stopping = false;
let currentCycle: Promise<void> | null = null;
let lastCycleFinishedAt: string | null = null;
let lastCycleError: string | null = null;

async function executeCycle(): Promise<void> {
  if (stopping) return;
  try {
    const summary = await monitor.runWorkerCycle({
      minAlertCheckGapMs: config.worker.minAlertCheckGapMs,
    });
    lastCycleFinishedAt = new Date().toISOString();
    lastCycleError = null;
    logInfo('Worker check cycle completed', {
      checkedCount: summary.checkedCount,
      skippedCount: summary.skippedCount,
      newNotifications: summary.newNotifications.length,
      bookmyshow: summary.integration.providers.bookmyshow.status,
      district: summary.integration.providers.district.status,
    });
  } catch (err) {
    lastCycleError =
      err instanceof Error ? err.message : 'Worker cycle error';
    logError('Worker check cycle failed', { error: lastCycleError });
  }
}

logInfo('FirstShow background monitoring worker started', {
  pollIntervalMs: config.worker.pollIntervalMs,
  minAlertCheckGapMs: config.worker.minAlertCheckGapMs,
});

// Optional lightweight health HTTP server if WORKER_HEALTH_PORT is configured
let healthServer: http.Server | null = null;
if (config.worker.healthPort) {
  healthServer = http.createServer(async (req, res) => {
    if (req.url === '/health') {
      const dbOk = await store.ping();
      res.writeHead(dbOk ? 200 : 503, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          ok: dbOk,
          lastCycleFinishedAt,
          lastCycleError,
          integration: monitor.getIntegrationStatus(),
        }),
      );
      return;
    }
    res.writeHead(404);
    res.end();
  });
  healthServer.listen(config.worker.healthPort, () => {
    logInfo('Worker health probe server listening', {
      port: config.worker.healthPort,
    });
  });
}

// Run immediately on startup, then on pollIntervalMs
currentCycle = executeCycle().finally(() => {
  currentCycle = null;
});

const timer = setInterval(() => {
  if (stopping || currentCycle) return;
  currentCycle = executeCycle().finally(() => {
    currentCycle = null;
  });
}, config.worker.pollIntervalMs);

async function shutdown(signal: string): Promise<void> {
  if (stopping) return;
  stopping = true;
  logInfo('Worker received shutdown signal', { signal });
  clearInterval(timer);

  if (currentCycle) {
    logInfo('Waiting for active worker cycle to finish...');
    await Promise.race([
      currentCycle,
      new Promise((resolve) => setTimeout(resolve, 10_000)),
    ]);
  }

  if (healthServer) {
    await new Promise<void>((resolve) => healthServer!.close(() => resolve()));
  }

  logInfo('Worker exited cleanly');
  process.exit(0);
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
