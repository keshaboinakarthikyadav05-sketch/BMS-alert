# FirstShow — Movie Booking Alerts Monorepo

[![TypeScript](https://img.shields.io/badge/TypeScript-Monorepo-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![React](https://img.shields.io/badge/React-Vite_PWA-61DAFB?style=flat-square&logo=react&logoColor=black)](https://react.dev/)
[![Express](https://img.shields.io/badge/Express-REST_API-000000?style=flat-square&logo=express&logoColor=white)](https://expressjs.com/)
[![PocketBase](https://img.shields.io/badge/PocketBase-v0.40.6-B8DBE4?style=flat-square)](https://pocketbase.io/)
[![Docker](https://img.shields.io/badge/Docker-Containerized-2496ED?style=flat-square&logo=docker&logoColor=white)](https://www.docker.com/)

FirstShow is a mobile-first web application and installable Progressive Web App (PWA) for moviegoers in India to configure booking alerts and receive deduplicated notifications when **authorized** BookMyShow or District partner APIs confirm matching bookable showtimes.

> **Important Honesty & Compliance Policy:** FirstShow never scrapes BookMyShow or District, never reverse-engineers private endpoints, never bypasses CAPTCHAs or access controls, never stores ticketing passwords or payment details, and never automates seat selection or checkout. Until authorized partner API credentials and endpoint paths are configured on the server, both providers remain marked **Not connected**. Seat selection and payment always happen directly on BookMyShow or District.

---

## 1. Monorepo Structure & Architecture

```text
/
├── frontend/                     # React + Vite + Tailwind CSS PWA (@firstshow/frontend)
│   ├── public/                   # manifest.webmanifest, sw.js, icons/
│   ├── src/
│   │   ├── api/client.ts         # HTTP client using VITE_API_BASE_URL + Bearer auth token
│   │   ├── components/           # AuthScreen, AlertCard, ProviderConnectionBanner, etc.
│   │   ├── hooks/                # Browser notification permission & preview hook
│   │   └── views/                # Dashboard, Create/Edit Alert, My Alerts, Details, Notifications, Settings
│   ├── vercel.json               # Vercel SPA rewrites & service-worker cache headers
│   └── .env.example
├── backend/                      # Express API + background worker (@firstshow/backend)
│   ├── src/
│   │   ├── adapters/             # Modular BookMyShow & District partner API adapters
│   │   ├── lib/                  # PocketBaseStore, safe logger, optional notification dispatcher
│   │   ├── scripts/              # migrateJsonToPocketbase.ts & local-only seedDev.ts
│   │   ├── app.ts                # Express API, PocketBase JWT verification, ownership enforcement, CORS
│   │   ├── config.ts             # Environment-driven configuration & validation
│   │   ├── index.ts              # Web API entrypoint + graceful shutdown
│   │   ├── monitor.ts            # Idempotent AlertMonitor + deduplicated notification creation
│   │   └── worker.ts             # Standalone background monitoring worker (no browser required)
│   ├── tests/                    # Node test runner suites
│   └── .env.example
├── database/
│   └── pocketbase/               # Pinned PocketBase Docker service (v0.40.6)
│       ├── Dockerfile            # Official Alpine + pinned v0.40.6 binary + non-root user
│       ├── start.sh              # Runs migrations, optional superuser bootstrap, binds 0.0.0.0:$PORT
│       ├── pb_migrations/        # Versioned schema, indexes, and owner-scoped access rules
│       └── pb_hooks/             # PocketBase runtime validation hooks
├── packages/
│   └── shared/                   # Shared TS types, city/theatre catalog, matcher, validation (@firstshow/shared)
├── package.json                  # npm workspaces root
├── render.yaml                   # Render blueprint (API web service, background worker, PocketBase)
└── .env.example
```

### Deployment Architecture

```text
+-----------------------+        HTTPS + Bearer JWT        +------------------------+
|   Browser / PWA       | -------------------------------> |  Render Web Service    |
|   Hosted on Vercel    |                                  |  (Express API)         |
|   (frontend/)         |                                  |  backend/src/index.ts  |
+-----------------------+                                  +-----------+------------+
                                                                       |
                                                                       | Server-only
                                                                       v
+-----------------------+       Server-only PB SDK         +------------------------+
| Render Worker Service | -------------------------------> | PocketBase Service     |
| (Background Monitor)  |                                  | Docker + /pb/pb_data   |
| backend/src/worker.ts |                                  | (database/pocketbase/) |
+-----------+-----------+                                  +------------------------+
            |
            | HTTPS + Server-only Partner Keys (when configured)
            v
+----------------------------------------------------------+
| Authorized BookMyShow / District Partner APIs            |
| (Remain "Not connected" until valid credentials exist)   |
+----------------------------------------------------------+
```

- **Vercel** serves the static React/Vite frontend (`frontend/dist`). It does **not** run background monitoring.
- **Render Web Service (`firstshow-api`)** handles user authentication, ownership-checked REST routes, manual health/check triggers, and `/api/health`.
- **Render Background Worker (`firstshow-worker`)** polls PocketBase and runs `AlertMonitor` on a server timer so alerts are checked even when no browser is open.
- **PocketBase (`firstshow-pocketbase`)** stores `users`, `alerts`, `notifications`, `user_settings`, `monitor_runs`, and `provider_statuses` on a persistent disk (`/pb/pb_data`). Superuser credentials live **only** on Render backend/worker services and are never exposed to `frontend/` or `VITE_*`.

---

## 2. Local Setup & Development Commands

### Prerequisites
- **Node.js 22+** and **npm 10+**
- **Docker** (recommended for running PocketBase locally) or the **PocketBase v0.40.6** binary

### Step 1: Install monorepo dependencies
```bash
npm install
npm run build:shared
```

### Step 2: Start PocketBase locally
Using Docker (with persistent named volume):
```bash
docker build -t firstshow-pocketbase ./database/pocketbase
docker run --rm -p 8090:8090 \
  -v firstshow_pb_data:/pb/pb_data \
  -e POCKETBASE_SUPERUSER_EMAIL=admin@firstshow.local \
  -e POCKETBASE_SUPERUSER_PASSWORD=change-me-local-only \
  firstshow-pocketbase
```
Or using a local PocketBase v0.40.6 binary:
```bash
pocketbase migrate up --dir=./database/pocketbase/pb_data --migrationsDir=./database/pocketbase/pb_migrations --hooksDir=./database/pocketbase/pb_hooks
pocketbase superuser upsert admin@firstshow.local change-me-local-only --dir=./database/pocketbase/pb_data
pocketbase serve --http=127.0.0.1:8090 --dir=./database/pocketbase/pb_data --migrationsDir=./database/pocketbase/pb_migrations --hooksDir=./database/pocketbase/pb_hooks
```

### Step 3: Configure environment variables
- Copy `backend/.env.example` to `backend/.env` and set:
  - `POCKETBASE_URL=http://127.0.0.1:8090`
  - `POCKETBASE_SUPERUSER_EMAIL=admin@firstshow.local`
  - `POCKETBASE_SUPERUSER_PASSWORD=change-me-local-only`
  - `APP_ORIGINS=http://localhost:5173`
- Copy `frontend/.env.example` to `frontend/.env` (leave `VITE_API_BASE_URL` blank to use Vite's `/api` proxy to `http://localhost:3001`).

### Step 4: Run Frontend, Backend API, and Worker
Run all three together from the repo root:
```bash
npm run dev
```
Or run each individually in separate terminals:
```bash
npm run dev:api       # Express API on http://localhost:3001
npm run dev:worker    # Background worker polling loop
npm run dev:frontend  # Vite dev server on http://localhost:5173
```

### Step 5: Typecheck, Build, and Test
```bash
npm run lint
npm run build
npm test
```

---

## 3. PocketBase Migrations, Dev Seeding, & Legacy JSON Migration

### Versioned Migrations
Schema, indexes, and owner-scoped rules live in `database/pocketbase/pb_migrations/1765900001_initial_collections.js`:
- `users`: PocketBase auth collection hardened (`listRule`/`viewRule`/`updateRule`/`deleteRule` restricted to `id = @request.auth.id`; `createRule = null` so signups go through validated `/api/auth/register`).
- `alerts`: User-owned alert rules (`user` relation, indexes on `user` and `(status, target_date)`, owner-only rules).
- `notifications`: Server-created notifications (`createRule = null`, unique index on `dedupe_key` preventing duplicate notifications).
- `user_settings`: One settings record per user (unique index on `user`, owner-only rules).
- `monitor_runs`: Server-only worker/API execution audit log (unique index on `run_key` for idempotency).
- `provider_statuses`: Server-only persisted BookMyShow & District connection states.

### Local Development Sample Seed (Non-Production Only)
To create a local dev user (`dev@firstshow.local`) and one sample alert (never any fake shows or notifications):
```bash
npm run seed:dev --workspace=@firstshow/backend
```
This script explicitly aborts if `NODE_ENV=production`.

### Migrating Existing `data/store.json` Records to PocketBase
If you previously stored alerts or settings in `data/store.json`:
```bash
MIGRATE_USER_EMAIL=you@example.in \
MIGRATE_USER_PASSWORD=your-password \
npm run migrate:json --workspace=@firstshow/backend -- ../data/store.json
```
- Strips any legacy demo/seed items automatically.
- Imports user alerts, notifications, and settings into the specified PocketBase account.
- Does **not** delete `data/store.json` automatically; back it up or remove it manually after verifying records in PocketBase.

---

## 4. Vercel Project Settings (`frontend/`)

Create a Vercel project pointing to this repository with:
- **Root Directory:** `frontend`
- **Framework Preset:** `Vite`
- **Install Command:** `npm ci` (Vercel automatically installs workspace dependencies from the monorepo root when Root Directory is `frontend`; if you use a custom override, run `cd .. && npm ci`)
- **Build Command:** `npm run build`
- **Output Directory:** `dist`
- **Environment Variables (Production & Preview):**
  - `VITE_API_BASE_URL` = `https://firstshow-api.onrender.com` (exact Render API URL, **no trailing slash**)

`frontend/vercel.json` configures SPA routing (`/(.*) -> /index.html`) and `Cache-Control: no-cache, no-store, must-revalidate` on `/sw.js`.

---

## 5. Render Services (`backend/` & `database/pocketbase/`)

You can deploy via `render.yaml` (Render Blueprint) or create these three services manually:

### Service 1: `firstshow-pocketbase` (Web Service · Docker)
- **Root Directory:** `.` (repo root, or Dockerfile path `./database/pocketbase/Dockerfile` with Docker Context `./database/pocketbase`)
- **Runtime:** Docker
- **Health Check Path:** `/api/health`
- **Persistent Disk:**
  - **Mount Path:** `/pb/pb_data`
  - **Size:** `1 GB`+ (Note: Render Free tier does not support persistent disks; use a Starter/paid disk.)

### Service 2: `firstshow-api` (Web Service · Node)
- **Runtime:** Node 22+
- **Build Command:** `npm ci && npm run build --workspace=@firstshow/shared && npm run build --workspace=@firstshow/backend`
- **Start Command:** `npm run start --workspace=@firstshow/backend`
- **Health Check Path:** `/api/health`

### Service 3: `firstshow-worker` (Background Worker · Node)
- **Runtime:** Node 22+
- **Build Command:** `npm ci && npm run build --workspace=@firstshow/shared && npm run build --workspace=@firstshow/backend`
- **Start Command:** `npm run start:worker --workspace=@firstshow/backend`

---

## 6. Persistent Disk & Environment Variables

### PocketBase Disk Mount
Mount a persistent disk at `/pb/pb_data` and set `PB_DATA_DIR=/pb/pb_data`. Never store `pb_data` in the container's ephemeral filesystem, or all users, alerts, and notifications will be lost on redeploy.

### Environment Variables by Service

| Variable | Vercel (`frontend`) | Render (`firstshow-api`) | Render (`firstshow-worker`) | Render (`firstshow-pocketbase`) | Notes |
| --- | --- | --- | --- | --- | --- |
| `VITE_API_BASE_URL` | Required | — | — | — | Public Render API URL (no trailing slash) |
| `PORT` | — | Render sets | — | Render sets | Express & PocketBase bind to `PORT` |
| `NODE_ENV` | — | `production` | `production` | — | Enforces production mode |
| `APP_ORIGINS` | — | Required | — | — | Comma-separated Vercel & custom domain URLs |
| `POCKETBASE_URL` | — | Required | Required | — | Internal or HTTPS URL of `firstshow-pocketbase` |
| `POCKETBASE_SUPERUSER_EMAIL` | — | Required | Required | Bootstrap only | Server-only superuser email |
| `POCKETBASE_SUPERUSER_PASSWORD` | — | Required | Required | Bootstrap only | Server-only superuser password |
| `WORKER_POLL_INTERVAL_MS` | — | — | Optional (`60000`) | — | Polling interval in ms |
| `WORKER_MIN_ALERT_CHECK_GAP_MS` | — | — | Optional (`45000`) | — | Minimum ms between checks per alert |
| `BOOKMYSHOW_API_*` | — | Optional | Optional | — | Server-only BookMyShow partner credentials |
| `DISTRICT_API_*` | — | Optional | Optional | — | Server-only District partner credentials |
| `EMAIL_PROVIDER_API_KEY`, `EMAIL_FROM_ADDRESS` | — | Optional | Optional | — | Optional Resend API key & sender address |
| `PUSH_VAPID_PUBLIC_KEY`, `PUSH_VAPID_PRIVATE_KEY`, `PUSH_VAPID_SUBJECT` | — | Optional | Optional | — | Optional Web Push VAPID keys |

**Security rule:** Never place `POCKETBASE_SUPERUSER_*`, `BOOKMYSHOW_*`, `DISTRICT_*`, `EMAIL_PROVIDER_API_KEY`, or `PUSH_VAPID_PRIVATE_KEY` in `frontend/` or any `VITE_*` variable.

---

## 7. CORS & Domain Configuration

On `firstshow-api`, set `APP_ORIGINS` to an explicit comma-separated allowlist with no trailing slashes:
```text
APP_ORIGINS=https://your-app.vercel.app,https://alerts.yourdomain.com
```
If you use Vercel preview URLs or custom domains, add the exact origin(s) to `APP_ORIGINS`. Requests from unlisted origins do not receive `Access-Control-Allow-Origin`.

---

## 8. PocketBase Security, Backups, Restore, & Upgrades

### Securing the PocketBase Admin Dashboard (`/_/`)
1. Use a strong, unique password for `POCKETBASE_SUPERUSER_PASSWORD` (16+ random characters) and rotate it after initial bootstrap if you remove bootstrap env vars from `firstshow-pocketbase`.
2. Prefer connecting `firstshow-api` and `firstshow-worker` to PocketBase over Render's **Private Network** (`http://firstshow-pocketbase:10000` or Render internal host:port) so PocketBase is not unnecessarily exposed, or restrict `/_/` behind a VPN/IP allowlist proxy if public.
3. Enable MFA/OTP for superusers inside PocketBase Admin Settings if exposing the admin UI publicly.

### Production Suitability Note
PocketBase embeds single-node SQLite (`pb_data/data.db`) on a single persistent disk. Review PocketBase's production suitability against your reliability needs: it works well for small-to-medium single-region workloads, but it does **not** support multi-region active-active replication or zero-downtime horizontal scaling across multiple database nodes. If you outgrow single-node SQLite, plan a migration to managed PostgreSQL.

### Off-Site Backups
1. **Automated PocketBase Backups:** In the PocketBase Admin UI (`Settings -> Backups`), enable scheduled backups and configure S3-compatible off-site storage (e.g., AWS S3, Cloudflare R2, or Backblaze B2) with retention limits.
2. **CLI / Volume Snapshot:** You can also snapshot the Render persistent disk or download backup `.zip` archives via the PocketBase Admin Backups API on a daily cron schedule and store them off-site.

### Restore Procedure
1. Stop `firstshow-api` and `firstshow-worker` in Render so no writes occur during restore.
2. Either upload and restore the `.zip` backup in PocketBase Admin (`Settings -> Backups -> Upload & Restore`), **or** replace the contents of `/pb/pb_data` from the off-site backup archive while PocketBase is stopped.
3. Restart `firstshow-pocketbase`, verify `GET /api/health` returns `200`, then restart `firstshow-api` and `firstshow-worker`.

### Upgrading PocketBase & Applying Migrations Safely
1. Take an off-site backup of `pb_data` before upgrading.
2. Update `ARG PB_VERSION=...` in `database/pocketbase/Dockerfile` to the target pinned version (test locally against a copy of `pb_data` first).
3. Add any new migration files under `database/pocketbase/pb_migrations/` (never edit already-applied production migration files).
4. Deploy `firstshow-pocketbase`; `start.sh` automatically runs `pocketbase migrate up` before serving traffic.
5. Verify `/api/health` on `firstshow-pocketbase` and `firstshow-api`.

---

## 9. Deployment Checklist & Troubleshooting

### Pre-Flight Deployment Checklist
- [ ] `firstshow-pocketbase` deployed with persistent disk mounted at `/pb/pb_data` and pinned `PB_VERSION=0.40.6`.
- [ ] PocketBase superuser created and admin UI secured; off-site S3/R2 backups configured.
- [ ] `firstshow-api` deployed on Render with `POCKETBASE_URL`, `POCKETBASE_SUPERUSER_*`, and `APP_ORIGINS` set.
- [ ] `firstshow-worker` deployed on Render with `POCKETBASE_URL` and `POCKETBASE_SUPERUSER_*` set.
- [ ] Vercel frontend deployed with Root Directory `frontend` and `VITE_API_BASE_URL` pointing to `firstshow-api`.
- [ ] Confirmed `GET https://<render-api>/api/health` returns `{"ok": true, "database": "connected", ...}`.
- [ ] Registered an account in the deployed UI, created a test alert, and confirmed it persists across browser reloads.

### Troubleshooting
- **CORS error in browser:** Verify `APP_ORIGINS` on `firstshow-api` exactly matches your Vercel URL (`https://...`, no trailing slash).
- **API `/api/health` returns 503 (`database: "unreachable"`):** Check `POCKETBASE_URL` and confirm `firstshow-pocketbase` is running and healthy.
- **`401 Session expired or invalid`:** Sign out and sign back in; verify `firstshow-api` can reach `firstshow-pocketbase`.
- **Providers show `Not connected`:** Expected until official partner API credentials (`BOOKMYSHOW_*` / `DISTRICT_*`) are supplied on Render.

---

## 10. Disconnected Integrations (Pending Authorized Access)

The following integrations are modularized and honestly report **Not connected** / unconfigured until you supply official access:
1. **BookMyShow Partner API** (`BOOKMYSHOW_API_BASE_URL`, `BOOKMYSHOW_API_KEY`, `BOOKMYSHOW_PARTNER_ID`, `BOOKMYSHOW_HEALTH_PATH`, `BOOKMYSHOW_SHOWTIMES_PATH`)
2. **District Partner API** (`DISTRICT_API_BASE_URL`, `DISTRICT_API_KEY`, `DISTRICT_PARTNER_ID`, `DISTRICT_HEALTH_PATH`, `DISTRICT_SHOWTIMES_PATH`)
3. **Transactional Email Delivery** (`EMAIL_PROVIDER_API_KEY` for Resend + `EMAIL_FROM_ADDRESS`) — in-app notifications still record normally; emails are only sent when configured.
4. **Server Web Push (VAPID)** (`PUSH_VAPID_PUBLIC_KEY`, `PUSH_VAPID_PRIVATE_KEY`, `PUSH_VAPID_SUBJECT`) — browser `Notification` previews work when permitted while the app is open; background push requires VAPID subscription storage.
5. **Telegram Bot Delivery** — marked as a future integration in the UI.

---

## Future Improvements

- Add GitHub Actions CI running `npm run lint`, `npm run build`, and `npm test` on every PR.
- Add persistent Web Push (VAPID) subscription storage for background browser alerts.
- Connect authorized BookMyShow / District partner APIs and Resend email delivery once credentials are provisioned.

---

## Author

**Keshaboina Karthik** — [GitHub](https://github.com/keshaboinakarthikyadav05-sketch) · [LinkedIn](https://www.linkedin.com/in/keshaboina-karthik-yadav-200510o)
