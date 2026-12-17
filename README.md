# FirstShow — Movie Booking Alerts for India

FirstShow is a mobile-first web application and installable Progressive Web App (PWA) that monitors **authorized** BookMyShow and District partner APIs and notifies moviegoers when matching shows become bookable.

> **Important Compliance & Status Note:** FirstShow never scrapes BookMyShow or District, never reverse-engineers private endpoints, never stores ticketing passwords or payment details, and never automates seat selection or checkout. Seat selection and payment always take place directly on BookMyShow or District. Until official partner API credentials and endpoint paths are configured on the server, both providers remain marked **Not connected**.

---

## Architecture Overview

```text
BMS_alert/
├── shared/
│   ├── types.ts             # Shared domain types (Alert, ShowListing, ProviderStatusInfo, etc.)
│   ├── catalog.ts           # Supported Indian cities, theatres, languages, and formats
│   └── matcher.ts           # Deterministic alert matching & notification deduplication
├── server/
│   ├── config.ts            # Server-only environment config & provider config validation
│   ├── adapters/
│   │   ├── bookingSource.ts # BookingSourceAdapter interface
│   │   ├── partnerHttpClient.ts # Conservative HTTP client (timeouts, 429 backoff, validation)
│   │   ├── bookmyshow.ts    # BookMyShowPartnerAdapter
│   │   └── district.ts      # DistrictPartnerAdapter
│   ├── store.ts             # Atomic JSON persistence (data/store.json) with alert preservation
│   ├── monitor.ts           # AlertMonitor & live provider health checks
│   ├── app.ts               # Express REST API + production static file serving
│   └── index.ts             # Server entrypoint
├── src/                     # React + TypeScript + Tailwind CSS mobile-first PWA UI
├── public/                  # manifest.webmanifest, service worker, and PWA icons
└── tests/                   # Node test runner suites (provider config, HTTP errors, matching, API)
```

---

## Setup & Running Locally

### Prerequisites
- **Node.js 22+** and **npm 10+**

### 1. Install dependencies
```bash
npm install
```

### 2. Configure environment variables
Copy `.env.example` to `.env` (never commit `.env` or API secrets):
```bash
cp .env.example .env
```

By default, all provider keys are blank, so both BookMyShow and District report **Not connected** honestly until authorized credentials are supplied.

### 3. Run in development mode
```bash
npm run dev
```
- Frontend (Vite): `http://localhost:5173` (or next free port if 5173 is in use)
- Backend API (Express): `http://localhost:3001`

### 4. Build & run in production mode
```powershell
npm run build
$env:NODE_ENV="production"; npm start
```
Then open `http://localhost:3001`.

### 5. Typecheck & automated tests
```bash
npm run lint
npm test
```

---

## Required Provider Access (BookMyShow & District)

To enable live monitoring for either service, you must obtain official partner API access from that provider and set the server-side environment variables in `.env`:

### BookMyShow
- `BOOKMYSHOW_API_BASE_URL` — Official HTTPS partner API base URL
- `BOOKMYSHOW_API_KEY` — Partner API bearer token / key (server-only)
- `BOOKMYSHOW_PARTNER_ID` — Partner identifier header (`X-Partner-Id`), if required by your contract
- `BOOKMYSHOW_HEALTH_PATH` — Documented health/status endpoint path (must start with `/`)
- `BOOKMYSHOW_SHOWTIMES_PATH` — Documented showtimes query endpoint path (must start with `/`)

### District
- `DISTRICT_API_BASE_URL` — Official HTTPS partner API base URL
- `DISTRICT_API_KEY` — Partner API bearer token / key (server-only)
- `DISTRICT_PARTNER_ID` — Partner identifier header (`X-Partner-Id`), if required
- `DISTRICT_HEALTH_PATH` — Documented health/status endpoint path (must start with `/`)
- `DISTRICT_SHOWTIMES_PATH` — Documented showtimes query endpoint path (must start with `/`)

### Expected Normalized Show Payload
The partner HTTP client expects JSON containing `{ "shows": [...] }` (or `{ "data": [...] }` / `[...]`) where each record provides:
- `id`, `movieTitle`, `cityId`, `theatreName`, `showDate` (`YYYY-MM-DD`), `showTime` (`HH:mm`), `bookingUrl` (`https://...`), plus optional `theatreId`, `theatreArea`, `language`, `format`, `availabilityLabel`, and `priceRangeInr`.
- Incomplete records or non-HTTPS booking URLs are rejected.

---

## Verifying a Real Connection

1. Add the official credentials and documented paths for BookMyShow and/or District to `.env` on the server.
2. Start or restart the server (`npm run dev` or `npm start`).
3. Open **Home** or **Settings & Help** and click **Verify connections** (or `POST /api/providers/health`).
4. Confirm the provider card switches from **Not connected** to **Connected** and records a **Last successful check** timestamp.
   - If credentials are rejected (`401`/`403`), the provider stays **Not connected** with an authorization error.
   - If the provider returns `429`, `5xx`, or times out, the provider reports **Temporarily unavailable** and respects `Retry-After` / conservative pacing (`PROVIDER_MIN_REQUEST_INTERVAL_MS`).

---

## Deploying Frontend (Vercel) + Backend (Render)

The repository includes `vercel.json` and `render.yaml` for split deployment:

1. **Deploy the Backend on Render**
   - Create a **Web Service** from this repository (or use `render.yaml`).
   - **Build Command:** `npm ci && npm run build:server`
   - **Start Command:** `npm start`
   - **Health Check Path:** `/api/health`
   - **Persistent Disk:** Mount a disk at `/var/data` and set `DATA_FILE=/var/data/store.json` (note: Render's Free tier does not support persistent disks—use a Paid/Starter disk or a hosted database if you need persistence across restarts).
   - **Environment Variables:** Set `NODE_ENV=production`, `DATA_FILE=/var/data/store.json`, and any authorized `BOOKMYSHOW_*` / `DISTRICT_*` partner variables.

2. **Deploy the Frontend on Vercel**
   - Import the same repository in Vercel (`vercel.json` configures `npm run build:client` and `dist/`).
   - Set **`VITE_API_BASE_URL`** to your Render service URL (for example `https://firstshow-api.onrender.com`, with no trailing slash) and redeploy.

3. **Connect CORS on Render**
   - On Render, set **`CORS_ORIGIN`** to your exact Vercel URL (for example `https://your-app.vercel.app`, or comma-separated origins if using a custom domain).

---

## Known Limitations

- **No public official APIs included**: Neither BookMyShow nor District provides unauthenticated public showtime APIs in this repository, so both remain **Not connected** until partner credentials are configured.
- **Channel dispatch**: In-app notifications and browser push notifications (when permitted by the user) are active in the web client; server-side SMTP email relay and Telegram bot delivery are not wired in this repository (Telegram is marked as a future integration).
- **External booking**: Users must complete seat selection and payment directly on BookMyShow or District; ticket availability can change between check time and checkout.
