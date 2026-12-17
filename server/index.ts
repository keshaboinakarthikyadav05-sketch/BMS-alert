import { createApp } from './app.js';
import { loadConfig } from './config.js';

const config = loadConfig();
const { app, monitor } = await createApp(config);

const integration = monitor.getIntegrationStatus();
const bmsStatus = integration.providers.bookmyshow.status;
const districtStatus = integration.providers.district.status;

app.listen(config.port, () => {
  console.log(
    `[FirstShow] Server listening on http://localhost:${config.port} | BookMyShow: ${bmsStatus} | District: ${districtStatus}`,
  );
});
