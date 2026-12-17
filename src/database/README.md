# Fomous database layer

PostgreSQL 15+ schema, migrations, repositories, and integration tests for Fomous.
The canonical data model is `src/database/database.md`; this folder implements it
with Drizzle ORM (`drizzle-orm/node-postgres` + `pg`).

All runtime files here are server-only. Never import them from a client
component. The Next.js server alias is re-exported from `src/server/db.ts`.

## Folder overview

| Path | Purpose |
| --- | --- |
| `client.ts` | Lazy `pg` pool, Drizzle client (`db`), `getDb()`, `pingDatabase()`, `closeDb()`. Importing it does not open a connection. |
| `index.ts` | Public barrel for the client, schema, repositories, and password helpers. |
| `drizzle.config.ts` | Drizzle Kit config used by `pnpm db:generate`; reads `DATABASE_URL`. |
| `migrate.ts` | Applies all versioned migrations with Drizzle's migrator. |
| `schema/enums.ts` | All eight PostgreSQL enums. |
| `schema/columns.ts` | Shared `citext` custom column type. |
| `schema/users.ts`, `clubs.ts`, `club-memberships.ts`, `tags.ts`, `events.ts`, `event-tags.ts`, `event-resources.ts`, `user-club-subscriptions.ts`, `calendar-connections.ts`, `calendar-event-links.ts`, `feed-fetch-checkpoints.ts`, `feed-fetch-runs.ts` | One table per file, with columns, checks, indexes, and inferred insert/select/update types. |
| `schema/relations.ts` | Drizzle `relations()` mappings for one-to-one, one-to-many, and event/tag many-to-many access. |
| `schema/index.ts` | Barrel for the schema modules. |
| `repositories/users.ts`, `clubs.ts`, `club-memberships.ts`, `tags.ts`, `events.ts`, `event-tags.ts`, `event-resources.ts`, `subscriptions.ts`, `calendar-connections.ts`, `calendar-event-links.ts`, `feed-fetch-checkpoints.ts`, `feed-fetch-runs.ts` | One query module per table with create, read, list/filter/sort/paginate, update, and delete helpers. |
| `repositories/types.ts` | Shared pagination metadata, sort types, and `escapeLike`. All queries use bound parameters. |
| `repositories/index.ts` | Repository barrel. |
| `auth/password.ts` | bcrypt hashing (cost 12) and verification helpers. |
| `migrations/0000_unique_psylocke.sql`, `migrations/0001_long_dragon_man.sql` | Versioned schema changes, constraints, indexes, extensions, and triggers. |
| `migrations/meta/_journal.json`, `migrations/meta/0000_snapshot.json`, `migrations/meta/0001_snapshot.json` | Drizzle Kit journal and schema snapshots. Do not edit by hand. |
| `seed/seed.ts` | Idempotent sample data (skips if users already exist). |
| `tests/global-setup.ts` | Drops/recreates `public` and `drizzle`, then applies all migrations once. |
| `tests/setup.ts` | Truncates all tables before every test and closes the pool after each file. |
| `tests/helpers.ts` | Shared fixtures and SQLSTATE assertions. |
| `tests/schema.test.ts`, `crud.test.ts`, `security.test.ts`, `injection.test.ts` | Schema integrity, repository CRUD, password/token handling, and injection-safety suites. |
| `vitest.config.mts` | Vitest configuration (Node environment, no file parallelism, destructive global setup). |
| `docker-compose.yml` | Local PostgreSQL 15 container on port `5433`. |
| `database.md` | Schema specification and business rules (source of truth). |
| `.env.example` (repo root) | Local `DATABASE_URL` template. |
| `src/server/db.ts` | Server boundary: re-exports `db`, connection helpers, and the schema namespace. |

## Prerequisites and environment

- Node.js 22+ and pnpm 10 (`packageManager` is pinned in the root `package.json`).
- Docker Engine with the Compose v2 plugin (`docker compose`).
- No local PostgreSQL installation is required.

```bash
pnpm install
cp .env.example .env
```

The default URL matches the Compose service:

```dotenv
DATABASE_URL=postgresql://fomous:fomous@localhost:5433/fomous
```

Port `5433` is used to avoid colliding with a local PostgreSQL on `5432`.

## Running the database

Start PostgreSQL and wait for its health check:

```bash
pnpm db:up
```

Apply all pending migrations:

```bash
pnpm db:migrate
```

Optionally load sample users, a verified club, memberships, tags, events, a
recap, a subscription, and feed checkpoints:

```bash
pnpm db:seed
```

Seeded users (local password for all: `Password123!`):

- `admin@fomous.local` — platform admin
- `organizer@fomous.local` — club organizer
- `student@fomous.local` — student

Seed is safe to re-run: it skips when the `users` table is not empty.

### Schema changes

Edit the Drizzle schema first, then generate a migration:

```bash
pnpm db:generate
# Review the generated SQL under src/database/migrations/
pnpm db:migrate
```

Drizzle Kit does not model PostgreSQL triggers or extensions. The initial
migration contains the hand-written statements for extensions,
`set_updated_at`, membership role checks, event creator/publication checks,
hard-delete protection, and tag-slug immutability.
When a new migration needs triggers, add them to the generated SQL before applying
it. For example, `0001_long_dragon_man.sql` redefines
`prevent_event_hard_delete()` so a null `end_at` is handled explicitly after the
schedule columns became nullable. Never modify migration metadata by hand.

## Testing the database

Start PostgreSQL first, then run the integration suite:

```bash
pnpm db:up
pnpm db:test
```

Run one file or one test while iterating:

```bash
pnpm exec vitest run --config src/database/vitest.config.mts src/database/tests/crud.test.ts
pnpm exec vitest run --config src/database/vitest.config.mts -t "supports event CRUD"
```

The suite covers migrations/schema integrity, FK and unique violations, all
repositories' CRUD paths, nullable event schedules, soft deletes,
pagination/filtering/sorting, SQL-injection payloads, password hashing, and
OAuth-token redaction.

> **Warning:** global test setup drops and recreates the `public` and `drizzle`
> schemas, then reapplies every migration. Point `DATABASE_URL` only at a local
> or disposable test database. Never run `pnpm db:test` against production.

## Stopping and clearing

Stop the container but keep the data volume:

```bash
pnpm db:down
```

Remove the container **and its data volume** for a clean slate:

```bash
docker compose -f src/database/docker-compose.yml down -v
```

One-command reset (wipe, start, migrate):

```bash
pnpm db:reset
```

After a reset, the schema is empty until `pnpm db:migrate` (or `pnpm db:seed`,
which assumes migrations have run). `pnpm db:seed` does not migrate.

## Implementation notes

- **Naming:** PostgreSQL tables/columns are `snake_case`; TypeScript properties and
  inferred types are `camelCase`. UUID primary keys use `gen_random_uuid()`.
- **Pagination:** every list function returns
  `{ items, total, page, limit, totalPages }`. `limit` is clamped to `1..100`;
  `page` is clamped to `>= 1`.
- **Sorting/filtering:** sort keys are selected from fixed maps, not interpolated
  into SQL. Search uses `ILIKE` with escaped wildcards and bound parameters.
- **Soft delete/deactivation:** clubs and events use `deleted_at` and standard
  reads exclude deleted rows unless `includeDeleted` is passed. Users use
  `is_active`, tags and feed checkpoints use `is_active`, and calendar connections
  use `revoked_at`; their list/find functions expose matching filters.
- **Lifecycle:** `events.publication_status` is stored, but `upcoming` /
  `happening_now` / `archived` is derived from `start_at`/`end_at` at read time.
  A null `end_at` stays `upcoming` before `start_at` and `happening_now` after it;
  a null `start_at` is `upcoming` unless a known `end_at` has passed. Use
  `getEventLifecycleStatus()` or the matching `lifecycle` list filter. No status
  cron is needed. Event sorts use `NULLS LAST` in both directions.
- **Passwords:** stored in `users.password_hash` as bcrypt hashes (SSO-only users
  may have `NULL`). `createUser`/`updateUser` accept plaintext `password` and hash
  it internally. Standard user reads and lists never select `password_hash`; use
  `findUserCredentialsByEmail` only inside server-side auth code and
  `verifyUserPassword` for login checks.
- **OAuth secrets:** `calendar_connections` tokens are encrypted by the
  application before storage. Repository reads return `PublicCalendarConnection`
  without tokens; only `findCalendarConnectionCredentials` returns them, for
  server-side sync jobs.
- **Raw SQL:** repository functions use Drizzle expressions, so filters, sort
  directions, and pagination are parameterized. Do not build SQL with string
  concatenation or template interpolation of user input.
