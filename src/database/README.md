# Fomous database layer

PostgreSQL 15+ schema, migrations, repositories, and integration tests for Fomous.
The canonical data model and business rules are documented in `docs/database.md`
(24 tables, 16 PostgreSQL enums); this folder implements it with Drizzle ORM
(`drizzle-orm/node-postgres` + `pg`).

Everything here is server-side code. Never import `src/database/*` from a
`"use client"` component or other client bundle. The Next.js server boundary is
`src/server/db.ts`, which re-exports the client, connection helpers, and schema
namespace.

## Folder overview

| Path | Purpose |
| --- | --- |
| `client.ts` | Lazy `pg` pool and Drizzle client (`db` proxy), `getPool()`, `getDb()`, `getDatabaseUrl()`, `pingDatabase()`, `closeDb()`. Importing the module does not connect; the pool opens on first query. |
| `index.ts` | Public barrel for the client, schema/types, repositories, and password helpers. |
| `drizzle.config.ts` | Drizzle Kit config used by `pnpm db:generate`; loads `.env.local` then `.env`, defaults to the local port-5433 URL, and writes migrations to `migrations/`. |
| `migrate.ts` | Applies all pending versioned migrations with Drizzle's migrator. |
| `schema/enums.ts` | All 16 PostgreSQL enums (`user_role`, `club_status`, `event_publication_status`, `event_lifecycle_status`, `event_resource_type`, `calendar_provider`, `calendar_sync_status`, `feed_run_status`, `feed_post_status`, `feed_review_status`, `admin_audit_action`, `event_audit_action`, `club_membership_role`, `club_audit_action`, `notification_type`, `email_delivery_status`) plus inferred TypeScript union types. |
| `schema/columns.ts` | Shared `citext` custom column type. |
| `schema/*.ts` table modules | One module per table (24 total): `users.ts`, `clubs.ts`, `club-memberships.ts`, `club-audit-logs.ts`, `tags.ts`, `events.ts`, `event-tags.ts`, `event-resources.ts`, `event-audit-logs.ts`, `event-registrations.ts`, `media-assets.ts`, `user-club-subscriptions.ts`, `user-tag-subscriptions.ts`, `calendar-connections.ts`, `calendar-event-links.ts`, `notifications.ts`, `email-deliveries.ts`, `club-announcements.ts`, `admin-audit-logs.ts`, `feed-posts.ts`, `feed-extracted-events.ts`, `feed-fetch-runs.ts`, `feed-fetch-errors.ts`, `feed-fetch-checkpoints.ts`. Each defines columns, constraints/checks, indexes, and inferred insert/select/update types. |
| `schema/relations.ts` | Drizzle `relations()` mappings for one-to-one, one-to-many, and event/tag many-to-many access. |
| `schema/index.ts` | Barrel for the schema modules. |
| `repositories/*.ts` modules | Query modules per table/domain: `users.ts`, `clubs.ts`, `club-memberships.ts`, `club-audit-logs.ts`, `club-announcements.ts`, `tags.ts`, `events.ts`, `event-tags.ts`, `event-resources.ts`, `event-audit-logs.ts`, `event-registrations.ts`, `media-assets.ts`, `subscriptions.ts` (user/club subscriptions), `tag-subscriptions.ts` (user/tag subscriptions), `calendar-connections.ts`, `calendar-event-links.ts`, `notifications.ts`, `email-deliveries.ts`, `admin-audit-logs.ts` (admin directory plus transactional authorization/audit updates), `feed-posts.ts`, `feed-extracted-events.ts`, `feed-fetch-runs.ts`, `feed-fetch-errors.ts`, `feed-fetch-checkpoints.ts`. |
| `repositories/types.ts` | Shared pagination metadata/helpers (`DEFAULT_PAGE_SIZE = 20`, `MAX_PAGE_SIZE = 100`), sort types, and `escapeLike`. All queries use bound parameters. |
| `repositories/index.ts` | Repository barrel. |
| `auth/password.ts` | bcrypt hashing (cost 12) and verification helpers. |
| `migrations/0000_unique_psylocke.sql` … `migrations/0009_nullable_event_schedule.sql` | Versioned schema changes, constraints, indexes, extensions, and hand-maintained trigger functions. |
| `migrations/meta/` | Drizzle Kit journal and schema snapshots. Do not edit these by hand. |
| `seed/seed.ts` | Idempotent sample data for local development. |
| `tests/global-setup.ts` | Drops and recreates `public` and `drizzle`, then applies every migration once before the suite. |
| `tests/setup.ts` | Truncates all tables before every test (`RESTART IDENTITY CASCADE`) and closes the pool after each test file. |
| `tests/helpers.ts` | Shared fixtures (`createAdmin`, `createOrganizer`, `createStudent`, `createVerifiedClub`, `createOrganizerWithClub`, `createDraftEvent`) and SQLSTATE assertions. |
| `tests/schema.test.ts`, `crud.test.ts`, `security.test.ts`, `injection.test.ts`, `admin-authorization.test.ts` | Migration/schema integrity, repository CRUD, password/secret handling, injection safety, and admin authorization/audit suites. |
| `vitest.config.mts` | Vitest configuration (Node environment, no file parallelism, 30s timeouts, destructive global setup, per-test truncation). |
| `docker-compose.yml` (repository root, gitignored) | Local PostgreSQL 15 container on port `5433`. Create it from the template in `docs/running-guide.md`; it is not stored inside `src/database/`. |
| `.env.example` (repository root) | Local environment template, including `DATABASE_URL`. |
| `docs/database.md` | Canonical schema specification and business rules (source of truth). |
| `src/server/db.ts` | Server boundary: re-exports the client, connection helpers, and schema namespace. |

## Prerequisites and environment

- Node.js 22+ and pnpm 10.33.0 (`packageManager` is pinned in the root `package.json`).
- Docker Engine with the Compose v2 plugin (`docker compose`).
- No local PostgreSQL installation is required.
- A root `docker-compose.yml` (gitignored) matching `DATABASE_URL`; see the
  template in `docs/running-guide.md`.

```bash
pnpm install
cp .env.example .env.local
```

The scripts and tests load `.env.local` first and then `.env`; `.env.local` takes
precedence. The default URL matches the root Compose service:

```dotenv
DATABASE_URL=postgresql://fomous:fomous@localhost:5433/fomous
```

Port `5433` avoids colliding with a local PostgreSQL on `5432`.

## Running the database

Start PostgreSQL and wait for its health check:

```bash
pnpm db:up
```

Apply all pending migrations:

```bash
pnpm db:migrate
```

Optionally load sample data (requires migrations first; `pnpm db:seed` does not
migrate):

```bash
pnpm db:seed
```

The seed is idempotent and safe to re-run: it looks up each seeded record by
natural key or slug and creates only missing rows. It seeds:

- Local accounts (local password for all: `Password123!`):
  - `admin@fomous.local` — `platform_admin` (or `DEFAULT_ADMIN_EMAIL` when set, in which case the seeded admin has no local password)
  - `organizer@fomous.local` — `club_organizer`
  - `student@fomous.local` — `student`
- 6 verified clubs, 7 tags (including `drl`), and 12 events covering happening-now, upcoming, past events with resources, a draft, and a cancelled event.
- Sample club and tag subscriptions for the student.
- Daily feed fetch checkpoints (`05:00`, `12:00`, `18:00`).

### Schema changes

Edit the Drizzle schema first, then generate a migration:

```bash
pnpm db:generate
# Review the generated SQL under src/database/migrations/
pnpm db:migrate
```

Drizzle Kit does not model PostgreSQL extensions, trigger functions, or triggers.
Hand-maintained SQL is added to generated migration files and reviewed/committed:

- `0000_unique_psylocke.sql` installs `pgcrypto`, `citext`, `pg_trgm`, the shared `set_updated_at()` function and update triggers, and the initial membership/event/tag integrity triggers.
- `0006_club_verification_and_notifications.sql` redefines `enforce_club_membership_role` and `enforce_event_creator`, and adds community notification/announcement and audit structures.
- `0007_feed_extraction_review.sql` adds the feed pipeline/review tables and `set_updated_at` triggers for `feed_posts` and `feed_extracted_events`.
- `0008_allow_admin_campus_event_publication.sql` redefines `enforce_event_publication` for platform-admin campus-wide events.
- `0009_nullable_event_schedule.sql` makes `events.start_at`/`end_at` nullable, updates schedule/deadline checks, and redefines `prevent_event_hard_delete` to handle a null `end_at`.

When a new migration needs extensions, functions, or triggers, add those
statements to the generated SQL before applying it. Never modify
`migrations/meta/*` by hand.

## Testing the database

Start PostgreSQL first, then run the destructive integration suite:

```bash
pnpm db:up
pnpm db:test
```

Run one file or one test while iterating:

```bash
pnpm exec vitest run --config src/database/vitest.config.mts src/database/tests/crud.test.ts
pnpm exec vitest run --config src/database/vitest.config.mts -t "supports event CRUD"
```

The suite covers:

- migrations, extensions, all 16 enums, all 24 tables, checks, unique indexes, triggers, and FK/cascade behavior (`schema.test.ts`);
- repository CRUD paths, nullable event schedules, lifecycle filters, `NULLS LAST` sorting, soft deletes, subscription upserts, feed records, and OAuth-token redaction (`crud.test.ts`);
- bcrypt password storage/verification, SSO-only users, and absence of password/OAuth secrets from normal reads (`security.test.ts`);
- parameterized query safety, LIKE wildcard escaping, and safe fallbacks for tampered sort/pagination inputs (`injection.test.ts`);
- admin directory search/filter/sort, audit log snapshots, rollback when audit insertion fails, advisory-lock last-admin protection, and `DEFAULT_ADMIN_EMAIL` bootstrap behavior (`admin-authorization.test.ts`).

Database-layer unit tests without a database use the root `pnpm test:unit`
(Vitest config `vitest.unit.config.mts`).

> **Warning:** global test setup drops and recreates the `public` and `drizzle`
> schemas, then reapplies every migration. Point `DATABASE_URL` only at a local
> or disposable test database. Never run `pnpm db:test` against production.

## Stopping and clearing

Stop the container but keep the data volume:

```bash
pnpm db:down
```

Remove the container **and its data volume** for a clean slate (run from the
repository root; the Compose file is root-level and gitignored):

```bash
docker compose down -v
```

One-command reset (wipe, start, migrate):

```bash
pnpm db:reset
```

After a manual wipe (`docker compose down -v`), the schema is empty until
`pnpm db:migrate`; `pnpm db:seed` assumes migrations have already run.

## Implementation notes

- **Naming:** PostgreSQL tables/columns are `snake_case`; TypeScript properties and
  inferred types are `camelCase`. UUID primary keys use `gen_random_uuid()`.
- **Pagination:** most list functions accept `page`/`limit` and return
  `{ items, total, page, limit, totalPages }`. `limit` is clamped to `1..100`
  (default 20) and `page` to `>= 1`; `totalPages` is `0` for empty results.
  A few full-collection helpers (for example `listFeedFetchCheckpoints`,
  `listClubCategories`, `listOverlappingEvents`) return plain arrays.
- **Sorting/filtering:** list sort keys are selected from fixed maps, never
  interpolated into SQL. Search uses `ILIKE` with escaped wildcards and bound
  parameters; repository filters use parameterized Drizzle expressions.
- **Soft delete/deactivation:** clubs and events use `deleted_at`; standard reads
  and lists exclude soft-deleted rows unless `includeDeleted: true` is passed.
  Users, tags, and feed checkpoints use `is_active` with matching list filters;
  calendar connections use `revoked_at`/`includeRevoked` (disconnect sets
  `revoked_at`, and repository upsert clears it on reconnect).
- **Lifecycle:** `events.publication_status` is stored (`draft`/`published`/
  `cancelled`), but `upcoming` / `happening_now` / `archived` is derived from
  `start_at`/`end_at` at read time by `getEventLifecycleStatus()` or the matching
  `lifecycle` list filter:
  - `end_at IS NOT NULL AND now() >= end_at` -> `archived`
  - otherwise, `start_at IS NULL OR now() < start_at` -> `upcoming`
  - otherwise -> `happening_now`
  No status cron is needed. Event list sorts use `NULLS LAST` in both directions.
- **Trigger-backed integrity:** database triggers enforce membership organizer
  roles, event creator eligibility, publication/cancellation transitions
  (including verified-host-club and admin campus-event rules), hard-delete
  protection for published/cancelled/past/resource-bearing events, and tag-slug
  immutability once applied. `set_updated_at()` is attached to the tables listed
  in `docs/database.md`; it is intentionally not attached to
  `event_registrations`.
- **Admin authorization updates:** `updateUserAuthorization` runs in a
  transaction with an advisory lock, checks self/last-admin protections, updates
  the user, and inserts `admin_audit_logs` with actor/target snapshots; a failed
  audit insert rolls back the user update.
- **Passwords:** stored in `users.password_hash` as bcrypt hashes (SSO-only users
  may have `NULL`). `createUser`/`updateUser` accept plaintext `password` and hash
  it internally. Standard user reads and lists never select `password_hash`; use
  `findUserCredentialsByEmail` only inside server-side auth code and
  `verifyUserPassword` for login checks.
- **OAuth secrets:** `calendar_connections` tokens and sync tokens are stored as
  `text` secrets. Standard reads return `PublicCalendarConnection` without token
  fields; only credential-specific helpers (`findCalendarConnectionCredentials`,
  `findCalendarConnectionCredentialsByUserAndProvider`) return them for
  server-side sync code. Never log them or return them from APIs.
- **Raw SQL:** repository functions use Drizzle expressions, so filters, sort
  directions, and pagination are parameterized. Do not build SQL with string
  concatenation or template interpolation of user input.
