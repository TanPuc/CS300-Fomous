# Fomous Database Schema

## 1. Conventions

- PostgreSQL 15+, extensions: `pgcrypto`, `citext`, `pg_trgm`.
- UUID primary keys with `gen_random_uuid()` (the only exception is `feed_posts.url`, a `text` primary key).
- `timestamptz` stored in UTC; UI renders `Asia/Ho_Chi_Minh`. `time` values on fetch checkpoints are local platform time (`Asia/Ho_Chi_Minh`).
- `snake_case`; `_at` for timestamps, `is_`/`notify_` for booleans.
- Closed sets use PostgreSQL enums (16 total, §3). Editable taxonomy uses lookup tables (`tags`). A few closed sets remain `text` + `CHECK` because they are pipeline/application-owned (`media_assets.purpose`, `feed_fetch_runs.run_type`, DRL category codes).
- `citext` is used for emails and contact/account email fields; `bytea` stores profile avatars and media payloads.
- Public content is soft-deleted (`clubs.deleted_at`, `events.deleted_at`); registrations are cancelled with `cancelled_at`; calendar connections are revoked with `revoked_at`; reference data is deactivated with `is_active`; approvals are terminal states.
- All foreign keys declare an explicit `ON DELETE` action (§7). Hot foreign-key and filter columns are indexed, but not every foreign-key column has its own index (see individual tables in §5).
- Columns in §5 without an explicit NOT NULL are nullable.
- **Publication state and lifecycle state are separate.** `events.publication_status` is stored (`draft`/`published`/`cancelled`); lifecycle (`upcoming`/`happening_now`/`archived`) is derived in application code from `start_at`/`end_at` (the `event_lifecycle_status` enum exists for typing, not as a stored column). An event without a schedule is `upcoming` unless its known `end_at` has passed; no cron job is needed.
- `updated_at` is maintained by the shared `set_updated_at()` trigger only on the tables that attach it (§6, "Data consistency"). It is not a global convention for every timestamped table.
- Schema changes are tracked in `src/database/migrations/0000_unique_psylocke.sql` through `0009_nullable_event_schedule.sql`; Drizzle schema files under `src/database/schema/` are authoritative for columns, checks, and indexes. Triggers/extensions are hand-maintained in generated migration SQL.

## 2. Entity relationship diagram

Attributes, keys, and constraints are listed in §5; the diagram shows relationships only.

```mermaid
erDiagram
    USERS ||--o{ CLUBS : creates
    USERS |o--o{ CLUBS : verifies
    USERS |o--o{ CLUBS : suspends
    CLUBS ||--o{ CLUB_MEMBERSHIPS : has
    USERS ||--o{ CLUB_MEMBERSHIPS : belongs_to
    USERS |o--o{ CLUB_MEMBERSHIPS : grants
    USERS |o--o{ TAGS : creates
    CLUBS |o--o{ EVENTS : hosts
    USERS ||--o{ EVENTS : creates
    USERS |o--o{ EVENTS : updates
    USERS |o--o{ EVENTS : deletes
    EVENTS ||--o{ EVENT_TAGS : tagged_with
    TAGS ||--o{ EVENT_TAGS : applied_to
    EVENTS ||--o{ EVENT_RESOURCES : owns
    USERS |o--o{ EVENT_RESOURCES : adds
    USERS ||--o{ EVENT_REGISTRATIONS : registers
    EVENTS ||--o{ EVENT_REGISTRATIONS : has
    EVENTS ||--o{ MEDIA_ASSETS : has
    USERS |o--o{ MEDIA_ASSETS : uploads
    USERS ||--o{ USER_CLUB_SUBSCRIPTIONS : follows
    CLUBS ||--o{ USER_CLUB_SUBSCRIPTIONS : followed_by
    USERS ||--o{ USER_TAG_SUBSCRIPTIONS : follows
    TAGS ||--o{ USER_TAG_SUBSCRIPTIONS : followed_by
    USERS ||--o{ CALENDAR_CONNECTIONS : authorizes
    CALENDAR_CONNECTIONS ||--o{ CALENDAR_EVENT_LINKS : syncs
    EVENTS ||--o{ CALENDAR_EVENT_LINKS : mirrored_to
    USERS ||--o{ NOTIFICATIONS : receives
    CLUBS |o--o{ NOTIFICATIONS : about
    EVENTS |o--o{ NOTIFICATIONS : about
    USERS |o--o{ EMAIL_DELIVERIES : receives
    CLUBS |o--o{ EMAIL_DELIVERIES : about
    EVENTS |o--o{ EMAIL_DELIVERIES : about
    CLUBS ||--o{ CLUB_ANNOUNCEMENTS : sends
    EVENTS |o--o{ CLUB_ANNOUNCEMENTS : links
    USERS |o--o{ CLUB_ANNOUNCEMENTS : authors
    USERS |o--o{ ADMIN_AUDIT_LOGS : actor
    USERS |o--o{ ADMIN_AUDIT_LOGS : target
    CLUBS |o--o{ CLUB_AUDIT_LOGS : about
    USERS |o--o{ CLUB_AUDIT_LOGS : actor
    USERS |o--o{ CLUB_AUDIT_LOGS : target
    EVENTS |o--o{ EVENT_AUDIT_LOGS : about
    CLUBS |o--o{ EVENT_AUDIT_LOGS : about
    USERS |o--o{ EVENT_AUDIT_LOGS : actor
    FEED_POSTS ||--o{ FEED_EXTRACTED_EVENTS : yields
    CLUBS |o--o{ FEED_EXTRACTED_EVENTS : assigned_to
    USERS |o--o{ FEED_EXTRACTED_EVENTS : reviews
    EVENTS |o--o{ FEED_EXTRACTED_EVENTS : published_as
    FEED_FETCH_RUNS |o--o{ FEED_FETCH_ERRORS : records
    CLUBS |o--o{ FEED_FETCH_RUNS : targets
    USERS |o--o{ FEED_FETCH_RUNS : triggers
    USERS |o--o{ FEED_FETCH_CHECKPOINTS : schedules
```

The schema has 24 tables: core identity/content (`users`, `clubs`, `club_memberships`, `tags`, `events`, `event_tags`, `event_resources`), engagement (`event_registrations`, `media_assets`, `user_club_subscriptions`, `user_tag_subscriptions`, `calendar_connections`, `calendar_event_links`), notifications/audit (`notifications`, `email_deliveries`, `club_announcements`, `admin_audit_logs`, `club_audit_logs`, `event_audit_logs`), and the feed pipeline/review workflow (`feed_posts`, `feed_extracted_events`, `feed_fetch_runs`, `feed_fetch_errors`, `feed_fetch_checkpoints`).

## 3. Enumerated types

```sql
CREATE TYPE user_role                 AS ENUM ('student', 'club_organizer', 'platform_admin');
CREATE TYPE club_status               AS ENUM ('pending', 'verified', 'suspended');
CREATE TYPE club_membership_role      AS ENUM ('member', 'organizer');
CREATE TYPE event_publication_status  AS ENUM ('draft', 'published', 'cancelled');
CREATE TYPE event_lifecycle_status    AS ENUM ('upcoming', 'happening_now', 'archived');
CREATE TYPE event_resource_type       AS ENUM ('recap', 'slides', 'photos', 'video', 'link', 'other');
CREATE TYPE calendar_provider         AS ENUM ('google');
CREATE TYPE calendar_sync_status      AS ENUM ('pending', 'synced', 'failed', 'removed');
CREATE TYPE feed_run_status           AS ENUM ('queued', 'running', 'succeeded', 'failed');
CREATE TYPE feed_post_status          AS ENUM ('ok', 'not_post');
CREATE TYPE feed_review_status        AS ENUM ('pending', 'approved', 'rejected');
CREATE TYPE admin_audit_action        AS ENUM ('role_changed', 'account_suspended', 'account_reactivated', 'role_and_status_changed');
CREATE TYPE event_audit_action        AS ENUM ('created', 'updated', 'published', 'cancelled', 'soft_deleted', 'hard_deleted', 'resources_updated');
CREATE TYPE club_audit_action         AS ENUM ('created', 'proposed', 'updated', 'approved', 'rejected', 'suspended', 'reactivated', 'organizer_assigned', 'organizer_removed', 'member_added', 'member_removed', 'member_updated');
CREATE TYPE notification_type         AS ENUM ('event_published', 'event_updated', 'event_cancelled', 'event_removed_by_admin', 'club_announcement', 'club_approved', 'club_rejected', 'club_suspended', 'club_reactivated', 'club_member_added');
CREATE TYPE email_delivery_status     AS ENUM ('sent', 'logged', 'failed');
```

Non-enum closed sets enforced with `CHECK`:

- `events.drl_category` and `feed_extracted_events.drl_category`: fixed code list `1.1`–`1.9`, `2.1`–`2.2`, `3.1`–`3.14`, `4.1`–`4.8`, `5.1`–`5.11`.
- `media_assets.purpose`: `event_banner`, `event_photo`, `event_slide`, `event_document`, `club_logo`.
- `feed_fetch_runs.run_type`: `retrieve`, `extract`, `full`, `sqlite_import`.
- `club_announcements.audience`: JSONB array of `members`, `subscribers`, `registrants` (validated by application code).

## 4. Authorization model

Three platform roles are final: `student`, `club_organizer`, `platform_admin`. `club_memberships.club_role` is a separate club-scoped role (`member`, `organizer`): every membership row requires a platform account, but only `organizer` membership grants club management, and the database trigger requires a `club_organizer` or `platform_admin` platform role for `club_role = 'organizer'`. A `student` may be a `member` on a club roster; a `club_organizer` with only `member` role cannot create or manage events.

| Capability | Student | Club Organizer | Platform Admin |
| --- | --- | --- | --- |
| Browse published events, clubs, tags | yes | yes | yes |
| Manage own profile, subscriptions, registrations, calendar link | yes | yes | yes |
| Propose a new club | no (unless promoted) | yes | yes (can create directly) |
| Create/edit/publish/cancel events | no | own club only, with `club_role = 'organizer'`; publishing requires a verified club | any event; publishing for a host club still requires that club to be verified, and campus-wide events (`club_id IS NULL`) are admin-only |
| Upload event banner/media and manage event resources | no | own club only | any |
| Manage club profile, roster members, and organizers | no | own club only (organizers/roster; only admins promote/demote organizers) | any |
| Send club announcements | no | own verified club only | any verified club |
| Verify/reject/suspend/reactivate clubs, assign/remove club organizers | no | no | yes |
| Change platform roles/active status | no | no | yes (cannot demote/self-suspend; last active admin protected) |
| Manage taxonomy (tags), feed checkpoints, trigger feed runs, review extracted feed items | no | no | yes |
| Read another user's OAuth tokens or password hashes | no | no | no (repository reads omit them) |

`users.role` grants the platform capability; a `club_memberships` row grants it for one club. A club organizer needs both a `club_role = 'organizer'` membership and the `club_organizer` platform role (the trigger enforces this combination); platform admins bypass the membership check in application services and in the event-creator trigger, but still cannot read password hashes or OAuth tokens through normal reads. Suspended users (`is_active = false`) cannot be assigned as club organizers and do not receive notification emails.

## 5. Tables

### `users`

Account and authentication metadata. Emails are case-insensitive identities.

| Column | Type | Constraints / notes |
| --- | --- | --- |
| `id` | `uuid` | PK, `gen_random_uuid()` |
| `email` | `citext` | NOT NULL, UNIQUE (`users_email_unique`) |
| `password_hash` | `text` | NULL for SSO-only accounts; bcrypt (cost 12) hashes only, never plaintext |
| `full_name` | `text` | NOT NULL, non-blank |
| `avatar_url` | `text` | |
| `auth0_subject` | `text` | NULL; UNIQUE (`users_auth0_subject_unique`); Auth0 subject identifier |
| `student_id` | `text` | NULL; student identifier used in profiles/rosters |
| `faculty` | `text` | NULL |
| `profile_avatar` | `bytea` | NULL; uploaded avatar bytes |
| `role` | `user_role` | NOT NULL DEFAULT `student`; only admins change it |
| `email_verified_at` | `timestamptz` | NULL |
| `last_login_at` | `timestamptz` | NULL |
| `is_active` | `boolean` | NOT NULL DEFAULT true; deactivate instead of hard-deleting |
| `created_at`, `updated_at` | `timestamptz` | NOT NULL DEFAULT `now()` |

Checks/indexes: `full_name` non-blank; unique indexes on `email` and `auth0_subject`; B-tree indexes on `role` and `is_active`. `set_updated_at` trigger attached.

`SafeUser` reads intentionally omit `password_hash`, `auth0_subject`, `student_id`, `faculty`, and `profile_avatar`; credential-specific repository functions return hashes only to server-side auth code.

### `clubs`

A student club/organization. Only `verified` clubs may publish events.

| Column | Type | Constraints / notes |
| --- | --- | --- |
| `id` | `uuid` | PK |
| `name` | `text` | NOT NULL, non-blank |
| `slug` | `text` | NOT NULL; lowercase URL slug; unique among non-deleted clubs |
| `category` | `text` | NULL or non-blank; directory category (`Technology`, `Academic`, etc.) |
| `description` | `text` | |
| `logo_url`, `website_url` | `text` | |
| `contact_email` | `citext` | |
| `feed_source` | `text` | NULL; optional club social/feed URL (validated as https URL by the application); cleared on soft delete |
| `status` | `club_status` | NOT NULL DEFAULT `pending` |
| `verified_by` | `uuid` | FK → `users.id` ON DELETE SET NULL |
| `verified_at` | `timestamptz` | Required when `status = 'verified'` |
| `status_reason` | `text` | NULL or non-blank, max 500 chars (suspension/rejection reason) |
| `suspended_by` | `uuid` | FK → `users.id` ON DELETE SET NULL |
| `suspended_at` | `timestamptz` | NULL |
| `created_by` | `uuid` | NOT NULL, FK → `users.id` ON DELETE RESTRICT |
| `deleted_at` | `timestamptz` | Soft delete |
| `created_at`, `updated_at` | `timestamptz` | NOT NULL DEFAULT `now()` |

Checks: `slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'`; `status <> 'verified' OR verified_at IS NOT NULL`; `status_reason` non-blank and ≤ 500 when present. Unique partial index `(slug) WHERE deleted_at IS NULL`; indexes on `created_by`, `verified_by`, `suspended_by`, `status`, `category`; GIN trigram index on `name`. `set_updated_at` trigger attached.

`feed_source` is profile metadata/social URL for the club. The feed pipeline currently runs against configured global source sites (e.g. `fbb`, `hcmus_main`) rather than per-club `feed_source` controls.

### `club_memberships`

Club roster and organizer assignment. One membership per user per club.

| Column | Type | Constraints / notes |
| --- | --- | --- |
| `id` | `uuid` | PK |
| `club_id` | `uuid` | NOT NULL, FK → `clubs.id` ON DELETE CASCADE |
| `user_id` | `uuid` | NOT NULL, FK → `users.id` ON DELETE CASCADE |
| `club_role` | `club_membership_role` | NOT NULL DEFAULT `organizer` |
| `member_title` | `text` | NULL or non-blank, max 100 chars |
| `notes` | `text` | NULL or non-blank, max 300 chars |
| `granted_by` | `uuid` | FK → `users.id` ON DELETE SET NULL |
| `granted_at` | `timestamptz` | NOT NULL DEFAULT `now()` |
| `created_at`, `updated_at` | `timestamptz` | NOT NULL DEFAULT `now()` |

Unique `(club_id, user_id)`; indexes on `user_id`, `granted_by`, and `(club_id, club_role)`. Checks on `member_title` and `notes` length/non-blank. `set_updated_at` trigger attached.

Trigger `club_memberships_enforce_role` (`BEFORE INSERT OR UPDATE OF user_id, club_role`): `club_role = 'member'` is allowed for any platform role; `club_role = 'organizer'` requires the member's platform role to be `club_organizer` or `platform_admin` (otherwise SQLSTATE `23514`). The trigger validates only the membership row being written; there is no trigger on `users`, so changing a user's platform role does not retroactively modify existing `club_memberships` rows. Admin/application flows are responsible for keeping active `organizer` memberships and `users.role` consistent.

### `tags`

Filterable labels. Deactivate instead of deleting tags that are in use.

| Column | Type | Constraints / notes |
| --- | --- | --- |
| `id` | `uuid` | PK |
| `name` | `text` | NOT NULL, UNIQUE, non-blank |
| `slug` | `text` | NOT NULL, UNIQUE, lowercase slug |
| `description` | `text` | |
| `color` | `text` | `#RRGGBB` or NULL |
| `is_active` | `boolean` | NOT NULL DEFAULT true |
| `created_by` | `uuid` | FK → `users.id` ON DELETE SET NULL |
| `created_at`, `updated_at` | `timestamptz` | NOT NULL DEFAULT `now()` |

Checks: `slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'`; `color ~ '^#[0-9A-Fa-f]{6}$'` when present. Unique indexes on `name` and `slug`; indexes on `created_by`, `is_active`; GIN trigram index on `name`. `set_updated_at` trigger attached.

Trigger `tags_enforce_slug_immutable` (`BEFORE UPDATE OF slug`): changing `slug` is rejected (SQLSTATE `23514`) while any `event_tags` row references the tag.

### `events`

Event content, optional schedule, publication state, and moderation metadata. Lifecycle is computed, not stored.

| Column | Type | Constraints / notes |
| --- | --- | --- |
| `id` | `uuid` | PK |
| `slug` | `text` | NOT NULL; lowercase URL slug; unique among non-deleted events |
| `title` | `text` | NOT NULL, non-blank |
| `description` | `text` | |
| `banner_url` | `text` | |
| `club_id` | `uuid` | FK → `clubs.id` ON DELETE RESTRICT; NULL only for platform-admin campus-wide events |
| `created_by` | `uuid` | NOT NULL, FK → `users.id` ON DELETE RESTRICT |
| `updated_by` | `uuid` | FK → `users.id` ON DELETE SET NULL |
| `deleted_by` | `uuid` | FK → `users.id` ON DELETE SET NULL |
| `deletion_reason` | `text` | NULL or non-blank, max 500 chars |
| `capacity` | `integer` | NULL or `> 0` (application validates 1–100,000); informational metadata |
| `drl_points` | `integer` | NULL or 1–30 |
| `drl_category` | `text` | NULL or fixed DRL code list |
| `start_at`, `end_at` | `timestamptz` | NULL allowed; when both are present, `end_at > start_at` |
| `registration_deadline` | `timestamptz` | NULL, or requires `start_at` and `<= start_at` |
| `location_name`, `location_address` | `text` | Physical venue |
| `meeting_url`, `registration_url` | `text` | Online meeting / external registration |
| `publication_status` | `event_publication_status` | NOT NULL DEFAULT `draft` |
| `published_at` | `timestamptz` | Set when entering `published` or `cancelled` |
| `cancelled_at` | `timestamptz` | Set when entering `cancelled` |
| `deleted_at` | `timestamptz` | Soft delete |
| `created_at`, `updated_at` | `timestamptz` | NOT NULL DEFAULT `now()` |

Checks: `title` non-blank; slug format; `start_at IS NULL OR end_at IS NULL OR end_at > start_at`; `registration_deadline IS NULL OR (start_at IS NOT NULL AND registration_deadline <= start_at)`; `publication_status = 'draft' OR published_at IS NOT NULL`; `publication_status <> 'cancelled' OR cancelled_at IS NOT NULL`; `capacity IS NULL OR capacity > 0`; `drl_points IS NULL OR drl_points BETWEEN 1 AND 30`; `drl_category IS NULL OR drl_category IN (...)`. `deletion_reason` non-blank and ≤ 500 when present.

Indexes: unique partial `(slug) WHERE deleted_at IS NULL`; `club_id`, `created_by`, `updated_by`, `deleted_by`, `start_at`, `end_at`, `publication_status`; partial public-feed index `(start_at, end_at) WHERE deleted_at IS NULL AND publication_status = 'published'`; GIN trigram index on `title`.

Triggers: `events_enforce_creator` (`BEFORE INSERT`), `events_enforce_publication` (`BEFORE INSERT OR UPDATE`), `events_prevent_hard_delete` (`BEFORE DELETE`), and `set_updated_at`. Rules are detailed in §6.

### `event_tags`

Many-to-many event/tag mapping.

| Column | Type | Constraints / notes |
| --- | --- | --- |
| `event_id` | `uuid` | FK → `events.id` ON DELETE CASCADE, PK part |
| `tag_id` | `uuid` | FK → `tags.id` ON DELETE RESTRICT, PK part |
| `tagged_at` | `timestamptz` | NOT NULL DEFAULT `now()` |

PK `(event_id, tag_id)`; index `(tag_id, event_id)` for filtering by tag. No `updated_at`.

### `event_resources`

Post-event recaps and materials.

| Column | Type | Constraints / notes |
| --- | --- | --- |
| `id` | `uuid` | PK |
| `event_id` | `uuid` | NOT NULL, FK → `events.id` ON DELETE CASCADE |
| `resource_type` | `event_resource_type` | NOT NULL |
| `title` | `text` | NOT NULL, non-blank |
| `url` | `text` | NOT NULL |
| `description` | `text` | |
| `sort_order` | `integer` | NOT NULL DEFAULT 0 |
| `added_by` | `uuid` | FK → `users.id` ON DELETE SET NULL |
| `created_at`, `updated_at` | `timestamptz` | NOT NULL DEFAULT `now()` |

Unique `(event_id, resource_type, url)`; index on `added_by`; `title` non-blank check. `set_updated_at` trigger attached. Any resource row blocks hard deletion of its event (§6).

### `event_registrations`

Student registration state for an event. Registration rows are also used for event-update/cancellation notifications and calendar sync.

| Column | Type | Constraints / notes |
| --- | --- | --- |
| `id` | `uuid` | PK |
| `user_id` | `uuid` | NOT NULL, FK → `users.id` ON DELETE CASCADE |
| `event_id` | `uuid` | NOT NULL, FK → `events.id` ON DELETE CASCADE |
| `registered_at` | `timestamptz` | NOT NULL DEFAULT `now()` |
| `cancelled_at` | `timestamptz` | NULL = active registration; non-NULL = cancelled |
| `created_at`, `updated_at` | `timestamptz` | NOT NULL DEFAULT `now()` |

Unique `(user_id, event_id)`; indexes on `user_id`, `event_id`, and partial active index `(event_id, user_id) WHERE cancelled_at IS NULL`. No `set_updated_at` trigger is attached to this table; application code manages `cancelled_at`/`registered_at` and does not rely on a trigger for `updated_at`.

Re-registering after cancellation updates the existing row (`cancelled_at = NULL`, `registered_at = now()`) rather than inserting a duplicate.

### `media_assets`

Binary media stored in PostgreSQL (`bytea`). Uploads are attached to events or kept as club logos.

| Column | Type | Constraints / notes |
| --- | --- | --- |
| `id` | `uuid` | PK |
| `purpose` | `text` | NOT NULL; `event_banner`, `event_photo`, `event_slide`, `event_document`, `club_logo` |
| `event_id` | `uuid` | FK → `events.id` ON DELETE SET NULL |
| `uploaded_by` | `uuid` | FK → `users.id` ON DELETE SET NULL |
| `original_filename` | `text` | NOT NULL |
| `mime_type` | `text` | NOT NULL |
| `size_bytes` | `integer` | NOT NULL, `> 0` |
| `width`, `height` | `integer` | NULL |
| `data` | `bytea` | NOT NULL |
| `created_at` | `timestamptz` | NOT NULL DEFAULT `now()` |

Checks: `purpose` in the five allowed values; `size_bytes > 0`. Indexes on `event_id`, `uploaded_by`. Repository metadata reads omit `data`; full content lookup returns `data`. No `updated_at`.

### `user_club_subscriptions`

| Column | Type | Constraints / notes |
| --- | --- | --- |
| `user_id` | `uuid` | FK → `users.id` ON DELETE CASCADE, PK part |
| `club_id` | `uuid` | FK → `clubs.id` ON DELETE CASCADE, PK part |
| `notify_email` | `boolean` | NOT NULL DEFAULT true |
| `subscribed_at` | `timestamptz` | NOT NULL DEFAULT `now()` |

PK `(user_id, club_id)`; index on `club_id`. Subscribing is an upsert; `notify_email` is the delivery preference for club notifications/emails.

### `user_tag_subscriptions`

| Column | Type | Constraints / notes |
| --- | --- | --- |
| `user_id` | `uuid` | FK → `users.id` ON DELETE CASCADE, PK part |
| `tag_id` | `uuid` | FK → `tags.id` ON DELETE CASCADE, PK part |
| `notify_email` | `boolean` | NOT NULL DEFAULT true |
| `subscribed_at` | `timestamptz` | NOT NULL DEFAULT `now()` |

PK `(user_id, tag_id)`; index on `tag_id`. Same upsert semantics as club subscriptions.

### `calendar_connections`

OAuth grant per user and calendar provider. Tokens and sync cursors are stored as `text` and are treated as server-only secrets: normal repository reads omit them and APIs must never return or log them.

| Column | Type | Constraints / notes |
| --- | --- | --- |
| `id` | `uuid` | PK |
| `user_id` | `uuid` | NOT NULL, FK → `users.id` ON DELETE CASCADE |
| `provider` | `calendar_provider` | NOT NULL DEFAULT `google` |
| `provider_account_id` | `text` | NOT NULL; provider subject/account identifier |
| `account_email` | `citext` | Display only |
| `access_token` | `text` | NOT NULL; secret |
| `refresh_token` | `text` | NULL; secret |
| `token_expires_at` | `timestamptz` | NOT NULL |
| `scope` | `text` | |
| `sync_token` | `text` | NULL; incremental sync cursor, secret |
| `connected_at` | `timestamptz` | NOT NULL DEFAULT `now()` |
| `last_synced_at` | `timestamptz` | |
| `revoked_at` | `timestamptz` | Disconnected grant; `NULL` = active |
| `created_at`, `updated_at` | `timestamptz` | NOT NULL DEFAULT `now()` |

Unique `(user_id, provider)` and `(provider, provider_account_id)`; index on `provider`. `set_updated_at` trigger attached. Repository upsert clears `revoked_at` when reconnecting the same user/provider.

### `calendar_event_links`

One row per event mirrored into one connected calendar (for event sync and per-registration calendar adds).

| Column | Type | Constraints / notes |
| --- | --- | --- |
| `id` | `uuid` | PK |
| `connection_id` | `uuid` | NOT NULL, FK → `calendar_connections.id` ON DELETE CASCADE |
| `event_id` | `uuid` | NOT NULL, FK → `events.id` ON DELETE CASCADE |
| `provider_calendar_id` | `text` | NOT NULL DEFAULT `'primary'` |
| `provider_event_id` | `text` | NULL until first successful push |
| `provider_etag` | `text` | Detects remote changes |
| `sync_status` | `calendar_sync_status` | NOT NULL DEFAULT `pending` |
| `last_synced_at` | `timestamptz` | |
| `last_error` | `text` | |
| `created_at`, `updated_at` | `timestamptz` | NOT NULL DEFAULT `now()` |

Unique `(connection_id, event_id)` and `(connection_id, provider_calendar_id, provider_event_id)` (NULL `provider_event_id` values are distinct); indexes on `event_id`, `sync_status`. `set_updated_at` trigger attached.

### `notifications`

In-app bell notifications. `read_at` marks read state.

| Column | Type | Constraints / notes |
| --- | --- | --- |
| `id` | `uuid` | PK |
| `user_id` | `uuid` | NOT NULL, FK → `users.id` ON DELETE CASCADE |
| `type` | `notification_type` | NOT NULL |
| `title` | `text` | NOT NULL, non-blank |
| `body` | `text` | NOT NULL, non-blank |
| `href` | `text` | Optional deep link |
| `club_id` | `uuid` | FK → `clubs.id` ON DELETE SET NULL |
| `event_id` | `uuid` | FK → `events.id` ON DELETE SET NULL |
| `metadata` | `jsonb` | Optional structured context |
| `read_at` | `timestamptz` | NULL = unread |
| `created_at` | `timestamptz` | NOT NULL DEFAULT `now()` |

Checks on non-blank title/body; indexes `(user_id, read_at, created_at)` and `(user_id, created_at)`. `club_id`/`event_id` are not separately indexed. No `updated_at`.

### `email_deliveries`

Audit/trace of outbound notification emails. Rows are written for every deduped recipient attempt.

| Column | Type | Constraints / notes |
| --- | --- | --- |
| `id` | `uuid` | PK |
| `recipient_user_id` | `uuid` | FK → `users.id` ON DELETE SET NULL |
| `recipient_email` | `citext` | NOT NULL |
| `subject` | `text` | NOT NULL, non-blank |
| `body_preview` | `text` | NOT NULL; normalized text preview (first 400 chars, or subject fallback) |
| `template_type` | `text` | NOT NULL; e.g. `event_published`, `admin_event_removed_uc16`, `club_announcement` |
| `club_id` | `uuid` | FK → `clubs.id` ON DELETE SET NULL |
| `event_id` | `uuid` | FK → `events.id` ON DELETE SET NULL |
| `status` | `email_delivery_status` | NOT NULL |
| `provider_message_id` | `text` | SMTP message id when sent |
| `error_message` | `text` | Failure detail when failed |
| `created_at` | `timestamptz` | NOT NULL DEFAULT `now()` |

Check `subject` non-blank; indexes `(event_id, created_at)`, `(club_id, created_at)`, `created_at`. `recipient_user_id` is not separately indexed. No `updated_at`.

When `SMTP_HOST` is unset, `dispatchEmails` records rows with `status = 'logged'` (no network send). With SMTP configured, each attempt records `sent` with `provider_message_id` or `failed` with `error_message`. Recipients are deduped case-insensitively by email.

### `club_announcements`

History of manual club broadcasts (emails + in-app notifications) with recipient counts.

| Column | Type | Constraints / notes |
| --- | --- | --- |
| `id` | `uuid` | PK |
| `club_id` | `uuid` | NOT NULL, FK → `clubs.id` ON DELETE CASCADE |
| `event_id` | `uuid` | FK → `events.id` ON DELETE SET NULL |
| `sender_id` | `uuid` | FK → `users.id` ON DELETE SET NULL |
| `sender_name_snapshot` | `text` | NOT NULL |
| `subject` | `text` | NOT NULL, non-blank, max 160 chars |
| `message` | `text` | NOT NULL, non-blank, max 2000 chars |
| `audience` | `jsonb` | NOT NULL; array of `members`, `subscribers`, `registrants` |
| `recipient_count` | `integer` | NOT NULL DEFAULT 0 |
| `emails_sent` | `integer` | NOT NULL DEFAULT 0 |
| `emails_logged` | `integer` | NOT NULL DEFAULT 0 |
| `emails_failed` | `integer` | NOT NULL DEFAULT 0 |
| `created_at` | `timestamptz` | NOT NULL DEFAULT `now()` |

Checks on subject/message non-blank and max length; index `(club_id, created_at)`. `event_id` and `sender_id` are not separately indexed. Audience values and counters are application-managed (no DB check on JSON shape or non-negative counters).

### `admin_audit_logs`

Immutable audit trail for platform role/account-active changes.

| Column | Type | Constraints / notes |
| --- | --- | --- |
| `id` | `uuid` | PK |
| `actor_id` | `uuid` | FK → `users.id` ON DELETE SET NULL |
| `target_user_id` | `uuid` | FK → `users.id` ON DELETE SET NULL |
| `action` | `admin_audit_action` | NOT NULL |
| `previous_role`, `new_role` | `user_role` | NOT NULL |
| `previous_is_active`, `new_is_active` | `boolean` | NOT NULL |
| `reason` | `text` | NULL or non-blank, max 500 chars |
| `actor_name_snapshot` | `text` | NOT NULL |
| `actor_email_snapshot` | `citext` | NOT NULL |
| `target_name_snapshot` | `text` | NOT NULL |
| `target_email_snapshot` | `citext` | NOT NULL |
| `created_at` | `timestamptz` | NOT NULL DEFAULT `now()` |

Checks: `reason` length when present; `previous_role <> new_role OR previous_is_active <> new_is_active` (no no-op audits). Indexes on `created_at`, `(target_user_id, created_at, id)`, `actor_id`, `action`. No `updated_at`.

Audit insert and user update run in one transaction; concurrent admin updates are serialized with an advisory lock. Snapshots preserve actor/target names/emails after a user is hard-deleted.

### `club_audit_logs`

Audit trail for club lifecycle, organizer assignment, and roster changes.

| Column | Type | Constraints / notes |
| --- | --- | --- |
| `id` | `uuid` | PK |
| `club_id` | `uuid` | FK → `clubs.id` ON DELETE SET NULL |
| `club_name_snapshot` | `text` | NOT NULL |
| `actor_id` | `uuid` | FK → `users.id` ON DELETE SET NULL |
| `actor_role` | `user_role` | NOT NULL |
| `actor_name_snapshot`, `actor_email_snapshot` | `text`, `citext` | NOT NULL |
| `target_user_id` | `uuid` | FK → `users.id` ON DELETE SET NULL |
| `target_name_snapshot` | `text` | NULL |
| `target_email_snapshot` | `citext` | NULL |
| `action` | `club_audit_action` | NOT NULL |
| `reason` | `text` | NULL or non-blank, max 500 chars |
| `metadata` | `jsonb` | NULL; e.g. email delivery summary or member title |
| `created_at` | `timestamptz` | NOT NULL DEFAULT `now()` |

Check `reason` length; indexes `(club_id, created_at)`, `created_at`, `action`. `actor_id` and `target_user_id` are not separately indexed. No `updated_at`.

### `event_audit_logs`

Audit trail for event create/update/publish/cancel/delete/resource changes.

| Column | Type | Constraints / notes |
| --- | --- | --- |
| `id` | `uuid` | PK |
| `event_id` | `uuid` | FK → `events.id` ON DELETE SET NULL |
| `club_id` | `uuid` | FK → `clubs.id` ON DELETE SET NULL |
| `actor_id` | `uuid` | FK → `users.id` ON DELETE SET NULL |
| `actor_role` | `user_role` | NOT NULL |
| `actor_name_snapshot`, `actor_email_snapshot` | `text`, `citext` | NOT NULL |
| `event_title_snapshot` | `text` | NOT NULL |
| `action` | `event_audit_action` | NOT NULL |
| `reason` | `text` | NULL or non-blank, max 500 chars |
| `metadata` | `jsonb` | NULL; structured details such as `deletedEventId`, sync counts, email delivery |
| `created_at` | `timestamptz` | NOT NULL DEFAULT `now()` |

Check `reason` length; indexes `(club_id, created_at)`, `(event_id, created_at)`, `created_at`. `actor_id` is not separately indexed. No `updated_at`.

### `feed_posts`

Raw retrieved feed items, keyed by URL. Retrieved content is stored here before extraction; it is not discarded in flight.

| Column | Type | Constraints / notes |
| --- | --- | --- |
| `url` | `text` | PK |
| `source_site` | `text` | NOT NULL; e.g. `fbb`, `hcmus_main` |
| `status` | `feed_post_status` | NOT NULL; `ok` or `not_post` |
| `title` | `text` | |
| `published_raw` | `text` | Raw published date text from source |
| `published_at` | `timestamptz` | Parsed publish time |
| `body_text`, `body_html` | `text` | |
| `image_urls` | `jsonb` | NOT NULL DEFAULT `[]`; array of image URLs |
| `outbound_links` | `jsonb` | NOT NULL DEFAULT `[]`; array of links |
| `source_note` | `text` | |
| `tags` | `jsonb` | NOT NULL DEFAULT `[]`; source-provided tag labels |
| `sitemap_lastmod` | `text` | Raw sitemap last-modified marker |
| `content_hash` | `text` | Hash used to version extraction |
| `fetched_at` | `timestamptz` | NOT NULL DEFAULT `now()` |
| `updated_at` | `timestamptz` | NOT NULL DEFAULT `now()` |

Indexes on `source_site` and `(status, published_at)`. `set_updated_at` trigger attached. Pipeline retrieval upserts on `url`. Extraction only selects `status = 'ok'` rows that have no extraction for the current `(post_url, content_hash, prompt_version)`.

### `feed_extracted_events`

LLM extraction candidates and their admin review workflow. One post can yield multiple candidates across changed `content_hash` values or `prompt_version`s.

| Column | Type | Constraints / notes |
| --- | --- | --- |
| `id` | `uuid` | PK |
| `post_url` | `text` | NOT NULL, FK → `feed_posts.url` ON DELETE CASCADE |
| `content_hash` | `text` | NOT NULL |
| `prompt_version` | `text` | NOT NULL |
| `is_event` | `boolean` | NOT NULL |
| `llm_reason` | `text` | |
| `event_type` | `text` | |
| `title` | `text` | |
| `description` | `text` | |
| `banner_url` | `text` | |
| `start_at`, `end_at` | `timestamptz` | |
| `registration_deadline` | `timestamptz` | |
| `location_name`, `location_address` | `text` | |
| `meeting_url`, `registration_url` | `text` | |
| `extracted_tags` | `jsonb` | NOT NULL DEFAULT `[]`; extracted tag labels |
| `club_id` | `uuid` | FK → `clubs.id` ON DELETE SET NULL |
| `tag_ids` | `jsonb` | NOT NULL DEFAULT `[]`; array of tag UUID strings chosen at review |
| `capacity` | `integer` | NULL or `> 0` |
| `drl_points` | `integer` | NULL or 1–30 |
| `drl_category` | `text` | NULL or fixed DRL code list |
| `review_status` | `feed_review_status` | NOT NULL DEFAULT `pending` |
| `reviewed_by` | `uuid` | FK → `users.id` ON DELETE SET NULL |
| `reviewed_at` | `timestamptz` | |
| `review_note` | `text` | NULL or non-blank, max 500 chars |
| `published_event_id` | `uuid` | FK → `events.id` ON DELETE SET NULL |
| `edited_by` | `uuid` | FK → `users.id` ON DELETE SET NULL |
| `edited_at` | `timestamptz` | |
| `created_at`, `updated_at` | `timestamptz` | NOT NULL DEFAULT `now()` |

Unique `(post_url, content_hash, prompt_version)`; indexes on `post_url`, review queue `(review_status, is_event, created_at)`, and `published_event_id`. `club_id`, `reviewed_by`, and `edited_by` are not separately indexed. Checks on capacity, DRL points/category, and review note. `set_updated_at` trigger attached.

`tag_ids` is JSONB and has no DB-level FK validation; application review/approval code resolves valid tag UUIDs. Review status/notes are application-managed; there is no DB check tying `reviewed_at` to status.

### `feed_fetch_runs`

One feed pipeline execution for a source site or club, covering retrieval and/or extraction.

| Column | Type | Constraints / notes |
| --- | --- | --- |
| `id` | `uuid` | PK |
| `club_id` | `uuid` | FK → `clubs.id` ON DELETE RESTRICT; nullable |
| `source_site` | `text` | Nullable; e.g. `fbb`, `hcmus_main`, `all`, `sqlite_import` |
| `run_type` | `text` | NOT NULL DEFAULT `full`; `retrieve`, `extract`, `full`, `sqlite_import` |
| `triggered_by` | `uuid` | FK → `users.id` ON DELETE SET NULL |
| `status` | `feed_run_status` | NOT NULL DEFAULT `queued` |
| `started_at` | `timestamptz` | NOT NULL DEFAULT `now()` |
| `finished_at` | `timestamptz` | NULL or `>= started_at` |
| `items_fetched` | `integer` | NOT NULL DEFAULT 0, `>= 0` |
| `events_extracted` | `integer` | NOT NULL DEFAULT 0, `>= 0` |
| `error_message` | `text` | |
| `summary` | `jsonb` | Optional pipeline summary (site/mode/retrieval/extraction stats) |

Checks: `club_id IS NOT NULL OR source_site IS NOT NULL` (a target is required); `items_fetched >= 0`; `events_extracted >= 0`; `run_type` in the four allowed values; `finished_at IS NULL OR finished_at >= started_at`. Indexes on `club_id`, `source_site`, `triggered_by`, `status`, `started_at`. No `updated_at`. There is no unique constraint preventing concurrent runs for the same site; application service guards active runs.

### `feed_fetch_errors`

Per-URL retrieval failures.

| Column | Type | Constraints / notes |
| --- | --- | --- |
| `id` | `uuid` | PK |
| `run_id` | `uuid` | FK → `feed_fetch_runs.id` ON DELETE SET NULL |
| `url` | `text` | NOT NULL |
| `source_site` | `text` | NOT NULL |
| `error` | `text` | NOT NULL |
| `attempted_at` | `timestamptz` | NOT NULL DEFAULT `now()` |

Indexes on `(source_site, attempted_at)` and `run_id`. No `updated_at`.

### `feed_fetch_checkpoints`

Global daily polling times (e.g. 05:00, 12:00, 18:00). Each row is one daily time, not per-club.

| Column | Type | Constraints / notes |
| --- | --- | --- |
| `id` | `uuid` | PK |
| `fetch_time` | `time` | NOT NULL, UNIQUE; local platform time (`Asia/Ho_Chi_Minh`) |
| `is_active` | `boolean` | NOT NULL DEFAULT true; pause without deleting |
| `created_by` | `uuid` | FK → `users.id` ON DELETE SET NULL |
| `created_at`, `updated_at` | `timestamptz` | NOT NULL DEFAULT `now()` |

Unique index on `fetch_time`; indexes on `created_by`, `is_active`. `set_updated_at` trigger attached.

## 6. Business rules

### Roles, authorization, and audit

- Only `platform_admin` may change `users.role`/`is_active`, verify/reject/suspend/reactivate clubs, assign/remove organizers, or manage taxonomy. Admin authorization updates run in a transaction that inserts `admin_audit_logs`; if the audit insert fails, the user update rolls back.
- An admin cannot demote or suspend their own account, and the system must retain at least one active `platform_admin` (application check inside the transaction, serialized with a PostgreSQL advisory lock). `DEFAULT_ADMIN_EMAIL` bootstrap does not re-promote an account whose demotion is already audited.
- A `club_organizer` may act only for clubs where they have a membership with `club_role = 'organizer'`. The database trigger rejects `club_role = 'organizer'` for users whose platform role is `student`; a `member` row is allowed for any role. Membership without the platform role, or vice versa, grants no management capability.
- Admin services bypass the membership check for club management and the event-creator trigger allows platform admins to create events for any club (or no club), but admins still cannot obtain password hashes/OAuth tokens through normal repository reads.
- Suspending or soft-deleting a club hides its events from public feeds (`verifiedClubsOnly` filters events to host clubs that are `verified` and not soft-deleted, or campus events with `club_id IS NULL`) without deleting history.
- Audit logs (`admin_audit_logs`, `club_audit_logs`, `event_audit_logs`) are append-oriented; actor/target/club/event FKs use `SET NULL` and name/email/title snapshots preserve readable history after soft/hard deletes.

### Club lifecycle and membership

- Status flow: `pending -> verified` (approve; sets `verified_by`/`verified_at`, clears `status_reason`, `suspended_by`, `suspended_at`), rejection of a pending application (stores `status_reason`, `suspended_by`/`suspended_at`, and soft-deletes the club while leaving `status = 'pending'`—there is no `rejected` enum value), `verified -> suspended` (requires reason; sets `suspended_by`/`suspended_at`/`status_reason`), `suspended -> verified` (reactivate; clears suspension fields and sets `verified_by`/`verified_at`). Suspension/rejection reason is required by the service and capped at 500 chars; approval/reactivation reason is optional.
- Soft-deleting a club sets `deleted_at` and clears `feed_source`; the partial unique slug index allows the slug to be reused after soft delete. Public club listings exclude soft-deleted clubs.
- Suspended clubs cannot create events (trigger blocks non-admin creators; admins bypass creator check but still cannot publish events for an unverified club), and organizers cannot edit the club profile, roster, or send notifications while suspended. Admins can manage suspended clubs.
- Club organizers are assigned/removed by platform admins through `club_memberships`; assigning a `student` as organizer may promote them to `club_organizer` via the audited admin authorization update. Suspended users cannot be assigned as organizers.
- Organizers manage the club roster (`club_role = 'member'`, title, notes) through their club membership; only admins can change organizer assignments or remove organizers. Roster member writes are blocked for suspended clubs for non-admin actors.
- Adding a roster member records `member_added` audit, sends a `club_member_added` notification/email to the student, and updates organizer roster views/CSV export.

### Event lifecycle integrity

- Schedule order: when both dates are present, `start_at < end_at`; a `registration_deadline` requires `start_at` and must be `<= start_at`. A schedule is not required to publish; unscheduled drafts are valid.
- `publication_status` flow: `draft -> published`, `published -> cancelled`. A published or cancelled event cannot return to `draft`; a cancelled event cannot be republished. Entering `published` sets `published_at`; entering `cancelled` sets both `published_at` and `cancelled_at` (coalesced). A draft cannot be cancelled.
- Trigger `events_enforce_publication` enforces those transitions and:
  - publishing an event with a host club requires an existing, non-soft-deleted club with `status = 'verified'`;
  - publishing an event with `club_id IS NULL` requires its creator to be a `platform_admin` (campus-wide admin events);
  - cancelled events remain cancelled and locked from republish.
- Trigger `events_enforce_creator` (`BEFORE INSERT`): the creator must be a `platform_admin`, or a `club_organizer` with an existing `club_memberships` row for `club_id` with `club_role = 'organizer'` (and `club_id` must be non-null for non-admins). Suspended host clubs cannot receive events from non-admin creators.
- Lifecycle is derived at read time from the available schedule:
  - `end_at IS NOT NULL AND now() >= end_at` → `archived`
  - otherwise, `start_at IS NULL OR now() < start_at` → `upcoming`
  - otherwise → `happening_now`
  An event with no dates is `upcoming`; an event with only `start_at` or no `end_at` remains `happening_now` after `start_at` passes. No stored lifecycle column means no scheduled status updates and no drift.
- Trigger `events_prevent_hard_delete`: hard delete is forbidden for published or cancelled events, events with `end_at IS NOT NULL AND end_at <= now()`, or events with any `event_resources` row. Protected events must be soft-deleted by setting `deleted_at`; soft delete metadata (`deleted_by`, `deletion_reason`, `updated_by`) is set by the service. Draft events with no resources and a future/unknown end date can be hard-deleted, which cascades `event_tags`, `event_registrations`, and `calendar_event_links`.
- Application-level edit rules: cancelled events are locked from editing (except deletion flows); for non-admin actors, a published event already in `archived` lifecycle has its schedule (`start_at`, `end_at`, `registration_deadline`) locked, while descriptions/resources remain editable. Platform admins bypass that lock. Published events must retain at least one tag (service validation).
- Publishing an event (service-level via create/publish) requires at least one tag and notifies subscribers when successful. Admin campus events (`club_id IS NULL`) are supported by the database publication trigger.
- Event creation, publish, cancellation, soft/hard deletion, updates, and resource changes write `event_audit_logs` entries (hard delete logs with `event_id = NULL` and `metadata.deletedEventId`).
- Public event listings use `publication_status = 'published'`, exclude `deleted_at`, and when `verifiedClubsOnly` is applied allow only verified, non-deleted host clubs or `club_id IS NULL`.

### Event registrations and media

- One registration row per `(user_id, event_id)` (unique), with active registration defined as `cancelled_at IS NULL`; the partial active index supports counting/listing active registrants. Cancelling sets `cancelled_at`; re-registering clears `cancelled_at` and refreshes `registered_at` on the same row.
- Registration rows feed notification targeting (event updated/cancelled, registrant announcements) and `my events` views. The API register route resolves events by id or slug and upserts registration; capacity/deadline are stored metadata and are not enforced by a DB constraint or the current register route.
- `media_assets` stores binary payloads (`data bytea`) and supports `event_banner`, `event_photo`, `event_slide`, `event_document`, and `club_logo`. Event banner/resource URLs can reference internal media asset IDs; attaching media sets `event_id` only for unattached assets owned by the uploader. Media metadata reads omit `data`; deletion removes the asset row. Media assets are unlinked (`SET NULL`) when an event is deleted.

### Taxonomy

- Tag `name` and `slug` are globally unique; slugs follow `^[a-z0-9]+(?:-[a-z0-9]+)*$`.
- Tag slugs are immutable once the tag is applied to any event (`tags_enforce_slug_immutable` trigger raises SQLSTATE `23514`); rename the display `name` instead.
- Applied tags cannot be hard-deleted (`event_tags.tag_id` uses ON DELETE RESTRICT); set `is_active = false` to hide a tag from filters. Deleting a tag cascades tag subscriptions.
- A published event should have at least one tag (application validation for filter coverage). DRL category/points use fixed code/range checks; when DRL fields are present, review/event services also attach the `drl` tag.

### Subscriptions and notifications

- One subscription per `(user, club)` and `(user, tag)`; re-subscribing is an upsert. `notify_email` is the delivery preference; deleting a user or club/tag cascades subscription rows. Deactivating a user (`is_active = false`) stops notification email targeting without losing rows.
- Notifications and emails are created together from deduped recipient lists, and every email attempt is recorded in `email_deliveries`:
  - **Event published:** active club members (all roster rows for the club), active club subscribers with `notify_email = true`, and active tag subscribers with `notify_email = true` for applied tags → `event_published` bell + email.
  - **Event updated (schedule/venue changes):** active registrants plus active club members → `event_updated` bell + email.
  - **Event cancelled or published event soft-deleted:** active registrants, active club members, and active club subscribers with `notify_email = true` → `event_cancelled` bell + email. Admin cancellation/removal with a reason additionally notifies club organizers/contact/creator with `event_cancelled` or `event_removed_by_admin` and records the email delivery in audit metadata.
  - **Club approved/rejected/suspended/reactivated:** club organizers + contact email + creator fallback → `club_approved`/`club_rejected`/`club_suspended`/`club_reactivated` bell + email.
  - **Member added:** the added student receives `club_member_added` bell + email.
  - **Manual club announcement:** `members` (all active members), `subscribers` (active, `notify_email = true`), and `registrants` (active registrants of the linked event) → `club_announcement` bell + email; an announcement row stores subject, message, audience, sender snapshot, and sent/logged/failed counters. Announcements require a verified club; linking an event requires it to belong to that club; `registrants` audience requires an `event_id`.
- `notifications.read_at` is set when a recipient marks one or all notifications read; unread count uses `read_at IS NULL`.
- When `SMTP_HOST` is unset, notification emails are recorded in `email_deliveries` with `status = 'logged'` instead of being sent; when configured, successful sends use `status = 'sent'` and SMTP errors use `status = 'failed'` with `error_message`.
- Bell inserts are best-effort in notification services (failures are logged and do not roll back the underlying event/club change); email delivery summaries are stored in relevant audit metadata/metadata columns.

### Google Calendar sync

- At most one connection per `(user, provider)` and one Fomous user per `(provider, provider_account_id)`; reconnecting the same user/provider upserts and clears `revoked_at`.
- One link per `(connection, event)`; `provider_event_id` is filled after the first successful push. Expected sync states: `pending -> synced`, with `failed` retried on next sync and `removed` after the remote event is deleted. Unique `(connection, provider_calendar_id, provider_event_id)` prevents duplicate remote mappings when a provider event ID exists.
- Event edits mark existing links `pending`; event cancellation/removal marks links `removed` and best-effort deletes remote Google events. Event deletion (soft or hard) marks links `removed` and best-effort deletes the remote events; soft deletion keeps the link row, while hard deletion then cascades it. Deleting a connection cascades its links.
- Registration can also create/update a `calendar_event_links` row directly (with `synced` or `failed` status) when the user opts to sync the event to their connected Google calendar. If the event lacks either `start_at` or `end_at`, sync is skipped with `SCHEDULE_UNAVAILABLE`.
- OAuth tokens and `sync_token` are stored as `text` secrets in `calendar_connections`; normal reads omit them, server-only credential helpers expose them only to sync code, and they must never be logged or returned by APIs. Disconnect sets `revoked_at`; hard-deleting a connection removes links.

### Automated feed pipeline and review

- The standalone Python pipeline retrieves configured global source sites (`fbb`, `hcmus_main`; `all` expands to enabled sites) and upserts raw items into `feed_posts` by URL (`status = 'ok'` or `not_post`). Per-URL fetch errors are stored in `feed_fetch_errors`.
- Extraction reads `feed_posts` rows with `status = 'ok'` that do not yet have a `feed_extracted_events` row for the current `(post_url, content_hash, prompt_version)`, calls the LLM, and inserts candidates with `review_status = 'pending'` via `ON CONFLICT DO NOTHING` on the version key. The pipeline does not insert `events` directly and does not auto-publish; `is_event = false` rows are stored as non-event candidates for review.
- `feed_fetch_runs` records each execution with `source_site` or legacy `club_id` (at least one required), `run_type` (`retrieve`/`extract`/`full`/`sqlite_import`), `triggered_by`, `status`, timestamps, `items_fetched`, `events_extracted`, `error_message`, and an optional `summary` JSONB. The admin service spawns pipeline runs for `fbb`, `hcmus_main`, or `all`, guards against an active run per site (stale orphan runs older than 90 seconds can be marked failed), allows cancelling queued/running runs (recorded as failed with "Cancelled by administrator"), and supports importing the local SQLite staging database (`run_type = 'sqlite_import'`, `source_site = 'sqlite_import'`).
- `feed_fetch_checkpoints` are global daily polling times (`time` unique, interpreted in `Asia/Ho_Chi_Minh`). `run_feed.py --run-due-checkpoints` selects active checkpoints due within a 15-minute window and starts a `full` run per enabled site unless a run for that `source_site` already exists with `started_at >= window_start`. Admins manage checkpoints through the API/service; deleting a checkpoint does not affect historical runs.
- Admin feed review queue filters candidates by review status and `is_event` (`pending`, `needs_attention`, `approved`, `rejected`, `non_events`, `all`). `needs_attention` flags pending event candidates missing title/start/end or with invalid ordering/deadline.
- Review rules:
  - `pending` and `rejected` candidates can be edited (with validation) and edited metadata records `edited_by`/`edited_at`.
  - `approveItem` requires a readable event candidate (title, `is_event`, start/end, valid dates/URLs/capacity/DRL) and either a verified non-deleted host club or no club (HCMUS Campus admin event). Approval runs in a transaction: inserts a draft or published `events` row (slug generated unique; creator/reviewer is the acting admin), inserts selected `event_tags` (auto-adding the `drl` tag when DRL fields are present), inserts an `event_audit_logs` row (`created` or `published`, metadata includes source `feed_extraction`, extracted event ID, post URL/site), and marks the candidate `approved` with `reviewed_by`/`reviewed_at`/`published_event_id` (clearing `review_note`). Publishing also notifies subscribers when a host club exists.
  - Approved candidates are terminal/locked: they cannot be edited, rejected, restored, or approved again (service returns state error). Rejected candidates store `review_note` (≤ 500 chars) and can be restored to `pending` or approved later; restore clears the note.
  - `published_event_id` links the approved candidate to the created event; if that event is later hard-deleted, the FK sets it null while review history remains.
- The pipeline does not enforce taxonomy creation: review selects from existing active tags (matched by slug/name), and `tag_ids`/`extracted_tags` are JSONB arrays.

### Data consistency

- Uniqueness: `users.email`, `users.auth0_subject`, `clubs.slug` (non-deleted), `events.slug` (non-deleted), `tags.name`, `tags.slug`, `(club_id, user_id)` memberships, `(user_id, club_id)` club subscriptions, `(user_id, tag_id)` tag subscriptions, `(connection_id, event_id)` calendar links, `(connection_id, provider_calendar_id, provider_event_id)` remote calendar mappings, `(event_id, resource_type, url)` event resources, `(user_id, event_id)` event registrations, `feed_fetch_checkpoints.fetch_time`, `(post_url, content_hash, prompt_version)` feed extractions, and `calendar_connections (user_id, provider)` / `(provider, provider_account_id)`.
- All foreign keys use explicit `ON DELETE` actions (§7). Most hot FK columns are indexed, but several newer FK columns are intentionally unindexed (`feed_extracted_events.club_id`, `reviewed_by`, `edited_by`; `notifications.club_id`, `event_id`; `email_deliveries.recipient_user_id`; `club_announcements.event_id`, `sender_id`; `club_audit_logs.actor_id`, `target_user_id`; `event_audit_logs.actor_id`).
- Soft deletes preserve published history (`clubs.deleted_at`, `events.deleted_at`); deactivation flags remove reference data from filters without breaking old rows; cancellation/revocation states (`event_registrations.cancelled_at`, `calendar_connections.revoked_at`) preserve personal history.
- All timestamps are UTC `timestamptz`, except `feed_fetch_checkpoints.fetch_time` (`time` in `Asia/Ho_Chi_Minh`).
- Triggers:
  - `set_updated_at()` (`BEFORE UPDATE`) is attached to `users`, `clubs`, `club_memberships`, `tags`, `events`, `event_resources`, `calendar_connections`, `calendar_event_links`, `feed_fetch_checkpoints`, `feed_posts`, and `feed_extracted_events`. It is **not** attached to `event_registrations`, and tables without `updated_at` columns (`event_tags`, `admin_audit_logs`, `club_audit_logs`, `event_audit_logs`, `notifications`, `email_deliveries`, `club_announcements`, `media_assets`, `feed_fetch_runs`, `feed_fetch_errors`) have no update trigger.
  - `club_memberships_enforce_role` (`BEFORE INSERT OR UPDATE OF user_id, club_role`): organizer membership requires platform role `club_organizer` or `platform_admin`; member allowed for any role.
  - `events_enforce_creator` (`BEFORE INSERT`): non-admin event creator must be a `club_organizer` with organizer membership in the host club; suspended host club rejected for non-admins.
  - `events_enforce_publication` (`BEFORE INSERT OR UPDATE`): publication/cancellation transition and host-club/campus-admin publish rules; timestamp population.
  - `events_prevent_hard_delete` (`BEFORE DELETE`): blocks hard delete of published/cancelled, past (`end_at <= now()`), or resource-bearing events.
  - `tags_enforce_slug_immutable` (`BEFORE UPDATE OF slug`): blocks slug changes once applied to any event.

## 7. Referential actions

| Child table / column | References | ON DELETE | Reason |
| --- | --- | --- | --- |
| `clubs.created_by` | `users.id` | RESTRICT | Preserve club authorship; deactivate users instead |
| `clubs.verified_by`, `clubs.suspended_by` | `users.id` | SET NULL | Keep club history if admin account is deleted |
| `club_memberships.club_id` | `clubs.id` | CASCADE | Membership has no meaning without its club |
| `club_memberships.user_id` | `users.id` | CASCADE | Personal membership removed with account |
| `club_memberships.granted_by` | `users.id` | SET NULL | Keep membership, lose grantor link |
| `tags.created_by` | `users.id` | SET NULL | Keep taxonomy row |
| `events.club_id` | `clubs.id` | RESTRICT | Cannot drop a club that owns events |
| `events.created_by` | `users.id` | RESTRICT | Preserve event authorship; deactivate users instead |
| `events.updated_by`, `events.deleted_by` | `users.id` | SET NULL | Keep event content/history |
| `event_tags.event_id` | `events.id` | CASCADE | Mapping belongs to event |
| `event_tags.tag_id` | `tags.id` | RESTRICT | Preserve applied taxonomy |
| `event_resources.event_id` | `events.id` | CASCADE | Resources belong to event |
| `event_resources.added_by` | `users.id` | SET NULL | Keep resource content |
| `event_registrations.user_id` | `users.id` | CASCADE | Personal registration removed with account |
| `event_registrations.event_id` | `events.id` | CASCADE | Registration belongs to event |
| `media_assets.event_id` | `events.id` | SET NULL | Keep uploaded media metadata/bytes if event is deleted |
| `media_assets.uploaded_by` | `users.id` | SET NULL | Keep media |
| `user_club_subscriptions.user_id` | `users.id` | CASCADE | Personal subscription |
| `user_club_subscriptions.club_id` | `clubs.id` | CASCADE | Subscription has no meaning without club |
| `user_tag_subscriptions.user_id` | `users.id` | CASCADE | Personal subscription |
| `user_tag_subscriptions.tag_id` | `tags.id` | CASCADE | Subscription has no meaning without tag |
| `calendar_connections.user_id` | `users.id` | CASCADE | Personal OAuth grant |
| `calendar_event_links.connection_id` | `calendar_connections.id` | CASCADE | Revoking/deleting connection removes sync mappings |
| `calendar_event_links.event_id` | `events.id` | CASCADE | Sync mapping belongs to event |
| `feed_fetch_checkpoints.created_by` | `users.id` | SET NULL | Keep schedule history |
| `feed_fetch_runs.club_id` | `clubs.id` | RESTRICT | Preserve ingestion history; explicitly soft-delete/prefer no hard delete |
| `feed_fetch_runs.triggered_by` | `users.id` | SET NULL | Keep run history |
| `feed_extracted_events.post_url` | `feed_posts.url` | CASCADE | Candidates derive from raw post |
| `feed_extracted_events.club_id` | `clubs.id` | SET NULL | Keep candidate if club removed |
| `feed_extracted_events.reviewed_by`, `edited_by` | `users.id` | SET NULL | Keep review history |
| `feed_extracted_events.published_event_id` | `events.id` | SET NULL | Keep review history if event removed |
| `feed_fetch_errors.run_id` | `feed_fetch_runs.id` | SET NULL | Keep error history |
| `admin_audit_logs.actor_id`, `target_user_id` | `users.id` | SET NULL | Preserve snapshots after user deletion |
| `club_audit_logs.club_id` | `clubs.id` | SET NULL | Preserve audit history after club deletion |
| `club_audit_logs.actor_id`, `target_user_id` | `users.id` | SET NULL | Preserve audit snapshots |
| `event_audit_logs.event_id` | `events.id` | SET NULL | Preserve audit history after event deletion |
| `event_audit_logs.club_id` | `clubs.id` | SET NULL | Preserve audit history after club deletion |
| `event_audit_logs.actor_id` | `users.id` | SET NULL | Preserve audit snapshots |
| `notifications.user_id` | `users.id` | CASCADE | Personal notification inbox |
| `notifications.club_id`, `notifications.event_id` | `clubs.id`, `events.id` | SET NULL | Keep notification with dead link removed |
| `email_deliveries.recipient_user_id` | `users.id` | SET NULL | Keep email log with address snapshot |
| `email_deliveries.club_id`, `email_deliveries.event_id` | `clubs.id`, `events.id` | SET NULL | Keep email log |
| `club_announcements.club_id` | `clubs.id` | CASCADE | Announcement belongs to club |
| `club_announcements.event_id` | `events.id` | SET NULL | Keep announcement history |
| `club_announcements.sender_id` | `users.id` | SET NULL | Keep sender name snapshot |

Deletion policy summary:

| Entity | Policy |
| --- | --- |
| User | Set `is_active = false` (use admin audit + suspend flow); hard delete only if unreferenced by `clubs.created_by` or `events.created_by`. Deleting cascades memberships/subscriptions/calendar connections/event registrations/notifications, cascades nothing from clubs/events, and sets author/audit/email references null. |
| Club | Prefer soft delete (`deleted_at`, clears `feed_source`); rejecting a pending proposal also soft-deletes it. Hard delete only when it has no events or feed fetch runs (RESTRICT); cascades memberships, club subscriptions, and club announcements; sets null on club references elsewhere. |
| Event | Trigger blocks hard delete for published/cancelled events, events with a known past `end_at`, or events with resources; soft delete those instead (`deleted_at`, `deleted_by`, `deletion_reason`). Other drafts can be hard-deleted, cascading event tags, registrations, and calendar links. |
| Tag | Set `is_active = false` to hide; hard delete blocked while applied to any event (`event_tags` RESTRICT). Deleting cascades user tag subscriptions. |
| Event registration | Cancel with `cancelled_at`; re-register reactivates the same row. Hard delete only when user/event is deleted (CASCADE). |
| Media asset | Delete row to remove binary content; deleting an event sets `event_id` null rather than deleting media. |
| Feed post | Upserted by URL; hard delete cascades its extracted-event candidates. |
| Fetch checkpoint | Set `is_active = false` to pause; hard delete allowed and leaves historical `feed_fetch_runs` unchanged (no FK from runs to checkpoints). |
| Notification / email / audit | Append-oriented history. Notifications cascade with user deletion; email/audit rows survive with `SET NULL` FKs and snapshots. |
