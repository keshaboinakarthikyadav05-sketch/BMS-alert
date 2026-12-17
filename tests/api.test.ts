import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createApp } from '../server/app.js';
import type { ServerConfig } from '../server/config.js';
import type { Alert, AppBootstrapResponse } from '../shared/types.js';

function makeUnconfiguredConfig(dataFile: string): ServerConfig {
  return {
    port: 0,
    nodeEnv: 'test',
    dataFile,
    corsOrigins: [],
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

test('fresh store has zero fictional alerts/shows and reports providers not_connected', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'firstshow-empty-'));
  const dataFile = path.join(tmpDir, 'store.json');

  const { app } = await createApp(makeUnconfiguredConfig(dataFile));
  const server = app.listen(0);
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    const bootRes = await fetch(`${baseUrl}/api/bootstrap`);
    assert.equal(bootRes.status, 200);
    const boot = (await bootRes.json()) as AppBootstrapResponse;

    assert.equal(boot.alerts.length, 0);
    assert.equal(boot.notifications.length, 0);
    assert.equal(boot.integration.anyConnected, false);
    assert.equal(boot.integration.providers.bookmyshow.status, 'not_connected');
    assert.equal(boot.integration.providers.district.status, 'not_connected');

    // Creating an alert while providers are unconfigured marks it needs_attention honestly
    const createRes = await fetch(`${baseUrl}/api/alerts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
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
    assert.equal(created.alert.status, 'needs_attention');
    assert.equal(created.alert.matchedShows.length, 0);
    assert.equal(created.newNotifications.length, 0);
    assert.ok(created.alert.lastError?.includes('Not connected'));
  } finally {
    server.close();
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('connected provider confirms shows without duplicate notifications and migrates legacy store safely', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'firstshow-live-'));
  const dataFile = path.join(tmpDir, 'store.json');

  // Seed legacy store containing 1 fictional starter alert + 1 user-created alert
  await fs.writeFile(
    dataFile,
    JSON.stringify({
      alerts: [
        {
          id: 'alert-seed-deccan',
          name: 'Deccan Monsoon · IMAX · Bengaluru',
          movieId: 'deccan-monsoon',
          movieTitle: 'Deccan Monsoon',
          providerSelection: 'both',
          cityId: 'bengaluru',
          cityName: 'Bengaluru',
          theatreId: 'blr-pvr-orion',
          theatreName: 'PVR: Orion Mall, Rajajinagar',
          dateType: 'premiere',
          targetDate: '2026-12-18',
          timeWindow: 'any',
          languages: ['Kannada'],
          formats: ['IMAX'],
          channels: { email: false, emailAddress: '', push: false, telegramConnected: false },
          status: 'notified',
          lastCheckedAt: null,
          createdAt: '2026-12-17T00:00:00.000Z',
          updatedAt: '2026-12-17T00:00:00.000Z',
          matchedShows: [{ id: 'fake', isDemo: true }],
          notifiedShowKeys: ['fake'],
        },
        {
          id: 'alert-user-custom',
          name: 'User Custom Alert',
          movieId: null,
          movieTitle: 'Interstellar',
          providerSelection: 'bookmyshow',
          cityId: 'bengaluru',
          cityName: 'Bengaluru',
          theatreId: null,
          theatreName: 'Any theatre in Bengaluru',
          dateType: 'custom',
          targetDate: '2026-12-24',
          timeWindow: 'evening',
          languages: ['English'],
          formats: ['IMAX'],
          channels: { email: false, emailAddress: '', push: false, telegramConnected: false },
          status: 'watching',
          lastCheckedAt: null,
          createdAt: '2026-12-17T00:00:00.000Z',
          updatedAt: '2026-12-17T00:00:00.000Z',
          matchedShows: [],
          notifiedShowKeys: [],
        },
      ],
      notifications: [{ id: 'notif-seed-1', isDemo: true }],
      demoShows: [{ id: 'fake-show' }],
    }),
  );

  // Spin up local authorized-partner test server for BookMyShow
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

  const cfg = makeUnconfiguredConfig(dataFile);
  cfg.providers.bookmyshow = {
    apiBaseUrl: `http://127.0.0.1:${partnerAddr.port}`,
    apiKey: 'partner-key',
    partnerId: '',
    healthPath: '/v1/health',
    showtimesPath: '/v1/showtimes',
  };

  const { app } = await createApp(cfg);
  const server = app.listen(0);
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    const boot = (await (await fetch(`${baseUrl}/api/bootstrap`)).json()) as AppBootstrapResponse;
    assert.equal(boot.integration.anyConnected, true);
    assert.equal(boot.integration.providers.bookmyshow.status, 'connected');
    assert.equal(boot.integration.providers.district.status, 'not_connected');

    // Fictional seed alert & seed notification were removed, user alert preserved
    assert.equal(boot.alerts.length, 1);
    assert.equal(boot.alerts[0].id, 'alert-user-custom');
    assert.equal(boot.notifications.length, 0);

    // Run check -> confirms 1 show and emits 1 notification
    const check1 = (await (
      await fetch(`${baseUrl}/api/alerts/check`, { method: 'POST', body: '{}' })
    ).json()) as { newNotifications: unknown[]; alerts: Alert[] };
    assert.equal(check1.newNotifications.length, 1);
    assert.equal(check1.alerts[0].status, 'notified');
    assert.ok(check1.alerts[0].lastSuccessfulCheckAt);

    // Re-check -> 0 duplicate notifications
    const check2 = (await (
      await fetch(`${baseUrl}/api/alerts/check`, { method: 'POST', body: '{}' })
    ).json()) as { newNotifications: unknown[] };
    assert.equal(check2.newNotifications.length, 0);
  } finally {
    server.close();
    partnerServer.close();
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('CORS allows configured frontend origin and rejects unconfigured origins', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'firstshow-cors-'));
  const dataFile = path.join(tmpDir, 'store.json');
  const cfg = makeUnconfiguredConfig(dataFile);
  cfg.corsOrigins = ['https://firstshow.vercel.app'];

  const { app } = await createApp(cfg, { skipInitialHealthCheck: true });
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
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});
