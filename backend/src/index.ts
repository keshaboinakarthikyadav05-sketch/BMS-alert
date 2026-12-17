import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { logError, logInfo } from './lib/logger.js';

const config = loadConfig();
const { app, monitor } = await createApp(config);

const integration = monitor.getIntegrationStatus();
const server = app.listen(config.port, () => {
  logInfo('FirstShow API server listening', {
    port: config.port,
    nodeEnv: config.nodeEnv,
    bookmyshow: integration.providers.bookmyshow.status,
    district: integration.providers.district.status,
  });
});

let shuttingDown = false;
function shutdown(signal: string): void {
  if (shuttingDown) return;
  shuttingDown = true;
  logInfo('Received shutdown signal; closing HTTP server', { signal });

  server.close((err) => {
    if (err) {
      logError('Error while closing HTTP server', { error: err.message });
      process.exit(1);
    }
    logInfo('HTTP server closed cleanly');
    process.exit(0);
  });

  setTimeout(() => {
    logError('Forced exit after shutdown timeout');
    process.exit(1);
  }, 10_000).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
