# Fomous Database Schema

## 1. Conventions

- PostgreSQL 15+, extensions: `pgcrypto`, `citext`, `pg_trgm`.
- UUID primary keys (`gen_random_uuid()`); `timestamptz` stored in UTC; UI renders `Asia/Ho_Chi_Minh`.
- `snake_case`; `_at` for timestamps, `is_`/`notify_` for booleans.
- Closed sets use enums. Editable tags use lookup tables.
- Public content is soft-deleted (`clubs.deleted_at`, `events.deleted_at`); reference data is deactivated with `is_active`.
- Every foreign key is indexed. Partial indexes are used for hot, filtered queries.
- Columns in §5 without an explicit NOT NULL are nullable.
- **Publication state and lifecycle state are separate.** `events.publication_status` is stored (`draft`/`published`/`cancelled`); lifecycle (`Upcoming`/`Happening Now`/`Archived`) is derived from `start_at`/`end_at`, so no cron job is needed to keep it correct.

## 2. Entity relationship diagram

Attributes, keys, and constraints are listed in §5; the diagrams show relationships only.

Core entities:

```mermaid
erDiagram
    USERS ||--o{ CLUBS : creates
    USERS |o--o{ CLUBS : verifies
    USERS ||--o{ CLUB_MEMBERSHIPS : joins
    CLUBS ||--o{ CLUB_MEMBERSHIPS : has
    CLUBS |o--o{ EVENTS : hosts
    USERS ||--o{ EVENTS : creates
    EVENTS ||--o{ EVENT_TAGS : tagged_with
    TAGS ||--o{ EVENT_TAGS : applied_to
    EVENTS ||--o{ EVENT_RESOURCES : owns
    USERS |o--o{ EVENT_RESOURCES : adds
    USERS ||--o{ USER_CLUB_SUBSCRIPTIONS : follows
    CLUBS ||--o{ USER_CLUB_SUBSCRIPTIONS : followed_by
    USERS ||--o{ CALENDAR_CONNECTIONS : authorizes
    CALENDAR_CONNECTIONS ||--o{ CALENDAR_EVENT_LINKS : syncs
    EVENTS ||--o{ CALENDAR_EVENT_LINKS : mirrored_to
    USERS |o--o{ FEED_FETCH_CHECKPOINTS : schedules
    CLUBS ||--o{ FEED_FETCH_RUNS : runs
```

`feed_fetch_runs` records each poll. Retrieved content is processed by FIT LLM in flight, and new events are inserted directly; there is no raw feed-item table.

## 3. Enumerated types

```sql
CREATE TYPE user_role               AS ENUM ('student', 'club_organizer', 'platform_admin');
CREATE TYPE club_status             AS ENUM ('pending', 'verified', 'suspended');
CREATE TYPE event_publication_status AS ENUM ('draft', 'published', 'cancelled');
CREATE TYPE event_lifecycle_status  AS ENUM ('upcoming', 'happening_now', 'archived');
CREATE TYPE event_resource_type     AS ENUM ('recap', 'slides', 'photos', 'video', 'link', 'other');
CREATE TYPE calendar_provider       AS ENUM ('google');
CREATE TYPE calendar_sync_status    AS ENUM ('pending', 'synced', 'failed', 'removed');
CREATE TYPE feed_run_status         AS ENUM ('queued', 'running', 'succeeded', 'failed');
```

## 4. Authorization model

Three platform roles are final (Club Organizer is retained per the vision Discussion): `student`, `club_organizer`, `platform_admin`.

| Capability                                           | Student | Club Organizer         | Platform Admin                              |
| ---------------------------------------------------- | ------- | ---------------------- | ------------------------------------------- |
| Browse published events, clubs, tags                 | yes     | yes                    | yes                                         |
| Manage own profile, subscriptions, calendar link     | yes     | yes                    | yes                                         |
| Create/edit/publish/cancel events                    | no      | own verified club only | any                                         |
| Upload event recap/resources                         | no      | own club only          | any                                         |
| Manage club profile and members                      | no      | own club only          | any                                         |
| Verify clubs, change platform roles, manage taxonomy | no      | no                     | yes                                         |
| Manage global fetch checkpoints                      | no      | no                     | yes                                         |
| Read another user's OAuth tokens                     | no      | no                     | no (tokens are encrypted and never exposed) |

`users.role` grants the platform capability; a `club_memberships` row grants it for one club, and every member is an organizer. A user needs both for club-scoped management. Admins bypass the club check but still cannot read tokens.

## 5. Tables

### `users`

Account and authentication metadata. Emails are case-insensitive identities.

| Column                         | Type            | Constraints / notes                                          |
| ------------------------------ | --------------- | ------------------------------------------------------------ |
| `id`                         | `uuid`        | PK, `gen_random_uuid()`                                    |
| `email`                      | `citext`      | NOT NULL, UNIQUE                                             |
| `password_hash`              | `text`        | NULL for SSO-only accounts; Argon2id/bcrypt, never plaintext |
| `full_name`                  | `text`        | NOT NULL, non-blank                                          |
| `avatar_url`                 | `text`        |                                                              |
| `role`                       | `user_role`   | NOT NULL, DEFAULT `student`; only admins change it         |
| `email_verified_at`          | `timestamptz` |                                                              |
| `last_login_at`              | `timestamptz` |                                                              |
| `is_active`                  | `boolean`     | NOT NULL DEFAULT true; deactivate, do not hard-delete        |
| `created_at`, `updated_at` | `timestamptz` | NOT NULL DEFAULT `now()`                                   |

### `clubs`

A student club/organization. Only `verified` clubs may publish events.

| Column                         | Type            | Constraints / notes                                          |
| ------------------------------ | --------------- | ------------------------------------------------------------ |
| `id`                         | `uuid`        | PK                                                           |
| `name`                       | `text`        | NOT NULL, non-blank                                          |
| `slug`                       | `text`        | NOT NULL; lowercase URL slug; unique among non-deleted clubs |
| `description`                | `text`        |                                                              |
| `logo_url`, `website_url`  | `text`        |                                                              |
| `contact_email`              | `citext`      |                                                              |
| `feed_source`                | `text`        | nullable URL; each club has 0 or 1; NULL disables ingestion  |
| `status`                     | `club_status` | NOT NULL DEFAULT `pending`                                 |
| `verified_by`                | `uuid`        | FK $\rightarrow$ `users.id` ON DELETE SET NULL           |
| `verified_at`                | `timestamptz` | required when `status = 'verified'`                        |
| `created_by`                 | `uuid`        | NOT NULL, FK $\rightarrow$ `users.id` ON DELETE RESTRICT |
| `deleted_at`                 | `timestamptz` | soft delete                                                  |
| `created_at`, `updated_at` | `timestamptz` | NOT NULL DEFAULT `now()`                                   |

Checks: `slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'`; `status <> 'verified' OR verified_at IS NOT NULL`. Unique partial index: `(slug) WHERE deleted_at IS NULL`.

### `club_memberships`

Club membership. One membership per user per club; every member is an organizer.

| Column                         | Type            | Constraints / notes                                         |
| ------------------------------ | --------------- | ----------------------------------------------------------- |
| `id`                         | `uuid`        | PK                                                          |
| `club_id`                    | `uuid`        | NOT NULL, FK $\rightarrow$ `clubs.id` ON DELETE CASCADE |
| `user_id`                    | `uuid`        | NOT NULL, FK $\rightarrow$ `users.id` ON DELETE CASCADE |
| `granted_by`                 | `uuid`        | FK $\rightarrow$ `users.id` ON DELETE SET NULL          |
| `granted_at`                 | `timestamptz` | NOT NULL DEFAULT `now()`                                  |
| `created_at`, `updated_at` | `timestamptz` | NOT NULL DEFAULT `now()`                                  |

Unique `(club_id, user_id)`. Membership requires the user's platform role to be `club_organizer` or `platform_admin`.

### `tags`

Filterable labels. Deactivate instead of deleting tags that are in use.

| Column                         | Type            | Constraints / notes                                |
| ------------------------------ | --------------- | -------------------------------------------------- |
| `id`                         | `uuid`        | PK                                                 |
| `name`                       | `text`        | NOT NULL, UNIQUE, non-blank                        |
| `slug`                       | `text`        | NOT NULL, UNIQUE, lowercase slug                   |
| `description`                | `text`        |                                                    |
| `color`                      | `text`        | `#RRGGBB` or NULL                                |
| `is_active`                  | `boolean`     | NOT NULL DEFAULT true                              |
| `created_by`                 | `uuid`        | FK $\rightarrow$ `users.id` ON DELETE SET NULL |
| `created_at`, `updated_at` | `timestamptz` | NOT NULL DEFAULT `now()`                         |

Checks: `slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'`; `color ~ '^#[0-9A-Fa-f]{6}$'` when present.

### `events`

Event content, schedule, and publication state. Lifecycle is computed, not stored.

| Column                                  | Type                         | Constraints / notes                                                                     |
| --------------------------------------- | ---------------------------- | --------------------------------------------------------------------------------------- |
| `id`                                  | `uuid`                     | PK                                                                                      |
| `slug`                                | `text`                     | NOT NULL; lowercase URL slug; unique among non-deleted events                           |
| `title`                               | `text`                     | NOT NULL, non-blank                                                                     |
| `description`                         | `text`                     |                                                                                         |
| `banner_url`                          | `text`                     |                                                                                         |
| `club_id`                             | `uuid`                     | FK $\rightarrow$ `clubs.id` ON DELETE RESTRICT; NULL only for platform-admin events |
| `created_by`                          | `uuid`                     | NOT NULL, FK $\rightarrow$ `users.id` ON DELETE RESTRICT                            |
| `start_at`, `end_at`                | `timestamptz`              | NOT NULL; `end_at > start_at`                                                         |
| `registration_deadline`               | `timestamptz`              | NULL or `<= start_at`                                                                 |
| `location_name`, `location_address` | `text`                     | physical venue                                                                          |
| `meeting_url`, `registration_url`   | `text`                     | online meeting / external registration                                                  |
| `publication_status`                  | `event_publication_status` | NOT NULL DEFAULT `draft`                                                              |
| `published_at`                        | `timestamptz`              | set when entering `published`                                                         |
| `cancelled_at`                        | `timestamptz`              | set when entering `cancelled`                                                         |
| `deleted_at`                          | `timestamptz`              | soft delete                                                                             |
| `created_at`, `updated_at`          | `timestamptz`              | NOT NULL DEFAULT `now()`                                                              |

Checks: `end_at > start_at`; `registration_deadline IS NULL OR registration_deadline <= start_at`; `publication_status = 'draft' OR published_at IS NOT NULL`; `publication_status <> 'cancelled' OR cancelled_at IS NOT NULL`; slug format.

### `event_tags`

Many-to-many event/tag mapping.

| Column        | Type            | Constraints / notes                                         |
| ------------- | --------------- | ----------------------------------------------------------- |
| `event_id`  | `uuid`        | FK $\rightarrow$ `events.id` ON DELETE CASCADE, PK part |
| `tag_id`    | `uuid`        | FK $\rightarrow$ `tags.id` ON DELETE RESTRICT, PK part  |
| `tagged_at` | `timestamptz` | NOT NULL DEFAULT `now()`                                  |

PK `(event_id, tag_id)`; index `(tag_id, event_id)` for filtering by tag.

### `event_resources`

Post-event recaps and materials.

| Column                         | Type                    | Constraints / notes                                          |
| ------------------------------ | ----------------------- | ------------------------------------------------------------ |
| `id`                         | `uuid`                | PK                                                           |
| `event_id`                   | `uuid`                | NOT NULL, FK $\rightarrow$ `events.id` ON DELETE CASCADE |
| `resource_type`              | `event_resource_type` | NOT NULL                                                     |
| `title`                      | `text`                | NOT NULL, non-blank                                          |
| `url`                        | `text`                | NOT NULL                                                     |
| `description`                | `text`                |                                                              |
| `sort_order`                 | `integer`             | NOT NULL DEFAULT 0                                           |
| `added_by`                   | `uuid`                | FK $\rightarrow$ `users.id` ON DELETE SET NULL           |
| `created_at`, `updated_at` | `timestamptz`         | NOT NULL DEFAULT `now()`                                   |

Unique `(event_id, resource_type, url)`.

### `user_club_subscriptions`

| Column            | Type            | Constraints / notes                                        |
| ----------------- | --------------- | ---------------------------------------------------------- |
| `user_id`       | `uuid`        | FK $\rightarrow$ `users.id` ON DELETE CASCADE, PK part |
| `club_id`       | `uuid`        | FK $\rightarrow$ `clubs.id` ON DELETE CASCADE, PK part |
| `notify_email`  | `boolean`     | NOT NULL DEFAULT true                                      |
| `subscribed_at` | `timestamptz` | NOT NULL DEFAULT `now()`                                 |

### `calendar_connections`

OAuth grant per user and calendar provider. Tokens must be encrypted by the application before storage and must never be logged or returned by APIs.

| Column                         | Type                  | Constraints / notes                                         |
| ------------------------------ | --------------------- | ----------------------------------------------------------- |
| `id`                         | `uuid`              | PK                                                          |
| `user_id`                    | `uuid`              | NOT NULL, FK $\rightarrow$ `users.id` ON DELETE CASCADE |
| `provider`                   | `calendar_provider` | NOT NULL DEFAULT `google`                                 |
| `provider_account_id`        | `text`              | NOT NULL; provider subject/account identifier               |
| `account_email`              | `citext`            | display only                                                |
| `access_token`               | `text`              | NOT NULL, encrypted at rest                                 |
| `refresh_token`              | `text`              | nullable, encrypted at rest                                 |
| `token_expires_at`           | `timestamptz`       | NOT NULL                                                    |
| `scope`                      | `text`              |                                                             |
| `sync_token`                 | `text`              | incremental sync cursor, nullable                           |
| `connected_at`               | `timestamptz`       | NOT NULL DEFAULT `now()`                                  |
| `last_synced_at`             | `timestamptz`       |                                                             |
| `revoked_at`                 | `timestamptz`       | disconnected grant                                          |
| `created_at`, `updated_at` | `timestamptz`       | NOT NULL DEFAULT `now()`                                  |

Unique `(user_id, provider)` and `(provider, provider_account_id)`.

### `calendar_event_links`

One row per event mirrored into one connected calendar.

| Column                         | Type                     | Constraints / notes                                                        |
| ------------------------------ | ------------------------ | -------------------------------------------------------------------------- |
| `id`                         | `uuid`                 | PK                                                                         |
| `connection_id`              | `uuid`                 | NOT NULL, FK $\rightarrow$ `calendar_connections.id` ON DELETE CASCADE |
| `event_id`                   | `uuid`                 | NOT NULL, FK $\rightarrow$ `events.id` ON DELETE CASCADE               |
| `provider_calendar_id`       | `text`                 | NOT NULL DEFAULT `'primary'`                                             |
| `provider_event_id`          | `text`                 | nullable until first successful push                                       |
| `provider_etag`              | `text`                 | detects remote changes                                                     |
| `sync_status`                | `calendar_sync_status` | NOT NULL DEFAULT `pending`                                               |
| `last_synced_at`             | `timestamptz`          |                                                                            |
| `last_error`                 | `text`                 |                                                                            |
| `created_at`, `updated_at` | `timestamptz`          | NOT NULL DEFAULT `now()`                                                 |

Unique `(connection_id, event_id)` and `(connection_id, provider_calendar_id, provider_event_id)`.

### `feed_fetch_checkpoints`

Global daily polling times, e.g. 05:00, 12:00, and 18:00. Three checkpoints means three rows.

| Column                         | Type            | Constraints / notes                                          |
| ------------------------------ | --------------- | ------------------------------------------------------------ |
| `id`                         | `uuid`        | PK                                                           |
| `fetch_time`                 | `time`        | NOT NULL, UNIQUE; local platform time (`Asia/Ho_Chi_Minh`) |
| `is_active`                  | `boolean`     | NOT NULL DEFAULT true; pause without deleting                |
| `created_by`                 | `uuid`        | FK $\rightarrow$ `users.id` ON DELETE SET NULL           |
| `created_at`, `updated_at` | `timestamptz` | NOT NULL DEFAULT `now()`                                   |

Checkpoints are global, not per club. At each active checkpoint the scheduler polls every club with a non-null `feed_source`.

### `feed_fetch_runs`

One polling attempt for a club's feed source, covering fetch and LLM extraction.

| Column            | Type                | Constraints / notes                                          |
| ----------------- | ------------------- | ------------------------------------------------------------ |
| `id`            | `uuid`            | PK                                                           |
| `club_id`       | `uuid`            | NOT NULL, FK $\rightarrow$ `clubs.id` ON DELETE RESTRICT |
| `status`        | `feed_run_status` | NOT NULL DEFAULT `queued`                                  |
| `started_at`    | `timestamptz`     | NOT NULL DEFAULT `now()`                                   |
| `finished_at`   | `timestamptz`     | NULL or `>= started_at`                                    |
| `items_fetched` | `integer`         | NOT NULL DEFAULT 0, `>= 0`                                 |
| `error_message` | `text`            |                                                              |

## 6. Business rules

### Roles and access

- Only `platform_admin` may change `users.role`, verify/suspend clubs, or manage taxonomy. At least one active admin must remain (application check).
- A `club_organizer` may act only for clubs where they have a membership; every member is an organizer. Membership without the platform role, or vice versa, grants nothing.
- A student cannot create or publish events. A club organizer can manage only their own verified club's events. Admins can manage any event, including events with `club_id IS NULL`.
- Suspending or soft-deleting a club hides its events from public feeds without deleting history.

### Event lifecycle integrity

- Required order: `start_at < end_at`; optional `registration_deadline <= start_at`.
- `publication_status` flow: `draft -> published`, `published -> cancelled`. A published or cancelled event cannot return to `draft`. Cancelling sets `cancelled_at`; publishing sets `published_at`.
- Lifecycle is derived at read time over `[start_at, end_at)`:
  - `now() < start_at` $\rightarrow$ `upcoming`
  - `start_at <= now() < end_at` $\rightarrow$ `happening_now`
  - `now() >= end_at` $\rightarrow$ `archived`
    No stored lifecycle column means no scheduled status updates and no drift.
- Publishing requires the host club to exist, not be soft-deleted, and have `status = 'verified'`.
- An event may be created only by a platform admin, or by a `club_organizer` who is a member of its host club. Non-admin events must have `club_id`.
- Hard delete is forbidden for published, cancelled, past, or recap-bearing events. These must be soft-deleted by setting `deleted_at`; triggers enforce this.
- Editing the schedule of an archived event is an application-level restriction; only recap/resource edits are allowed after `end_at`.

### Taxonomy

- Tag slugs are globally unique and immutable after use; rename the display `name` instead.
- Applied tags cannot be deleted (`event_tags` uses `ON DELETE RESTRICT`); set `is_active = false` to hide a tag from filters.
- A published event should have at least one tag (application validation for filter coverage).

### Subscriptions and digests

- One subscription per `(user, club)`; re-subscribing is an upsert.
- `notify_email` on each club subscription is the only delivery preference. A digest includes only published, non-deleted events from subscribed, verified clubs.
- User deletion cascades subscriptions; soft-deactivating a user (`is_active = false`) stops delivery without losing history.

### Google Calendar sync

- At most one connection per `(user, provider)`. A provider account can belong to only one Fomous user.
- Only published, non-deleted events are eligible for sync.
- One link per `(connection, event)`; `provider_event_id` is filled after the first successful push. Expected sync states: `pending -> synced`, with `failed` retried and `removed` after the remote event is deleted.
- Event edits set the link back to `pending`; event cancellation/soft-delete triggers removal remotely. Hard-deleting a draft cascades its links.
- OAuth tokens and `sync_token` are secrets: encrypt at rest, never expose through APIs, and delete/revoke on disconnect.

### Automated ingestion

- `clubs.feed_source` is nullable; set it to the page/group/website URL to enable ingestion and to NULL to disable it.
- Admins manage `feed_fetch_checkpoints`; each active row is one daily polling time, unique by `fetch_time`, interpreted in `Asia/Ho_Chi_Minh`. Deactivate with `is_active = false` instead of deleting.
- At each active checkpoint, poll every club with a non-null `feed_source`; the scheduler must not create duplicate runs for the same club and checkpoint.
- Retrieved content is passed directly to FIT LLM; raw items are not stored. Each `feed_fetch_runs` row records the attempt, `status`, `items_fetched`, and `error_message`.
- The LLM converts retrieved items into structured events (title, schedule, venue/links, tags). When an item describes a new event, the worker inserts it automatically as a `draft` with a generated unique slug.
- Before inserting, the worker compares the extracted event with existing events for the same club; matching normalized title and `start_at` means the item is not a new event and is skipped.
- The worker applies only existing active tags that match the extracted labels; ingestion does not create new taxonomy.
- The ingestion worker runs as a non-login service user with the `platform_admin` role so the event-creator trigger passes; it may insert drafts only and must never publish.
- LLM-created drafts are attributed to the host club and are visible to that club's organizers and platform admins for review, editing, and publication.

### Data consistency

- Uniqueness: `users.email`, `clubs.slug` and `events.slug` (non-deleted), `tags.name`, `tags.slug`, `(club_id, user_id)` memberships, `(user_id, club_id)` subscriptions, and `(connection_id, event_id)` calendar links.
- Ingested events have no stored source-item key; the worker deduplicates against existing club events before insert.
- All foreign keys use explicit `ON DELETE` actions (§7); every FK column has an index.
- Soft deletes preserve published history; deactivation flags remove reference data from filters without breaking old rows.
- All timestamps are UTC `timestamptz`; `updated_at` is maintained by the shared trigger.

## 7. Referential actions

| Parent                   | Child / column                                                                             | ON DELETE | Reason                                        |
| ------------------------ | ------------------------------------------------------------------------------------------ | --------- | --------------------------------------------- |
| `users`                | `events.created_by`, `clubs.created_by`                                                | RESTRICT  | preserve authorship; deactivate users instead |
| `users`                | memberships, subscriptions, calendar connections                                           | CASCADE   | personal data removed with account            |
| `users`                | `event_resources.added_by`, `clubs.verified_by`, `feed_fetch_checkpoints.created_by` | SET NULL  | keep content/history                          |
| `clubs`                | `events.club_id`                                                                         | RESTRICT  | cannot drop a club with events                |
| `clubs`                | memberships, club subscriptions                                                            | CASCADE   | membership has no meaning without club        |
| `clubs`                | `feed_fetch_runs.club_id`                                                                | RESTRICT  | preserve ingestion history                    |
| `events`               | event tags, resources, calendar links                                                      | CASCADE   | children belong to the event                  |
| `tags`                 | `event_tags`                                                                             | RESTRICT  | preserve applied taxonomy                     |
| `calendar_connections` | `calendar_event_links`                                                                   | CASCADE   | revoke removes sync mapping                   |

Deletion policy summary:

| Entity           | Policy                                                                                                                                         |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| User             | Set `is_active = false`; hard delete only if unreferenced.                                                                                   |
| Club             | Soft-delete with `deleted_at`; hard delete only when it has no events or ingestion history; set `feed_source = NULL` to disable ingestion. |
| Event            | Soft-delete published/cancelled/past/recap-bearing events; hard delete drafts only.                                                            |
| Tag              | Set `is_active = false`; deletion blocked while applied to events.                                                                           |
| Fetch checkpoint | Set `is_active = false`; deleting it does not alter historical runs.                                                                         |
