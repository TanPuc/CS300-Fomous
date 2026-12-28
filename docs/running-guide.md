# Running & Testing Guide — Fomous

This guide walks through setting up **Fomous** (`CS300-Fomous`) from a completely clean machine (no dependencies installed), running the application locally, and running end-to-end tests with **Cypress**.

---

## 1. Prerequisites

Install the following tools before starting:

1. **Git** — to clone the repository.
2. **Node.js 22+** — [Download Node.js](https://nodejs.org/) (LTS 22 or newer).
3. **pnpm 10** — the project pins `pnpm@10.33.0` in `package.json`. Enable it via Corepack (bundled with Node.js) or install globally:
   ```bash
   corepack enable
   corepack prepare pnpm@10.33.0 --activate
   ```
   *(Alternatively: `npm install -g pnpm@10.33.0`)*
4. **Docker Desktop / Docker Engine** with **Docker Compose v2** (`docker compose`) — used to run PostgreSQL 15 locally and to spin up isolated database containers during Cypress E2E runs. No local PostgreSQL installation is needed.

Verify your environment:

```bash
node -v        # v22.x or newer
pnpm -v        # 10.33.0
docker -v      # Docker Engine
docker compose version
```

---

## 2. Clone & Install Dependencies

1. Clone the repository and enter the project directory:
   ```bash
   git clone <repository-url>
   cd CS300-Fomous
   ```

2. Install all Node.js dependencies (including Next.js, Drizzle ORM, and Cypress):
   ```bash
   pnpm install
   ```

   > **Note on Cypress binary installation:** `package.json` (`allowScripts`) and `pnpm-workspace.yaml` (`onlyBuiltDependencies`) are preconfigured to allow `cypress` and `esbuild` build scripts so `pnpm install` downloads the Cypress binary automatically.
   >
   > You can verify Cypress installed properly with:
   > ```bash
   > pnpm exec cypress verify
   > ```
   > If the binary is missing, install it manually with `pnpm exec cypress install`.

---

## 3. Configure Environment Variables

Open `.env.local` and configure the values:

```dotenv
# PostgreSQL connection string (matches root docker-compose.yml on port 5433)
DATABASE_URL=postgresql://fomous:fomous@localhost:5433/fomous

# Auth0 configuration (for protected routes and user login)
APP_BASE_URL=http://localhost:3000
AUTH0_DOMAIN=your-tenant.us.auth0.com
AUTH0_CLIENT_ID=your-auth0-client-id
AUTH0_CLIENT_SECRET=your-auth0-client-secret
AUTH0_SECRET=replace-with-32-byte-hex-secret

# Optional frontend API base URL override (empty = same-origin /api/*)
NEXT_PUBLIC_API_BASE_URL=

# Optional CORS allowed origin for external consumers (e.g. http://localhost:3000)
CORS_ALLOWED_ORIGIN=

# Google Calendar OAuth sync (required only for Google Calendar sync during registration)
GOOGLE_CLIENT_ID=your-google-oauth-client-id
GOOGLE_CLIENT_SECRET=your-google-oauth-client-secret
# Optional overrides (default to AUTH0_SECRET and the incoming request origin)
GOOGLE_OAUTH_STATE_SECRET=
NEXT_PUBLIC_APP_URL=http://localhost:3000
```

> **Google Calendar OAuth setup:** If you want to test Google Calendar sync, create an OAuth 2.0 Web Client in Google Cloud Console with the Google Calendar API enabled and add `http://localhost:3000/api/auth/google-calendar/callback` as an authorized redirect URI. Registration in Fomous still works without Google Calendar credentials ("Continue without calendar").

### Generating `AUTH0_SECRET`

Generate a valid 32-byte hex secret with Node.js:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

> **Tip:** If you only want to browse public pages (like `/events` or `/calendar`) without setting up a real Auth0 tenant yet, you can still use placeholder values for `AUTH0_DOMAIN`, `AUTH0_CLIENT_ID`, and `AUTH0_CLIENT_SECRET`, along with any 64-character hex string for `AUTH0_SECRET`. Real Auth0 credentials are required only to complete the hosted login/signup flow.

### Auth0 Allowed Logout URLs

Before enabling the Admin Dashboard or testing account suspension/reactivation with Auth0, add these exact post-logout URLs (for every origin in `APP_BASE_URL`) to **Allowed Logout URLs** in your Auth0 Application settings:

- `http://localhost:3000`
- `http://localhost:3000/account-suspended`
- `http://localhost:3000/session-expired`

For staging or production deployments, register the matching `<APP_BASE_URL>`, `<APP_BASE_URL>/account-suspended`, and `<APP_BASE_URL>/session-expired` URLs.

---

## 4. Set Up the Local Database

Make sure Docker is running, then start PostgreSQL, apply migrations, and seed synthetic data:

0. **Ensure `docker-compose.yml` exists in the repository root:**
   `docker-compose.yml` is listed in `.gitignore`. On a fresh clone, create `docker-compose.yml` in the repository root (matching `DATABASE_URL` on port `5433`):
   ```yaml
   services:
     postgres:
       image: postgres:15-alpine
       container_name: fomous-postgres
       environment:
         POSTGRES_USER: fomous
         POSTGRES_PASSWORD: fomous
         POSTGRES_DB: fomous
       ports:
         - "5433:5432"
       volumes:
         - fomous-postgres-data:/var/lib/postgresql/data
       healthcheck:
         test: ["CMD-SHELL", "pg_isready -U fomous -d fomous"]
         interval: 2s
         timeout: 5s
         retries: 20

   volumes:
     fomous-postgres-data:
   ```

1. **Start PostgreSQL 15** (runs on host port `5433` to avoid conflicting with any local PostgreSQL on `5432`):
   ```bash
   pnpm db:up
   ```

2. **Apply database migrations:**
   ```bash
   pnpm db:migrate
   ```
   This applies all committed Drizzle migrations in order (`0000_unique_psylocke`, `0001_user_profile`, and `0002_event_registrations`). You do **not** need to run `pnpm db:generate` during normal setup—only run `pnpm db:generate` after editing schema files under `src/database/schema/`.

3. **Generate synthetic sample data (recommended for local dev):**
   ```bash
   pnpm db:seed
   ```

   Seeding is idempotent and uses timestamps relative to the current time (so upcoming events are always open for testing registration, My Events, and Google Calendar sync). It creates:
   - **Sample users** (local password for all: `Password123!`):
     - `admin@fomous.local` (`platform_admin`)
     - `organizer@fomous.local` (`club_organizer`)
     - `student@fomous.local` (`student`)
   - 6 verified clubs, 7 tags (including `drl`), 12 events (happening now, upcoming, past with resources, draft, and cancelled), a club subscription, and feed fetch checkpoints.

   > **Note:** `pnpm db:seed` replaces the earlier manual `psql` `INSERT` snippet from `feat/calendar-sync`. To inspect the database directly at any time, run:
   > ```bash
   > docker exec -it fomous-postgres psql -U fomous -d fomous
   > ```

### Useful Database Commands

| Command | Description |
| --- | --- |
| `pnpm db:up` | Start PostgreSQL container and wait until healthy |
| `pnpm db:down` | Stop PostgreSQL container (keeps data volume) |
| `pnpm db:migrate` | Run pending Drizzle migrations from `src/database/migrations/` |
| `pnpm db:seed` | Insert idempotent sample data |
| `pnpm db:reset` | Wipe container + volume, restart PostgreSQL, and re-run migrations |
| `pnpm db:generate` | Generate a new Drizzle SQL migration after schema edits |

---

## 5. Run the Application

### Development Mode

Start the Next.js development server:

```bash
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

Key routes:
- `/` — Sign-in page
- `/register` — Registration page
- `/events` — Event discovery grid
- `/events/[slug]` — Event details, in-app registration, and optional Google Calendar sync
- `/calendar` — Event calendar view
- `/dashboard` — My Events (registered/past events and Google Calendar sync status; requires sign-in)
- `/profile` — User profile and account settings (requires sign-in)

### Localhost Email Digest (Mailpit)

The event digest sends one email per eligible subscriber with upcoming published events from their subscribed verified clubs (7-day lookahead, Asia/Ho_Chi_Minh dates). Run it on demand or with the local scheduler. Scheduled runs depend on the local scheduler process staying active.

1. Start a local catch-all SMTP server with [Mailpit](https://github.com/axllent/mailpit) (Docker required):
   ```bash
   docker run --rm -p 1025:1025 -p 8025:8025 axllent/mailpit
   ```
   SMTP listens on `localhost:1025` and the inbox UI is at [http://localhost:8025](http://localhost:8025).
2. Add these to `.env.local` so `pnpm dev` actually delivers mail instead of only logging it to `email_deliveries`:
   ```dotenv
   SMTP_HOST=localhost
   SMTP_PORT=1025
   SMTP_SECURE=false
   APP_BASE_URL=http://localhost:3000
   ```
3. With `pnpm dev` and the migrations/seed applied, trigger the digest from another terminal:
   ```bash
   pnpm digest:run
   ```
   The route `GET /api/cron/email-digest` is idempotent per ICT date (tracked in `email_digest_runs`), so running it twice on the same day returns `skipped: true`. For testing:
   ```bash
   pnpm digest:run --date 2026-12-28   # pretend it is that ICT date
   pnpm digest:run --force             # re-send for today's ICT date
   ```
   Inspect sent messages in Mailpit (`http://localhost:8025`) and check `email_deliveries` (`template_type = 'event_digest'`) and `email_digest_runs`.
4. To run the digest automatically once a day while you keep a terminal open, start the local scheduler instead of (or alongside) calling `pnpm digest:run` manually:
   ```bash
   pnpm digest:schedule              # fires daily at 07:00 Asia/Ho_Chi_Minh
   pnpm digest:schedule --run-now     # fire immediately, then schedule the next 07:00 ICT
   pnpm digest:schedule --hour 8      # choose a different ICT hour (0-23)
   ```
   Press `Ctrl+C` to stop it. It calls the same `/api/cron/email-digest` route, so `pnpm dev` (or `pnpm start`) must be running; duplicate calls on the same ICT date are skipped automatically.

### Production Build & Start

To test a production build locally:

```bash
pnpm build
pnpm start
```

> **Note (Windows / Turbopack):** If `pnpm build` hits a Turbopack CSS worker error, build with webpack instead: `pnpm exec next build --webpack`, then run `pnpm start`.

The production server also listens on [http://localhost:3000](http://localhost:3000).

---

## 6. Testing with Cypress

Cypress is configured in `cypress.config.ts`:
- **Base URL:** Direct Cypress runs default to `http://localhost:3000`. Isolated runs select their own loopback port.
- **E2E specs:** `tests/cypress/e2e/` contains Calendar, Grid, Profile, Admin, and System specs.
- **Support file:** `tests/cypress/support/e2e.ts` (with suite-specific helpers and fixture hooks in `tests/cypress/support/calendar.ts` and `tests/cypress/support/event-grid.ts`)
- **Database fixture tasks:** Registered in `tests/cypress/tasks.ts`. The isolated runner applies migrations and prepares each suite’s fixtures in a separate PostgreSQL database.
- **Viewport:** `1280 × 1000`
- **Screenshots:** `tests/cypress/artifacts/screenshots` (video recording is disabled)

### Option A: Run the Full E2E Matrix

Start Docker, install dependencies and the Cypress binary, then run:

```bash
pnpm test:e2e
```

The command runs Calendar, Grid, Profile, Admin, and System sequentially against production builds. Each suite starts its own application server and disposable PostgreSQL database with the required fixtures and sessions. A failed suite makes the command exit nonzero after the other suites have run. Isolated runs save screenshots in suite folders under `tests/cypress/artifacts/screenshots/`.

Use `pnpm test:e2e:grid`, `pnpm test:e2e:calendar`, `pnpm test:e2e:profile`, `pnpm test:e2e:admin`, or `pnpm test:e2e:system` to run a single suite.

### Option B: Interactive Cypress UI (`cypress open`)

Use the Cypress interactive runner when writing or debugging tests while `pnpm db:up` and `pnpm dev` are running:

```bash
pnpm test:e2e:open
```

Choose **E2E Testing**, pick a browser, and click any spec under `tests/cypress/e2e/event-calendar/` or `tests/cypress/e2e/event-grid/` to run it interactively with time-travel debugging.

With a development server and a database intended for test fixtures, target a spec directly with `pnpm exec cypress run --spec tests/cypress/e2e/event-grid/feed.cy.ts`. Use the isolated Admin and System commands for their additional fixture setup.

### Option C: Isolated Calendar-Only Harness

To run only the Event Calendar specs against a disposable `postgres:15` Docker container and a production webpack build, start Docker and run:

```bash
pnpm test:e2e:calendar
```

Or run a single calendar spec through the harness after `pnpm exec next build --webpack`:

```bash
node tests/cypress/run-calendar.mjs --spec tests/cypress/e2e/event-calendar/entry.cy.ts
```

### Isolated Profile Tests

Start Docker, then run the profile tests from the repository root.

```bash
pnpm test:e2e:profile
```

The runner builds the app, applies migrations to a disposable PostgreSQL database, and uses Auth0 SDK test sessions to exercise profile editing and account access. For manual testing, run `pnpm db:migrate` against your local database and open `/profile` using your configured Auth0 sign-in.

### System Test Cases

```bash
pnpm test:e2e:system
```

Each isolated suite selects an available loopback port. The runner starts a disposable PostgreSQL 15 container, applies the committed migrations, and deletes the container when the run ends. System fixtures create unique students, organizers, administrators, events, and clubs for each test. The system specs run in CI and are excluded from the development-server Cypress command so those fixtures never run against the development database.

Keep running the Grid, Calendar, Admin, and Profile suites for their existing cases. The [Cypress coverage notes](../tests/cypress/system-coverage.md) map both sets of specs to the workbook case IDs and list the expectations that still need product changes or live integration checks.

### Component Testing

`cypress.config.ts` also configures Cypress Component Testing (`next` + `webpack`). Launch it with:

```bash
pnpm exec cypress open --component
# or headlessly:
pnpm exec cypress run --component
```

### Available E2E Specs

#### Event Grid (`tests/cypress/e2e/event-grid/`)
- `feed.cy.ts` — Default `/events` feed, card metadata, registration states, hidden drafts/cancelled events, and Grid ↔ Calendar switcher
- `lifecycle.cy.ts` — Switching between Upcoming, Happening Now, Past, and All statuses
- `filters.cy.ts` — Tag, club, DRL-only switch, date range, keyword search, empty state recovery, and `?club=` query initialization
- `sort-pagination.cy.ts` — Sorting (`soonest`, `latest`, `title`) and multi-page pagination
- `details-and-retry.cy.ts` — Event detail page, Google Calendar link, club events link, resources section, and API error retry

#### Event Calendar (`tests/cypress/e2e/event-calendar/`)
- `entry.cy.ts` — Navigating to Calendar from the navbar / view switcher and returning to Grid
- `views.cy.ts` — Switching between Month, Week, and Day calendar views
- `navigation.cy.ts` — Date navigation (previous, next, today)
- `details.cy.ts` — Event detail modal / drawer inspection
- `preview.cy.ts` — Event preview interactions
- `overlaps.cy.ts` — Overlapping event layout handling
- `search.cy.ts` — Searching events on the calendar
- `tags.cy.ts` — Filtering events by tag
- `registration.cy.ts` — Registration links and deadline states
- `empty.cy.ts` — Empty state rendering
- `retry.cy.ts` — Error state and retry behavior

---

## 7. Other Test Suites & Checks

| Command | What it runs |
| --- | --- |
| `pnpm test:unit` | Vitest unit test suite (`vitest.unit.config.mts`) — tests `/api/events/register`, Google Calendar helpers, and OAuth state signing (no DB required) |
| `pnpm test` | Node.js test suite (`tests/auth-flow.test.mjs`) — spins up `next dev` on port `3217` and verifies Auth0 login/signup flows |
| `pnpm db:test` | Vitest database integration suite (`src/database/tests/*.test.ts`) — requires `pnpm db:up`. **Warning:** drops and recreates `public` and `drizzle` schemas on `DATABASE_URL` |
| `pnpm lint` | ESLint across the codebase |

---

## 8. Troubleshooting

- **`pnpm` command not found:** Run `corepack enable` in an elevated/admin terminal, or install pnpm globally via `npm install -g pnpm@10.33.0`.
- **Docker connection refused / `pnpm db:up` fails:** Make sure Docker Desktop (or the Docker daemon on Linux) is running before executing `pnpm db:up` or `pnpm test:e2e:calendar`.
- **Port `3000` or `5433` already in use:** Check the ports used by your development server and database. The isolated E2E commands select available ports for both.
- **Container name `/fomous-postgres` already in use:** If you previously started Postgres from `src/database/docker-compose.yml`, remove the old container once with `docker rm -f fomous-postgres` and re-run `pnpm db:up`.
- **Cypress fails to launch on Linux/WSL:** Install the required OS libraries documented in the [Cypress Linux prerequisites](https://docs.cypress.io/app/get-started/install-cypress#Linux-Prerequisites) (e.g., `libgtk2.0-0`, `libgtk-3-0`, `libgbm-dev`, `libnotify-dev`, `libnss3`, `libxss1`, `libasound2`).
- **Cypress binary not found after `pnpm install`:** Run `pnpm exec cypress install` and verify with `pnpm exec cypress verify`.
- **Database schema out of sync:** Run `pnpm db:reset && pnpm db:seed` to recreate the local database cleanly from migrations.
