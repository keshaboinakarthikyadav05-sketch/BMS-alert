import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeShowKey,
  doesShowMatchAlert,
  evaluateAlertAgainstListings,
} from '@firstshow/shared';
import type { Alert, ShowListing } from '@firstshow/shared';

function makeAlert(overrides: Partial<Alert> = {}): Alert {
  return {
    id: 'alert-test-1',
    userId: 'user-1',
    name: 'Interstellar · IMAX · Bengaluru',
    movieId: null,
    movieTitle: 'Interstellar',
    providerSelection: 'both',
    cityId: 'bengaluru',
    cityName: 'Bengaluru',
    theatreId: 'blr-pvr-orion',
    theatreName: 'PVR: Orion Mall, Rajajinagar',
    dateType: 'custom',
    targetDate: '2026-12-24',
    timeWindow: 'evening',
    languages: ['English'],
    formats: ['IMAX'],
    channels: {
      email: true,
      emailAddress: 'test@example.in',
      push: false,
      telegramConnected: false,
    },
    status: 'watching',
    lastCheckedAt: null,
    createdAt: '2026-12-17T06:00:00.000Z',
    updatedAt: '2026-12-17T06:00:00.000Z',
    matchedShows: [],
    notifiedShowKeys: [],
    ...overrides,
  };
}

function makeShow(overrides: Partial<ShowListing> = {}): ShowListing {
  return {
    id: 'show-1',
    provider: 'bookmyshow',
    movieId: null,
    movieTitle: 'Interstellar',
    cityId: 'bengaluru',
    theatreId: 'blr-pvr-orion',
    theatreName: 'PVR: Orion Mall, Rajajinagar',
    theatreArea: 'Rajajinagar',
    showDate: '2026-12-24',
    showTime: '18:30',
    displayTime: '06:30 PM',
    timeWindow: 'evening',
    language: 'English',
    format: 'IMAX',
    priceRangeInr: '₹550 – ₹1,050',
    availabilityLabel: 'Available',
    bookingUrl: 'https://in.bookmyshow.com/movies/interstellar',
    ...overrides,
  };
}

test('doesShowMatchAlert matches exact criteria and respects any-theatre wildcard', () => {
  const alert = makeAlert();
  const matchingShow = makeShow();
  assert.equal(doesShowMatchAlert(alert, matchingShow), true);

  assert.equal(doesShowMatchAlert(alert, makeShow({ format: '2D' })), false);
  assert.equal(doesShowMatchAlert(alert, makeShow({ timeWindow: 'morning' })), false);

  const otherTheatreShow = makeShow({
    theatreId: 'blr-inox-mantri',
    theatreName: 'INOX: Mantri Square, Malleswaram',
  });
  assert.equal(doesShowMatchAlert(alert, otherTheatreShow), false);
  assert.equal(doesShowMatchAlert(makeAlert({ theatreId: null }), otherTheatreShow), true);

  assert.equal(
    doesShowMatchAlert(makeAlert({ providerSelection: 'district' }), matchingShow),
    false,
  );
});

test('evaluateAlertAgainstListings deduplicates notifications across repeated checks', () => {
  const alert = makeAlert();
  const showA = makeShow({ id: 's1', showTime: '17:30', displayTime: '05:30 PM' });
  const showB = makeShow({ id: 's2', showTime: '19:15', displayTime: '07:15 PM' });

  const firstRun = evaluateAlertAgainstListings(alert, [showA, showB], {
    nowIso: '2026-12-17T10:00:00.000Z',
  });

  assert.equal(firstRun.nextStatus, 'notified');
  assert.equal(firstRun.matchedShows.length, 2);
  assert.equal(firstRun.newNotifications.length, 1);
  assert.deepEqual(firstRun.newNotifications[0].showtimes, ['05:30 PM', '07:15 PM']);

  const updatedAlert = makeAlert({
    status: firstRun.nextStatus,
    matchedShows: firstRun.matchedShows,
    notifiedShowKeys: firstRun.newlyNotifiedShowKeys,
  });

  const secondRun = evaluateAlertAgainstListings(updatedAlert, [showA, showB], {
    nowIso: '2026-12-17T10:05:00.000Z',
  });

  assert.equal(secondRun.nextStatus, 'notified');
  assert.equal(secondRun.newNotifications.length, 0);
  assert.equal(secondRun.newlyNotifiedShowKeys.length, 0);

  const showC = makeShow({
    id: 's3',
    provider: 'district',
    showTime: '18:00',
    displayTime: '06:00 PM',
  });

  const thirdRun = evaluateAlertAgainstListings(updatedAlert, [showA, showB, showC], {
    nowIso: '2026-12-17T10:10:00.000Z',
  });

  assert.equal(thirdRun.newNotifications.length, 1);
  assert.equal(thirdRun.newNotifications[0].provider, 'district');
  assert.deepEqual(thirdRun.newlyNotifiedShowKeys, [computeShowKey(showC)]);
});

test('evaluateAlertAgainstListings handles paused, expired, and quiet-hours states', () => {
  const show = makeShow();

  const paused = evaluateAlertAgainstListings(makeAlert({ status: 'paused' }), [show], {
    nowIso: '2026-12-17T10:00:00.000Z',
  });
  assert.equal(paused.nextStatus, 'paused');
  assert.equal(paused.newNotifications.length, 0);

  const expired = evaluateAlertAgainstListings(makeAlert({ targetDate: '2026-12-10' }), [show], {
    nowIso: '2026-12-17T10:00:00.000Z',
  });
  assert.equal(expired.nextStatus, 'expired');

  const quietEval = evaluateAlertAgainstListings(makeAlert(), [show], {
    nowIso: '2026-12-17T23:30:00',
    quietHours: { enabled: true, start: '23:00', end: '07:00' },
  });
  assert.equal(quietEval.nextStatus, 'show_found');
  assert.equal(quietEval.matchedShows.length, 1);
  assert.equal(quietEval.newNotifications.length, 0);
});
