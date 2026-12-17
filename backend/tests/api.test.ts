import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import type { Alert, AppBootstrapResponse, AuthResponse } from '@firstshow/shared';
import { createApp } from '../src/app.js';
import type { ServerConfig } from '../src/config.js';
import { MemoryTestStore } from './memoryStore.js';

function makeTestConfig(): ServerConfig {
  return {
    port: 0,
    nodeEnv: 'test',
    corsOrigins: ['https://firstshow.vercel.app'],
    pocketbase: {
      url: 'http://127.0.0.1:8090',
      superuserEmail: 'admin@example.local',
      superuserPassword: 'test-password',
    },
    worker: {
      pollIntervalMs: 60000,
      minAlertCheckGapMs: 0,
      healthPort: null,
    },
    notifications: {
      emailProviderApiKey: '',
      emailFromAddress: '',
      pushVapidPublicKey: '',
      pushVapidPrivateKey: '',
      pushVapidSubject: '',
    },
    requestTimeoutMs: 1000,
    minRequestIntervalMs: 0,
    providers: {
      bookmyshow: {
        apiBaseUrl: '',
        apiKey: '',
        partnerId: '',
        healthPath: '',
        showtimesPath: '',
      },
      district: {
        apiBaseUrl: '',
        apiKey: '',
        partnerId: '',
        healthPath: '',
        showtimesPath: '',
      },
    },
  };
}

async function registerAndToken(
  baseUrl: string,
  email: string,
  password = 'password123',
): Promise<AuthResponse> {
  const res = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, passwordConfirm: password, name: email.split('@')[0] }),
  });
  assert.equal(res.status, 201);
  return (await res.json()) as AuthResponse;
}

test('unauthenticated requests are rejected and users cannot access another user alerts or settings', async () => {
  const store = new MemoryTestStore();
  const { app } = await createApp(makeTestConfig(), { store });
  const server = app.listen(0);
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    // Public health endpoint works for Render
    const healthRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    const health = (await healthRes.json()) as { ok: boolean; database: string };
    assert.equal(health.ok, true);
    assert.equal(health.database, 'connected');

    // Bootstrap requires Bearer auth
    const unauthBoot = await fetch(`${baseUrl}/api/bootstrap`);
    assert.equal(unauthBoot.status, 401);

    const alice = await registerAndToken(baseUrl, 'alice@example.in');
    const bob = await registerAndToken(baseUrl, 'bob@example.in');

    // Alice creates an alert while providers are disconnected -> needs_attention honestly
    const createRes = await fetch(`${baseUrl}/api/alerts`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${alice.token}`,
      },
      body: JSON.stringify({
        movieTitle: 'Interstellar',
        providerSelection: 'both',
        cityId: 'bengaluru',
        theatreId: null,
        dateType: 'custom',
        targetDate: '2026-12-24',
        timeWindow: 'evening',
        languages: ['English'],
        formats: ['IMAX'],
        channels: { email: false, emailAddress: '', push: false },
      }),
    });
    assert.equal(createRes.status, 201);
    const created = (await createRes.json()) as { alert: Alert; newNotifications: unknown[] };
    assert.equal(created.alert.userId, alice.user.id);
    assert.equal(created.alert.status, 'needs_attention');
    assert.equal(created.newNotifications.length, 0);

    // Bob's bootstrap shows 0 alerts
    const bobBootRes = await fetch(`${baseUrl}/api/bootstrap`, {
      headers: { Authorization: `Bearer ${bob.token}` },
    });
    assert.equal(bobBootRes.status, 200);
    const bobBoot = (await bobBootRes.json()) as AppBootstrapResponse;
    assert.equal(bobBoot.alerts.length, 0);
    assert.equal(bobBoot.integration.anyConnected, false);

    // Bob cannot update or delete Alice's alert
    const bobPatch = await fetch(`${baseUrl}/api/alerts/${created.alert.id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${bob.token}`,
      },
      body: JSON.stringify({ status: 'paused' }),
    });
    assert.equal(bobPatch.status, 404);

    const bobDelete = await fetch(`${baseUrl}/api/alerts/${created.alert.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${bob.token}` },
    });
    assert.equal(bobDelete.status, 404);
  } finally {
    server.close();
  }
});

test('server worker cycle checks alerts without browser open and deduplicates notifications idempotently', async () => {
  const partnerServer = http.createServer((req, res) => {
    if (req.url?.startsWith('/v1/health')) {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true }));
      return;
    }
    if (req.url?.startsWith('/v1/showtimes')) {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          shows: [
            {
              id: 'bms-101',
              movieTitle: 'Interstellar',
              cityId: 'bengaluru',
              theatreId: 'blr-pvr-orion',
              theatreName: 'PVR: Orion Mall, Rajajinagar',
              theatreArea: 'Rajajinagar',
              showDate: '2026-12-24',
              showTime: '18:45',
              language: 'English',
              format: 'IMAX',
              availabilityLabel: 'Available',
              bookingUrl: 'https://in.bookmyshow.com/buytickets/interstellar',
            },
          ],
        }),
      );
      return;
    }
    res.writeHead(404);
    res.end();
  });

  await new Promise<void>((resolve) => partnerServer.listen(0, '127.0.0.1', resolve));
  const partnerAddr = partnerServer.address();
  assert.ok(partnerAddr && typeof partnerAddr === 'object');

  const cfg = makeTestConfig();
  cfg.providers.bookmyshow = {
    apiBaseUrl: `http://127.0.0.1:${partnerAddr.port}`,
    apiKey: 'partner-key',
    partnerId: '',
    healthPath: '/v1/health',
    showtimesPath: '/v1/showtimes',
  };

  const store = new MemoryTestStore();
  const { app, monitor } = await createApp(cfg, { store });
  const server = app.listen(0);
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    const user = await registerAndToken(baseUrl, 'viewer@example.in');
    await store.createAlertForUser(user.user.id, {
      movieTitle: 'Interstellar',
      providerSelection: 'bookmyshow',
      cityId: 'bengaluru',
      theatreId: null,
      dateType: 'custom',
      targetDate: '2026-12-24',
      timeWindow: 'evening',
      languages: ['English'],
      formats: ['IMAX'],
      channels: { email: false, emailAddress: '', push: false },
    });

    // Simulate background worker cycle (no browser open)
    const run1 = await monitor.runWorkerCycle({ minAlertCheckGapMs: 0 });
    assert.equal(run1.checkedCount, 1);
    assert.equal(run1.newNotifications.length, 1);

    // Repeating check with same runKey is idempotent; and even a new check does not duplicate notification
    const run2 = await monitor.runWorkerCycle({ minAlertCheckGapMs: 0 });
    assert.equal(run2.newNotifications.length, 0);

    const bootRes = await fetch(`${baseUrl}/api/bootstrap`, {
      headers: { Authorization: `Bearer ${user.token}` },
    });
    const boot = (await bootRes.json()) as AppBootstrapResponse;
    assert.equal(boot.notifications.length, 1);
    assert.equal(boot.alerts[0].status, 'notified');
    assert.equal(boot.monitor.workerLastStatus, 'completed');
  } finally {
    server.close();
    partnerServer.close();
  }
});

test('CORS allows configured frontend origin and rejects unconfigured origins', async () => {
  const store = new MemoryTestStore();
  const { app } = await createApp(makeTestConfig(), {
    store,
    skipInitialHealthCheck: true,
  });
  const server = app.listen(0);
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    const allowedRes = await fetch(`${baseUrl}/api/health`, {
      method: 'OPTIONS',
      headers: { Origin: 'https://firstshow.vercel.app' },
    });
    assert.equal(allowedRes.status, 204);
    assert.equal(
      allowedRes.headers.get('access-control-allow-origin'),
      'https://firstshow.vercel.app',
    );

    const blockedRes = await fetch(`${baseUrl}/api/health`, {
      headers: { Origin: 'https://evil.example.com' },
    });
    assert.equal(blockedRes.headers.get('access-control-allow-origin'), null);
  } finally {
    server.close();
  }
});
