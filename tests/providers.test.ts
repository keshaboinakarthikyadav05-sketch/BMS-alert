import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import { BookMyShowPartnerAdapter } from '../server/adapters/bookmyshow.js';
import { DistrictPartnerAdapter } from '../server/adapters/district.js';
import { validateProviderConfig } from '../server/config.js';

test('unconfigured providers report not_connected with missing env var names', async () => {
  const bms = new BookMyShowPartnerAdapter({
    config: {
      apiBaseUrl: '',
      apiKey: '',
      partnerId: '',
      healthPath: '',
      showtimesPath: '',
    },
    timeoutMs: 1000,
    minRequestIntervalMs: 0,
  });

  const status = await bms.healthCheck();
  assert.equal(status.status, 'not_connected');
  assert.equal(status.configured, false);
  assert.equal(status.lastSuccessfulCheckAt, null);
  assert.deepEqual(status.missingConfig, [
    'BOOKMYSHOW_API_BASE_URL',
    'BOOKMYSHOW_API_KEY',
    'BOOKMYSHOW_HEALTH_PATH',
    'BOOKMYSHOW_SHOWTIMES_PATH',
  ]);

  const fetchRes = await bms.fetchShowListings({
    cityId: 'bengaluru',
    targetDate: '2026-12-24',
  });
  assert.equal(fetchRes.ok, false);
  assert.equal(fetchRes.listings.length, 0);
});

test('validateProviderConfig rejects insecure non-local http URLs', () => {
  const missing = validateProviderConfig('DISTRICT', {
    apiBaseUrl: 'http://partner.example.com',
    apiKey: 'secret-token',
    partnerId: '',
    healthPath: '/health',
    showtimesPath: '/shows',
  });
  assert.ok(missing.some((m) => m.includes('must use https://')));
});

test('partner adapter handles 200, normalization, 401, 429 backoff, 500, and timeouts', async () => {
  let mode: 'ok' | 'unauthorized' | 'rate_limit' | 'server_error' | 'slow' = 'ok';

  const server = http.createServer((req, res) => {
    if (mode === 'slow') {
      setTimeout(() => {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true }));
      }, 400);
      return;
    }
    if (mode === 'unauthorized') {
      res.writeHead(401, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Unauthorized' }));
      return;
    }
    if (mode === 'rate_limit') {
      res.writeHead(429, { 'Retry-After': '10', 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Too many requests' }));
      return;
    }
    if (mode === 'server_error') {
      res.writeHead(503, { 'Content-Type': 'application/json' });
      res.end('Service Unavailable');
      return;
    }

    if (req.url?.startsWith('/partner/health')) {
      assert.equal(req.headers.authorization, 'Bearer test-secret-key-123');
      assert.equal(req.headers['x-partner-id'], 'partner-42');
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true }));
      return;
    }

    if (req.url?.startsWith('/partner/showtimes')) {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          shows: [
            {
              id: 'real-show-1',
              movieTitle: 'Interstellar',
              cityId: 'bengaluru',
              theatreId: 'blr-pvr-orion',
              theatreName: 'PVR: Orion Mall, Rajajinagar',
              theatreArea: 'Rajajinagar',
              showDate: '2026-12-24',
              showTime: '19:30',
              language: 'English',
              format: 'IMAX',
              availabilityLabel: 'Available',
              bookingUrl: 'https://www.district.in/movies/interstellar',
            },
            {
              // Malformed: insecure http bookingUrl must be rejected
              id: 'bad-show-2',
              movieTitle: 'Interstellar',
              cityId: 'bengaluru',
              theatreName: 'Fake Cinema',
              showDate: '2026-12-24',
              showTime: '20:00',
              bookingUrl: 'http://phishing.example.com/book',
            },
          ],
        }),
      );
      return;
    }

    res.writeHead(404);
    res.end();
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    const adapter = new DistrictPartnerAdapter({
      config: {
        apiBaseUrl: baseUrl,
        apiKey: 'test-secret-key-123',
        partnerId: 'partner-42',
        healthPath: '/partner/health',
        showtimesPath: '/partner/showtimes',
      },
      timeoutMs: 150,
      minRequestIntervalMs: 0,
    });

    // 1. Health check 200 -> connected
    const okStatus = await adapter.healthCheck();
    assert.equal(okStatus.status, 'connected');
    assert.ok(okStatus.lastSuccessfulCheckAt);
    assert.equal(okStatus.lastError, null);

    // 2. Showtime fetch normalizes valid show & drops invalid record
    const showsRes = await adapter.fetchShowListings({
      cityId: 'bengaluru',
      targetDate: '2026-12-24',
      movieTitle: 'Interstellar',
    });
    assert.equal(showsRes.ok, true);
    assert.equal(showsRes.listings.length, 1);
    assert.equal(showsRes.listings[0].displayTime, '07:30 PM');
    assert.equal(showsRes.listings[0].timeWindow, 'evening');

    // 3. 401 -> not_connected and secret key is never exposed
    mode = 'unauthorized';
    const authFail = await adapter.healthCheck();
    assert.equal(authFail.status, 'not_connected');
    assert.ok(authFail.lastError?.includes('401'));
    assert.equal(authFail.lastError?.includes('test-secret-key-123'), false);

    // 4. 503 -> temporarily_unavailable
    mode = 'server_error';
    const outage = await adapter.healthCheck();
    assert.equal(outage.status, 'temporarily_unavailable');

    // 5. Timeout -> temporarily_unavailable
    mode = 'slow';
    const timedOut = await adapter.healthCheck();
    assert.equal(timedOut.status, 'temporarily_unavailable');
    assert.ok(timedOut.lastError?.toLowerCase().includes('timed out'));

    // 6. 429 -> temporarily_unavailable and immediate subsequent request respects backoff
    mode = 'rate_limit';
    const rateLimited = await adapter.healthCheck();
    assert.equal(rateLimited.status, 'temporarily_unavailable');
    assert.ok(rateLimited.lastError?.includes('429'));

    mode = 'ok';
    const blockedByBackoff = await adapter.fetchShowListings({
      cityId: 'bengaluru',
      targetDate: '2026-12-24',
    });
    assert.equal(blockedByBackoff.ok, false);
    assert.ok(blockedByBackoff.error?.toLowerCase().includes('rate limit'));
  } finally {
    server.close();
  }
});
