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
```

### Generating `AUTH0_SECRET`

Generate a valid 32-byte hex secret with Node.js:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

> **Tip:** If you only want to browse public pages (like `/events` or `/calendar`) without setting up a real Auth0 tenant yet, you can still use placeholder values for `AUTH0_DOMAIN`, `AUTH0_CLIENT_ID`, and `AUTH0_CLIENT_SECRET`, along with any 64-character hex string for `AUTH0_SECRET`. Real Auth0 credentials are required only to complete the hosted login/signup flow.

---

## 4. Set Up the Local Database

Make sure Docker is running, then start PostgreSQL, apply migrations, and seed sample data:

1. **Start PostgreSQL 15** (runs on host port `5433` to avoid conflicting with any local PostgreSQL on `5432`):
   ```bash
   pnpm db:up
   ```

2. **Apply database migrations:**
   ```bash
   pnpm db:migrate
   ```

3. **Seed sample data (optional, recommended for local dev):**
   ```bash
   pnpm db:seed
   ```

   Seeding is idempotent and creates:
   - **Sample users** (local password for all: `Password123!`):
     - `admin@fomous.local` (`platform_admin`)
     - `organizer@fomous.local` (`club_organizer`)
     - `student@fomous.local` (`student`)
   - Verified clubs, tags, published/draft/cancelled events, event resources, a subscription, and feed fetch checkpoints.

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
- `/calendar` — Event calendar view
- `/dashboard` — User dashboard

### Production Build & Start

To test a production build locally:

```bash
pnpm build
pnpm start
```

The production server also listens on [http://localhost:3000](http://localhost:3000).

---

## 6. Testing with Cypress

Cypress is configured in `cypress.config.ts`:
- **Base URL:** `http://localhost:3000`
- **E2E spec pattern:** `tests/cypress/e2e/**/*.cy.ts` (covers both `event-calendar` and `event-grid` suites)
- **Support file:** `tests/cypress/support/e2e.ts` (with suite-specific helpers and fixture hooks in `tests/cypress/support/calendar.ts` and `tests/cypress/support/event-grid.ts`)
- **Database fixture tasks:** Registered in `tests/cypress/tasks.ts` (`ensureCalendarFixtures` and `ensureEventGridFixtures`). Before each suite runs, Cypress automatically ensures the required fixtures exist in PostgreSQL and isolates the 2037 calendar fixtures from the current Event Grid feed so tests are repeatable in any order.
- **Viewport:** `1280 × 1000`
- **Screenshots:** `tests/cypress/artifacts/screenshots` (video recording is disabled)

### Option A: Run Against Local Dev Server & Docker DB (Recommended)

1. Make sure Docker is running, PostgreSQL is up, and migrations/seed are applied:
   ```bash
   pnpm db:up
   pnpm db:migrate
   pnpm db:seed
   ```
2. Start the Next.js development server in one terminal:
   ```bash
   pnpm dev
   ```
3. In a second terminal, run Cypress E2E tests:
   ```bash
   # Run all E2E specs (Event Calendar + Event Grid)
   pnpm test:e2e

   # Run only the Event Grid E2E specs (/events)
   pnpm test:e2e:grid

   # Run only the Event Calendar E2E specs (/calendar)
   pnpm exec cypress run --spec "tests/cypress/e2e/event-calendar/*.cy.ts"

   # Run a single spec file
   pnpm exec cypress run --spec tests/cypress/e2e/event-grid/feed.cy.ts

   # Run in a specific browser (e.g., chrome or electron)
   pnpm exec cypress run --browser chrome
   ```

### Option B: Interactive Cypress UI (`cypress open`)

Use the Cypress interactive runner when writing or debugging tests while `pnpm db:up` and `pnpm dev` are running:

```bash
pnpm test:e2e:open
```

Choose **E2E Testing**, pick a browser, and click any spec under `tests/cypress/e2e/event-calendar/` or `tests/cypress/e2e/event-grid/` to run it interactively with time-travel debugging.

### Option C: Isolated Calendar-Only Harness

To run only the Event Calendar specs against a fresh, disposable `postgres:15` Docker container and a production webpack build (requires port `3000` to be free):

```bash
pnpm test:e2e:calendar
```

Or run a single calendar spec through the harness after `pnpm exec next build --webpack`:

```bash
node tests/cypress/run-calendar.mjs --spec tests/cypress/e2e/event-calendar/entry.cy.ts
```

### Isolated Profile Tests

Start Docker and leave port `3229` free, then run the profile tests from the repository root.

```bash
pnpm test:e2e:profile
```

The runner builds the app, applies migrations to a disposable PostgreSQL database, and uses Auth0 SDK test sessions to exercise profile editing and account access. For manual testing, run `pnpm db:migrate` against your local database and open `/profile` using your configured Auth0 sign-in.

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
| `pnpm test` | Node.js test suite (`tests/auth-flow.test.mjs`) — spins up `next dev` on port `3217` and verifies Auth0 login/signup flows |
| `pnpm db:test` | Vitest database integration suite (`src/database/tests/*.test.ts`) — requires `pnpm db:up`. **Warning:** drops and recreates `public` and `drizzle` schemas on `DATABASE_URL` |
| `pnpm lint` | ESLint across the codebase |

---

## 8. Troubleshooting

- **`pnpm` command not found:** Run `corepack enable` in an elevated/admin terminal, or install pnpm globally via `npm install -g pnpm@10.33.0`.
- **Docker connection refused / `pnpm db:up` fails:** Make sure Docker Desktop (or the Docker daemon on Linux) is running before executing `pnpm db:up` or `pnpm test:e2e:calendar`.
- **Port `3000` or `5433` already in use:** Stop any running Next.js dev server before running `pnpm test:e2e:calendar`, or stop conflicting containers using `pnpm db:down`.
- **Cypress fails to launch on Linux/WSL:** Install the required OS libraries documented in the [Cypress Linux prerequisites](https://docs.cypress.io/app/get-started/install-cypress#Linux-Prerequisites) (e.g., `libgtk2.0-0`, `libgtk-3-0`, `libgbm-dev`, `libnotify-dev`, `libnss3`, `libxss1`, `libasound2`).
- **Cypress binary not found after `pnpm install`:** Run `pnpm exec cypress install` and verify with `pnpm exec cypress verify`.
- **Database schema out of sync:** Run `pnpm db:reset && pnpm db:seed` to recreate the local database cleanly from migrations.
