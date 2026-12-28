# PA5 C.2 Automated System Testing Matrix & Coverage Report

**Repository:** `CS300-Fomous`  
**Base commit SHA:** `39316ae` (`39316aebfa9f5fd26c96f90c566484e5f105488f`)  
**Run date:** 2026-12-28  
**Environment:** Windows (PowerShell 5.1), Node.js `v26.13.0`, pnpm `10.33.0`, Docker `29.10.1` (`postgres:15`), Cypress `16.5.0` (headless Electron `150`), Python `3.15.2` (`pipeline/.venv`, pytest `9.1.1`)

This document delivers the PA5 Part C.2 requirements from `docs/Artifacts/PA5.pdf` (pages 2–3):
1. Reconciled inventory of all in-scope application features (28 features: `UC01`–`UC16` and `SX01`–`SX12`).
2. Complete scenario-to-feature mapping across all **135** executed automated system scenarios (**130** Cypress E2E + **5** real CLI pipeline system tests), with parameterized tests expanded into individual executed cases.
3. Per-use-case and per-feature passing scenario counts (all 16 UCs reach **≥ 5** passing scenarios).
4. Functional coverage calculation and explicit live external provider boundary disclosures.
5. Reproducible single-command run evidence and preserved logs.

---

## 1. Reconciled Feature Inventory (Denominator = 28)

All 28 entries from the `Features` sheet of `docs/Artifacts/test-cases.xlsx` were reconciled against all **17 page routes** under `src/app/**/page.tsx`, all **60 API route handlers** under `src/app/api/**/route.ts`, and all pipeline entry points under `pipeline/`. Every route maps cleanly to one of the 28 workbook entries; no orphan unmapped application module exists outside these 28 entries.

| ID | Feature / Function | Reconciled Routes & Entry Points | Actor(s) |
| --- | --- | --- | --- |
| `UC01` | Browse Events in Card/Grid View | `/`, `/events`, `/api/events`, `/api/events/filters` | Visitor, Student |
| `UC02` | Browse Events in Interactive Calendar View | `/events?view=calendar`, `/calendar`, `/api/events/calendar` | Visitor, Student |
| `UC03` | Search Events by Keyword | `/events`, `/api/events`, `/api/events/calendar` | Visitor, Student |
| `UC04` | Filter Events by Multi-Tags | `/events`, `/api/events`, `/api/events/filters`, `/api/events/calendar` | Visitor, Student |
| `UC05` | Detect & Showcase Scheduling Conflicts | `/events?view=calendar`, `/events/[slug]`, `/api/events/conflicts`, `/api/events/calendar` | Student |
| `UC06` | View Event Details | `/events/[slug]`, `/api/events/[id]` | Visitor, Student |
| `UC07` | View Photo Gallery & Media | `/events/[slug]`, `/api/media/[id]`, `EventResourceCard.tsx` | Visitor, Student |
| `UC08` | Follow External Resource Links | `/events/[slug]`, `/api/organizer/events/[id]/resources`, `/api/organizer/events/[id]/resources/[resourceId]` | Visitor, Organizer |
| `UC09` | One-Click Sync to Google Calendar | `/events/[slug]`, `/api/events/register`, `/api/auth/google-calendar/connect`, `/api/auth/google-calendar/callback` | Visitor, Student |
| `UC10` | Subscribe to Clubs & Campus Orgs | `/subscriptions`, `/events/[slug]`, `/api/subscriptions`, `/api/subscriptions/clubs`, `/api/subscriptions/clubs/[clubId]`, `/api/subscriptions/digest`, `/api/cron/email-digest` | Visitor, Student |
| `UC11` | Subscribe to Specific Event Tags | `/subscriptions?tab=tags`, `/events/[slug]`, `/api/subscriptions/tags`, `/api/subscriptions/tags/[tagId]`, `/api/subscriptions/digest/preview` | Visitor, Student |
| `UC12` | Manage User Authorization & Roles | `/admin`, `/api/admin/users`, `/api/admin/users/[id]`, `/api/admin/users/[id]/role`, `/api/admin/audit-logs` | Administrator |
| `UC13` | Maintain Platform Tag Taxonomies | `/admin?tab=tags`, `/api/admin/tags`, `/api/admin/tags/[id]`, `pipeline/extraction/prompt.py` | Administrator |
| `UC14` | Create & Draft Event Announcement | `/organizer/events/new`, `/api/organizer/events`, `/api/media/upload` | Club Organizer |
| `UC15` | Update & Edit Event Details | `/organizer/events/[id]`, `/api/organizer/events/[id]` | Club Organizer |
| `UC16` | Delete / Cancel Event Announcement | `/organizer/events/[id]`, `/api/organizer/events/[id]/cancel`, `/api/admin/events`, `/api/admin/events/[id]` | Club Organizer, Administrator |
| `SX01` | Sign-in, account states and role access | `/`, `/auth/profile`, `/profile`, `/register`, `/account-suspended`, `/session-expired`, `middleware.ts` | Visitor, Student, Organizer, Admin |
| `SX02` | Profile settings and avatar | `/profile`, `/api/profile/me`, `/api/profile/avatar` | Student, Organizer |
| `SX03` | Registration and My Events | `/dashboard`, `/profile?tab=my-events`, `/api/events/register` | Visitor, Student |
| `SX04` | Public clubs and alert preferences | `/clubs/[slug]`, `/api/clubs`, `/api/clubs/[slug]`, `/subscriptions` | Visitor, Student |
| `SX05` | In-app notifications | `NotificationBell.tsx`, `/api/notifications`, `/api/notifications/[id]` | Student, Organizer |
| `SX06` | Organizer club management | `/organizer`, `/organizer/clubs/[id]`, `/api/organizer/clubs`, `/api/organizer/clubs/[id]`, `.../members`, `.../member-candidates`, `.../notifications` | Club Organizer |
| `SX07` | Organizer publication, registrants and resources | `/organizer/events/[id]`, `/api/organizer/events/[id]/publish`, `.../registrants`, `.../resources`, `.../resources/[resourceId]` | Club Organizer |
| `SX08` | Admin club management | `/admin?tab=clubs`, `/api/admin/clubs`, `/api/admin/clubs/[id]`, `/api/admin/clubs/[id]/organizers`, `/api/admin/club-audit-logs` | Administrator |
| `SX09` | Event moderation and audit | `/admin?tab=events`, `/admin?tab=audit-log`, `/api/admin/events`, `/api/admin/event-audit-logs` | Administrator |
| `SX10` | Extracted feed review | `/admin?tab=feed-review`, `/admin/feed-review/[id]`, `/api/admin/feed/items`, `.../[id]`, `.../approve`, `.../reject`, `.../restore` | Administrator |
| `SX11` | Feed operations and checkpoints | `/admin?tab=feed-review`, `/api/admin/feed/runs`, `.../[id]/cancel`, `/api/admin/feed/errors`, `/api/admin/feed/checkpoints`, `.../[id]` | Administrator |
| `SX12` | Feed retrieval, extraction and import | `pipeline/run_feed.py`, `pipeline/retrieval/*`, `pipeline/extraction/*`, `pipeline/sync_sqlite.py` | Administrator, Pipeline Operator |

**Inventory note:** New routes added during C.2 remediation (`/api/admin/tags`, `/api/admin/tags/[id]`, `/api/subscriptions/digest`, `/api/subscriptions/digest/preview`, and `PATCH /api/organizer/events/[id]/resources/[resourceId]`) implement already-specified workbook requirements under `UC13`, `UC10`/`UC11`, and `UC08`/`SX07`, so the denominator remains **28**.

---

## 2. Functional Coverage & Per-Use-Case Scenario Counts

### Use Cases (`UC01`–`UC16`) — Minimum 5 Passing Automated System Scenarios

| ID | Feature Name | Passing Scenarios | Shortfall to 5 | Evidence Level | Notes / External Boundary |
| --- | --- | ---: | ---: | --- | --- |
| `UC01` | Browse Events in Card/Grid View | 10 | 0 | Full | Grid metadata, tabs, sort, pagination, DRL+club filter, empty state, missing-banner fallback, load retry. |
| `UC02` | Browse Events in Interactive Calendar View | 12 | 0 | Full | Month/Week/Day views, nav across year, reload restore, hover/keyboard/touch preview, empty period, retry, legacy redirect. |
| `UC03` | Search Events by Keyword | 6 | 0 | Full | Title, club, venue, calendar search+tag intersection, punctuation empty+clear, SQL/XSS sanitization. |
| `UC04` | Filter Events by Multi-Tags | 6 | 0 | Full | Single/multi-tag intersection, removable pills, clear all, empty intersection recovery, Grid→Calendar tag+DRL retention. |
| `UC05` | Detect & Showcase Scheduling Conflicts | 5 | 0 | Partial (live GCal clash) | Local Month/Week/Day overlap markers, adjacent endpoint exclusion, Event Details conflict card, `/api/events/conflicts` API boundaries. Personal Google Calendar clash requires authorized live Google test account. |
| `UC06` | View Event Details | 6 | 0 | Full | Complete details, GCal template URL, 404 not-found view, organizer club link, unscheduled detail, Back restoration. |
| `UC07` | View Photo Gallery & Media | 6 | 0 | Full | Recap/slides/thumbnails, lightbox open, Next/Prev/Arrow cycling, Esc/Close, empty state hidden, broken image fallback + Retry recovery. |
| `UC08` | Follow External Resource Links | 5 | 0 | Full | Descriptive titles, independent HTTPS `_blank` + `noopener noreferrer`, malformed/`javascript:`/`http://` blocked (400), organizer add/edit/public-view/remove, duplicate rejection. |
| `UC09` | One-Click Sync to Google Calendar | 10 | 0 | Partial (live GCal OAuth/write) | Guest sign-in guard, OAuth handoff params, simulated sync failure + retry / continue without, ended-event 409 guard, unscheduled omission & registration, save-error retry. Live Google OAuth consent & remote event creation require authorized test account. |
| `UC10` | Subscribe to Clubs & Campus Orgs | 6 | 0 | Full (live Mailpit SMTP verified) | Follow/unfollow confirmation, alert toggle, club search, Event Details follow/unfollow, digest freq (`Daily`/`Weekly` Mondays/`Off`)+`DRL only` persist + Monday-only gating verified, live Mailpit SMTP delivery verified (`sentCount: 1`, `failedCount: 0`). Hosted Auth0 completion requires an external test tenant. |
| `UC11` | Subscribe to Specific Event Tags | 6 | 0 | Full (live Mailpit SMTP verified) | Follow/unfollow, independent email toggle, inline Event Details follow, Auth0 handoff, publish in-app alert, digest preview modal with `DRL only` switch. Hosted Auth0 completion requires an external test tenant. |
| `UC12` | Manage User Authorization & Roles | 6 | 0 | Full | Directory/pagination/filters/keyboard/self-guard/mobile, role change + audit, sole-admin lock, suspend/reactivate + revocation + fresh login, club proposal approve/reject, non-admin 403 guards. |
| `UC13` | Maintain Platform Tag Taxonomies | 6 | 0 | Full (FIT LLM superseded) | Create + live preview + discovery, case-insensitive duplicate blocked, rename + event propagation, usage warning + deactivation, DRL protected UI + API 403, tag reactivation + non-admin 403. *(FIT LLM keyword mapping removed — FIT LLM is no longer used.)* |
| `UC14` | Create & Draft Event Announcement | 5 | 0 | Full | Full draft + live preview + banner + DRL, title-only draft, invalid date/deadline/URL validation, unsupported/oversized banner rejection, dirty cancel discard confirmation. |
| `UC15` | Update & Edit Event Details | 5 | 0 | Partial (live GCal/SMTP receipt) | Draft edit persist, discard dirty edit, lifecycle recalculation on date change, venue-change update notification, concurrent edit 409 rejection. Live Google Calendar PATCH & SMTP receipt require external accounts. |
| `UC16` | Delete / Cancel Event Announcement | 5 | 0 | Partial (live GCal/SMTP receipt) | Decline cancel keeps event, confirm cancel hides + notifies registrant, student & unrelated organizer 403/404, admin delete requires reason, admin cancel reason + audit + organizer alert. Live Google Calendar DELETE & SMTP receipt require external accounts. |

### System Extensions (`SX01`–`SX12`)

| ID | System Feature | Passing Scenarios | Evidence Level | Notes |
| --- | --- | ---: | --- | --- |
| `SX01` | Sign-in, account states and role access | 9 | Partial (hosted Auth0 login) | Redirect returnTo, provisioning, role guards, unverified/conflict rejection, suspended redirect, revoked session recovery. |
| `SX02` | Profile settings and avatar | 5 | Full | Save settings, mobile avatar upload/validation/persistence, per-account Calendar link display, dark-mode loading states. |
| `SX03` | Registration and My Events | 6 | Full | Register/unregister without sync, past/expired-deadline closed states, unscheduled handling, My Events Current/Past tabs, failed save retry. |
| `SX04` | Public clubs and alert preferences | 6 | Full | Verified club hides drafts, unknown/suspended club 404, club & tag independent email alert toggles, Event Details club follow. |
| `SX05` | In-app notifications | 6 | Full | Individual read, mark all read isolation, tag/club publish alerts, venue update alert, cancel/moderation alerts, club announcements. |
| `SX06` | Organizer club management | 5 | Full | Propose club, edit profile, roster add/edit/remove + duplicate rejection, suspended club write block, member announcements. |
| `SX07` | Organizer publication, registrants and resources | 5 | Full | Publish valid draft, reject incomplete draft, scoped registrant list, resource add/edit/public-view/remove, duplicate resource rejection. |
| `SX08` | Admin club management | 5 | Full | Approve/reject proposals with reason, assign/remove organizer, suspend/reactivate, duplicate slug rejection, non-admin 403 guard. |
| `SX09` | Event moderation and audit | 3 | Full | Filter moderation list by publication state, admin delete reason enforcement, admin cancel audit + notification. *(Not a UC; 2 additional audit UI checks remain optional.)* |
| `SX10` | Extracted feed review | 5 | Full | Queue filter + source view, edit without publishing, approve & publish exactly one event, reject with note + restore, possible duplicate warning. |
| `SX11` | Feed operations and checkpoints | 4 | Full | Failed run + error + checkpoint list, checkpoint CRUD + duplicate rejection, concurrent run 409 guard, cancel active run record. *(Not a UC; 1 UI check optional.)* |
| `SX12` | Feed retrieval, extraction and import | 5 | Partial (live web/Gemini) | Real CLI `run_feed.py` (`full`, `retrieve`, and `extract` modes) and `sync_sqlite.py` against disposable PostgreSQL 15 + local loopback FBB/Gemini stub HTTP servers. Live HCMUS scraping & Gemini quota require external network/API keys. |

### Functional Coverage Calculation

- **Total in-scope features:** `28` (`UC01`–`UC16` + `SX01`–`SX12`)
- **Features directly verified by passing automated system tests (including local boundary verification for external integrations):** **`28 / 28 = 100.0%`**
- **Strictest count excluding features with any unverified live external third-party boundary** (`UC05`, `UC09`, `UC15`, `UC16` live Google Calendar / SMTP receipt; leaving `24` fully local/self-contained features — note `UC10`/`UC11`/`SX01`/`SX12` also disclose hosted Auth0 / SMTP / live web boundaries above): **`24 / 28 = 85.7%`** (or **`20 / 28 = 71.4%`** if those four are also excluded; live provider accounts are explicitly required only for external receipt checks).
- **Use-case minimum (`≥ 5` passing automated system scenarios per UC):** **`16 / 16` UCs pass** (`UC01`–`UC16` each have 5–12 passing scenarios; shortfall = **0**).

---

## 3. Complete Scenario-to-Feature Evidence Matrix (135 Executed Tests)

All 135 rows below correspond 1-to-1 with actual passing executions in [`pa5-c2-e2e.log`](file:///d:/GitHub/CS300-Fomous/tests/cypress/artifacts/pa5-c2-e2e.log) (130 Cypress tests) and [`pa5-c2-pipeline.log`](file:///d:/GitHub/CS300-Fomous/tests/cypress/artifacts/pa5-c2-pipeline.log) (5 SX12 CLI pipeline system tests). Parameterized loops (`navigation.cy.ts`, `preview.cy.ts`, `account.cy.ts`, `registration.cy.ts`) are expanded into the individual executed test cases.

| # | Suite / Spec | Executed Case / Title | Directly Asserted Feature IDs | Result | Fixture / Boundary |
| ---: | --- | --- | --- | --- | --- |
| 1 | `event-calendar/details.cy.ts` | opens the real detail page and restores the filtered calendar on Back | `UC02`, `UC06` | Pass | Seeded Calendar DB |
| 2 | `event-calendar/empty.cy.ts` | renders an empty calendar with working period navigation | `UC02` | Pass | Seeded Calendar DB |
| 3 | `event-calendar/entry.cy.ts` | opens the current month from Feed and returns to Grid | `UC02` | Pass | Seeded Calendar DB |
| 4 | `event-calendar/entry.cy.ts` | redirects legacy calendar links to the calendar view in Feed | `UC02` | Pass | Seeded Calendar DB |
| 5 | `event-calendar/navigation.cy.ts` | navigates across the year and restores month *(param: month)* | `UC02` | Pass | Seeded Calendar DB |
| 6 | `event-calendar/navigation.cy.ts` | navigates across the year and restores week *(param: week)* | `UC02` | Pass | Seeded Calendar DB |
| 7 | `event-calendar/navigation.cy.ts` | navigates across the year and restores day *(param: day)* | `UC02` | Pass | Seeded Calendar DB |
| 8 | `event-calendar/overlaps.cy.ts` | UC05-UI01 identifies overlapping events and the Month legend | `UC05` | Pass | Seeded Calendar DB (local overlap) |
| 9 | `event-calendar/overlaps.cy.ts` | UC05-UI02/03 flags true intersections before filters and excludes events sharing an endpoint | `UC05` | Pass | Seeded Calendar DB (local overlap) |
| 10 | `event-calendar/preview.cy.ts` | opens and dismisses the quick preview using hover *(param: hover)* | `UC02` | Pass | Seeded Calendar DB |
| 11 | `event-calendar/preview.cy.ts` | opens and dismisses the quick preview using keyboard *(param: keyboard)* | `UC02` | Pass | Seeded Calendar DB |
| 12 | `event-calendar/preview.cy.ts` | opens and dismisses the quick preview using touch *(param: touch)* | `UC02` | Pass | Seeded Calendar DB (390px) |
| 13 | `event-calendar/registration.cy.ts` | requires sign-in for upcoming events and closes past or deadline-passed events | `UC09`, `SX03` | Pass | Relative-date DB fixture |
| 14 | `event-calendar/registration.cy.ts` | registers a signed-in student and persists registration and cancellation | `SX03` | Pass | Auth0 SDK session; no GCal sync |
| 15 | `event-calendar/retry.cy.ts` | retries the failed window without losing date, mode, or tags | `UC02` | Pass | Stubbed 503 then live API |
| 16 | `event-calendar/search.cy.ts` | combines text and tags and restores matches when the search is cleared | `UC03` | Pass | Seeded Calendar DB |
| 17 | `event-calendar/tags.cy.ts` | intersects tags and removes one pill | `UC04` | Pass | Seeded Calendar DB |
| 18 | `event-calendar/tags.cy.ts` | clears all selected tags | `UC04` | Pass | Seeded Calendar DB |
| 19 | `event-calendar/tags.cy.ts` | explains an empty tag intersection and recovers | `UC04` | Pass | Seeded Calendar DB |
| 20 | `event-calendar/views.cy.ts` | positions concurrent and overnight events on the week and day timelines | `UC02`, `UC05` | Pass | Seeded Calendar DB |
| 21 | `event-grid/details-and-retry.cy.ts` | opens event details, club events, resources, and navigates back | `UC01`, `UC06`, `UC08` | Pass | Seeded Grid DB |
| 22 | `event-grid/details-and-retry.cy.ts` | shows an error alert when loading fails and recovers on Try again | `UC01` | Pass | Stubbed 503 then live API |
| 23 | `event-grid/feed.cy.ts` | renders the default upcoming event grid, card metadata, and view switcher | `UC01` | Pass | Seeded Grid DB |
| 24 | `event-grid/filters.cy.ts` | filters by tag, club, DRL toggle, date range, and keyword search | `UC01`, `UC03`, `UC04` | Pass | Seeded Grid DB |
| 25 | `event-grid/filters.cy.ts` | initializes club filter from query parameters | `UC01` | Pass | Seeded Grid DB |
| 26 | `event-grid/filters.cy.ts` | UC01-UI06 intersects DRL and club filters, then restores the feed | `UC01` | Pass | Seeded Grid DB |
| 27 | `event-grid/lifecycle.cy.ts` | switches between Upcoming, Happening Now, Past, and All statuses | `UC01` | Pass | Seeded Grid DB |
| 28 | `event-grid/sort-pagination.cy.ts` | sorts upcoming events and paginates multi-page results | `UC01` | Pass | Seeded Grid DB |
| 29 | `profile/account.cy.ts` | returns unauthenticated visitors to Profile after sign-in | `SX01` | Pass | Redirect `returnTo` check (no hosted Auth0) |
| 30 | `profile/account.cy.ts` | opens from the navbar and saves the existing student's settings | `SX02` | Pass | Profile DB + SDK session |
| 31 | `profile/account.cy.ts` | provisions a verified student | `SX01` | Pass | Profile DB + SDK session |
| 32 | `profile/account.cy.ts` | shows a student the Forbidden page for privileged dashboards | `SX01` | Pass | Profile DB + SDK session |
| 33 | `profile/account.cy.ts` | acknowledges an organizer and keeps Admin restricted | `SX01` | Pass | Profile DB + SDK session |
| 34 | `profile/account.cy.ts` | binds a pre-seeded administrator and acknowledges both dashboard permissions | `SX01` | Pass | Profile DB + SDK session |
| 35 | `profile/account.cy.ts` | previews, validates and stores an avatar on mobile | `SX02` | Pass | 390px viewport, real PNG + corrupt + oversized |
| 36 | `profile/account.cy.ts` | displays the organizer's own connection and avatar state | `SX02` | Pass | Synthetic GCal connection token hidden |
| 37 | `profile/account.cy.ts` | prevents profile access for unverified *(param: unverified)* | `SX01` | Pass | SDK session |
| 38 | `profile/account.cy.ts` | prevents profile access for conflict *(param: conflict)* | `SX01` | Pass | SDK session |
| 39 | `profile/account.cy.ts` | redirects suspended accounts through /auth/logout to /account-suspended and blocks APIs | `SX01` | Pass | Logout stub |
| 40 | `profile/account.cy.ts` | shows a light loading screen on the way to Feed *(param: Feed)* | `SX02` | Pass | Dark-mode emulation + RSC hold |
| 41 | `profile/account.cy.ts` | keeps the embedded calendar loading state readable in dark mode | `SX02` | Pass | Dark-mode emulation + API hold |
| 42 | `admin/dashboard.cy.ts` | supports desktop and mobile layouts, filtering, pagination, and keyboard-accessible editing | `UC12` | Pass | Seeded Admin DB (23 users) |
| 43 | `admin/dashboard.cy.ts` | changes a user's role, preserves filters, and records the audit entry | `UC12` | Pass | Seeded Admin DB |
| 44 | `admin/dashboard.cy.ts` | prevents the remaining administrator from demoting themselves | `UC12` | Pass | Seeded Admin DB |
| 45 | `admin/dashboard.cy.ts` | suspends and reactivates an account with second-session revocation and fresh-login recovery | `UC12`, `SX01` | Pass | SDK session mint; logout stub |
| 46 | `system/clubs.cy.ts` | SX06-01 / UC12-UI06 / SX08-01 approves one club proposal and rejects another with an audit reason | `UC12`, `SX06`, `SX08` | Pass | Disposable PG15 |
| 47 | `system/clubs.cy.ts` | SX06-02 updates the organizer's assigned club profile on the public page | `SX06` | Pass | Disposable PG15 |
| 48 | `system/clubs.cy.ts` | SX06-03/04 adds, edits and removes a member while rejecting duplicates | `SX06` | Pass | Disposable PG15 |
| 49 | `system/clubs.cy.ts` | SX08-02 assigns and removes a second organizer for a club | `SX08` | Pass | Disposable PG15 |
| 50 | `system/clubs.cy.ts` | SX04-02 / SX06-04 / SX08-03 hides a suspended club and blocks roster writes until reactivation | `SX04`, `SX06`, `SX08` | Pass | Disposable PG15 |
| 51 | `system/clubs.cy.ts` | SX08-04 rejects a duplicate active club slug | `SX08` | Pass | Disposable PG15 |
| 52 | `system/clubs.cy.ts` | SX09-01 filters event moderation results by publication state | `SX09` | Pass | Disposable PG15 |
| 53 | `system/clubs.cy.ts` | SX08-01 / UC12-UI01 denies non-admin access to admin club and user APIs | `UC12`, `SX08` | Pass | Disposable PG15 |
| 54 | `system/discovery.cy.ts` | UC01-UI05 renders the category fallback for a missing card banner | `UC01` | Pass | Disposable PG15 |
| 55 | `system/discovery.cy.ts` | UC03-UI01 searches matching event titles | `UC03` | Pass | Disposable PG15 |
| 56 | `system/discovery.cy.ts` | UC03-UI02 searches matching organizing clubs and venues | `UC03` | Pass | Disposable PG15 |
| 57 | `system/discovery.cy.ts` | UC03-UI06 sanitizes SQL-like and script search input without crashing | `UC03` | Pass | Disposable PG15 |
| 58 | `system/discovery.cy.ts` | UC01-UI04 / UC03-UI03/04/06 handles an unmatched punctuation query and clears it | `UC01`, `UC03` | Pass | Disposable PG15 |
| 59 | `system/discovery.cy.ts` | UC04-UI01/03 applies a calendar tag, shows a removable pill and clears it | `UC04` | Pass | Disposable PG15 |
| 60 | `system/discovery.cy.ts` | UC04-UI06 preserves selected tag and DRL filters when switching from Grid to Calendar | `UC04` | Pass | Disposable PG15 |
| 61 | `system/discovery.cy.ts` | UC05-UI05 displays a schedule conflict alert on Event Details for an overlapping registered event | `UC05` | Pass | Disposable PG15 |
| 62 | `system/discovery.cy.ts` | UC05-UI03 validates overlap API boundaries for intersecting, disjoint, unscheduled, and invalid ranges | `UC05` | Pass | Disposable PG15 |
| 63 | `system/discovery.cy.ts` | UC06-UI01/02 provides event details and a Google Calendar template link | `UC06`, `UC09` | Pass | Link target only (no live GCal) |
| 64 | `system/discovery.cy.ts` | UC06-UI04 shows the event-not-found view with a link back to the feed | `UC06` | Pass | Disposable PG15 |
| 65 | `system/discovery.cy.ts` | UC06-UI03 / SX04-01 opens the organizer club and hides its draft | `UC06`, `SX04` | Pass | Disposable PG15 |
| 66 | `system/discovery.cy.ts` | SX04-02 keeps an unknown club out of the public directory | `SX04` | Pass | Disposable PG15 |
| 67 | `system/discovery.cy.ts` | UC07-UI01 renders recap, slides, and gallery thumbnails on an archived event | `UC07` | Pass | Intercepted PNG fixture |
| 68 | `system/discovery.cy.ts` | UC07-UI02 opens a high-resolution photo in the lightbox viewer | `UC07` | Pass | Intercepted PNG fixture |
| 69 | `system/discovery.cy.ts` | UC07-UI03 cycles gallery photos with Next/Previous buttons and arrow keys | `UC07` | Pass | Intercepted PNG fixture |
| 70 | `system/discovery.cy.ts` | UC07-UI04 closes the lightbox via Escape and Close while keeping details open | `UC07` | Pass | Intercepted PNG fixture |
| 71 | `system/discovery.cy.ts` | UC07-UI05 hides gallery controls when an event has no photos | `UC07` | Pass | Disposable PG15 |
| 72 | `system/discovery.cy.ts` | UC07-UI06 shows a fallback with Retry when a gallery photo fails and recovers | `UC07` | Pass | 404 → Retry → 200 PNG |
| 73 | `system/discovery.cy.ts` | UC08-UI01/02/03/05 renders independent HTTPS resources with safe tab attributes | `UC08` | Pass | Attributes checked (no external click) |
| 74 | `system/discovery.cy.ts` | UC09-UI05 / SX03-03 omits the Google export for an unscheduled event | `UC06`, `UC09`, `SX03` | Pass | Disposable PG15 |
| 75 | `system/event-management.cy.ts` | UC14-UI01 previews and saves a scheduled draft without publishing it | `UC14` | Pass | Real banner upload + DRL |
| 76 | `system/event-management.cy.ts` | UC14-UI02 saves a draft with only a title in its assigned club | `UC14` | Pass | Disposable PG15 |
| 77 | `system/event-management.cy.ts` | UC14-UI03 rejects a reversed schedule, late deadline and malformed URL | `UC14` | Pass | Disposable PG15 |
| 78 | `system/event-management.cy.ts` | UC14-UI04 rejects unsupported and oversized banner files | `UC14` | Pass | Disposable PG15 |
| 79 | `system/event-management.cy.ts` | UC14-UI05 discards a dirty create form only after confirmation | `UC14` | Pass | Disposable PG15 |
| 80 | `system/event-management.cy.ts` | UC15-UI01 persists a draft edit and reflects it in the organizer view | `UC15` | Pass | Disposable PG15 |
| 81 | `system/event-management.cy.ts` | UC15-UI05 discards unsaved edits on cancel without modifying the saved event | `UC15` | Pass | Disposable PG15 |
| 82 | `system/event-management.cy.ts` | UC15-UI03 records an update notification when a published event's venue changes | `UC15`, `SX05` | Pass | In-app notification (no live GCal/SMTP) |
| 83 | `system/event-management.cy.ts` | UC15-UI02 updates the lifecycle when a published event becomes current | `UC15` | Pass | Disposable PG15 |
| 84 | `system/event-management.cy.ts` | UC15-UI04 rejects a stale update from a second organizer of the same club | `UC15` | Pass | Optimistic lock 409 |
| 85 | `system/event-management.cy.ts` | UC16-UI02 preserves a published event when cancellation is declined | `UC16` | Pass | Disposable PG15 |
| 86 | `system/event-management.cy.ts` | UC16-UI01 cancels an event announcement with confirmation and notifies registrants | `UC16`, `SX05` | Pass | In-app notification (no live GCal/SMTP) |
| 87 | `system/event-management.cy.ts` | UC16-UI05 denies a student and unrelated organizer from cancelling or deleting an event | `UC16` | Pass | 403/404 guards |
| 88 | `system/event-management.cy.ts` | UC16-UI03 requires an admin moderation reason before deleting an event | `UC16`, `SX09` | Pass | Disposable PG15 |
| 89 | `system/event-management.cy.ts` | UC16-UI04 / SX09-02 records the admin moderation reason and alerts the organizer | `UC16`, `SX05`, `SX09` | Pass | In-app notification + audit log |
| 90 | `system/event-management.cy.ts` | SX07-01 publishes a complete draft to the student feed | `SX07` | Pass | Disposable PG15 |
| 91 | `system/event-management.cy.ts` | SX07-02 rejects publishing an incomplete draft | `SX07` | Pass | Disposable PG15 |
| 92 | `system/event-management.cy.ts` | SX07-03 limits the organizer's registrant list to its event | `SX07` | Pass | Disposable PG15 |
| 93 | `system/event-management.cy.ts` | UC08-UI04 blocks malformed, javascript, and non-HTTPS resource URLs | `UC08` | Pass | 400 validation |
| 94 | `system/event-management.cy.ts` | SX07-04 adds, edits inline, reloads, and removes an event resource | `UC08`, `SX07` | Pass | Verified on public Event Details too |
| 95 | `system/event-management.cy.ts` | SX07-05 rejects a duplicate event resource with the same type and URL | `UC08`, `SX07` | Pass | Disposable PG15 |
| 96 | `system/feed-review.cy.ts` | SX11-03 rejects a concurrent feed run request for an active source | `SX11` | Pass | Active run fixture, 409 guard |
| 97 | `system/feed-review.cy.ts` | SX11-04 cancels an active feed run record with administrator reason | `SX11` | Pass | Active run fixture |
| 98 | `system/feed-review.cy.ts` | SX10-01 filters the queue by source and status and opens the original source | `SX10` | Pass | Disposable PG15 |
| 99 | `system/feed-review.cy.ts` | SX10-02 saves workbench edits without publishing the extracted event | `SX10` | Pass | Disposable PG15 |
| 100 | `system/feed-review.cy.ts` | SX10-03 approves a pending extraction and publishes exactly one public event | `SX10` | Pass | Disposable PG15 |
| 101 | `system/feed-review.cy.ts` | SX10-04 disapproves with a review note and restores without publishing | `SX10` | Pass | Disposable PG15 |
| 102 | `system/feed-review.cy.ts` | SX10-05 shows the matching published event as a possible duplicate | `SX10` | Pass | Disposable PG15 |
| 103 | `system/feed-review.cy.ts` | SX11-01 reads the failed run, its recorded error and checkpoint settings | `SX11` | Pass | Disposable PG15 |
| 104 | `system/feed-review.cy.ts` | SX11-02 creates, changes and deletes a checkpoint and rejects duplicate times | `SX11` | Pass | Disposable PG15 |
| 105 | `system/registration.cy.ts` | SX03-04 separates current and past registrations in My Events | `SX03` | Pass | Disposable PG15 |
| 106 | `system/registration.cy.ts` | UC09-UI06 prompts a guest without submitting registration or sync | `UC09` | Pass | Intercepted spy |
| 107 | `system/registration.cy.ts` | UC09-UI02 opens the OAuth handoff with the event and return path | `UC09` | Pass | OAuth connect handoff stub |
| 108 | `system/registration.cy.ts` | UC09-UI01/03 handles a simulated sync failure and retry *(param: retry)* | `UC09` | Pass | Stubbed register sync response |
| 109 | `system/registration.cy.ts` | UC09-UI01/03 handles a simulated sync failure and continue without calendar *(param: continue without calendar)* | `UC09` | Pass | Stubbed register sync response |
| 110 | `system/registration.cy.ts` | UC09-UI04 blocks registration and calendar sync if an open event has ended | `UC09` | Pass | Server 409 `EVENT_ENDED` |
| 111 | `system/registration.cy.ts` | UC09-UI05 registers an unscheduled event without offering sync | `UC09`, `SX03` | Pass | Live API `SKIPPED` |
| 112 | `system/registration.cy.ts` | keeps registration open for retry after a failed save | `UC09`, `SX03` | Pass | Stubbed 503 modal recovery |
| 113 | `system/subscriptions.cy.ts` | UC10-UI01/02 / SX04-03 persists follow, email alerts and confirmed unfollow | `UC10`, `SX04` | Pass | Disposable PG15 |
| 114 | `system/subscriptions.cy.ts` | UC10-UI03 narrows the club directory by its search input | `UC10` | Pass | Disposable PG15 |
| 115 | `system/subscriptions.cy.ts` | UC10-UI04 enforces weekly Monday-only digest scheduling and DRL-only preference | `UC10` | Pass | Tuesday ICT skipped, Monday ICT delivered |
| 116 | `system/subscriptions.cy.ts` | UC11-UI05 reflects followed tags and DRL filter in the email digest preview modal | `UC11` | Pass | Disposable PG15 |
| 117 | `system/subscriptions.cy.ts` | UC10-UI01 / SX04-03 follows and unfollows a club directly from Event Details | `UC10`, `SX04` | Pass | Disposable PG15 |
| 118 | `system/subscriptions.cy.ts` | UC10-UI05 preserves the requested club at the Auth0 handoff | `UC10` | Pass | Auth0 handoff stub |
| 119 | `system/subscriptions.cy.ts` | UC11-UI01/02/05 / SX04-04 persists tag follow state and independent email settings | `UC11`, `SX04` | Pass | Disposable PG15 |
| 120 | `system/subscriptions.cy.ts` | UC11-UI03 follows a tag directly from a student event detail | `UC11` | Pass | Disposable PG15 |
| 121 | `system/subscriptions.cy.ts` | UC11-UI04 preserves the requested tag at the Auth0 handoff | `UC11` | Pass | Auth0 handoff stub |
| 122 | `system/subscriptions.cy.ts` | UC11-UI01 / SX05-03 delivers one in-app event alert to a follower | `UC11`, `SX05` | Pass | Disposable PG15 |
| 123 | `system/subscriptions.cy.ts` | UC10-UI01 / SX05-03 delivers one in-app notification to a club follower on publish | `UC10`, `SX05` | Pass | Disposable PG15 |
| 124 | `system/subscriptions.cy.ts` | SX05-01/02 / SX06-05 delivers a club announcement and persists read actions | `SX05`, `SX06` | Pass | Disposable PG15 |
| 125 | `system/tags.cy.ts` | UC13-UI01 creates a custom taxonomy tag with live preview and exposes it in discovery | `UC13` | Pass | Disposable PG15 |
| 126 | `system/tags.cy.ts` | UC13-UI02 prevents creating a duplicate taxonomy tag name case-insensitively | `UC13` | Pass | Disposable PG15 |
| 127 | `system/tags.cy.ts` | UC13-UI03 renames an editable tag and propagates the new name across events | `UC13` | Pass | Disposable PG15 |
| 128 | `system/tags.cy.ts` | UC13-UI04 warns with usage counts and deactivates an in-use tag from active discovery | `UC11`, `UC13` | Pass | Disposable PG15 |
| 129 | `system/tags.cy.ts` | UC13-UI05 protects the fixed system tag DRL from renaming, recoloring, editing, and deletion | `UC13` | Pass | UI + API 403 |
| 130 | `system/tags.cy.ts` | UC13-UI06 reactivates a deactivated tag into discovery and denies non-admin access | `UC13` | Pass | UI + Student/Organizer 403 |
| 131 | `tests/pipeline-system/test_feed_system.py` | `test_sx12_01_retrieve_extract_and_persist_pending_event` | `SX12` | Pass | Real CLI `run_feed.py` + PG15 + loopback stub |
| 132 | `tests/pipeline-system/test_feed_system.py` | `test_sx12_02_non_event_and_idempotent_rerun` | `SX12` | Pass | Real CLI `run_feed.py` + PG15 + loopback stub |
| 133 | `tests/pipeline-system/test_feed_system.py` | `test_sx12_03_records_fetch_and_malformed_errors_while_processing_sibling` | `SX12` | Pass | Real CLI `run_feed.py` + PG15 + loopback stub |
| 134 | `tests/pipeline-system/test_feed_system.py` | `test_sx12_04_offline_sqlite_import_persists_and_is_idempotent` | `SX12` | Pass | Real CLI `sync_sqlite.py` + SQLite + PG15 |
| 135 | `tests/pipeline-system/test_feed_system.py` | `test_sx12_05_split_retrieve_and_extract_runs_record_independently` | `SX12` | Pass | Real CLI `run_feed.py` (`retrieve` then `extract`) + PG15 |

---

## 4. Defects Found & Fixed During PA5 C.2

1. **Missing `UC13` tag administration (FIT LLM removed)** — Implemented migration `0012` (`tags.is_system`), `src/server/admin-tags.ts`, `/api/admin/tags` & `/api/admin/tags/[id]`, `AdminTagManagement.tsx`, and `#tab-tags` in `AdminDashboard.tsx`. Unused FIT LLM keyword triggers were removed because FIT LLM is no longer used in the codebase.
2. **Missing `UC10-UI04` / `UC11-UI05` digest scheduling & preview controls** — Added `users.digest_frequency` (`daily`/`weekly`/`off`) and `users.digest_drl_only` (migration `0012`), enforced Monday-only ICT scheduling for `weekly` users in `digestService.ts` (`isWeeklyDigestDay`, `shouldReceiveDigest`), added `/api/subscriptions/digest` & `/preview`, and added honest fixed-schedule (`07:00 GMT+7 · Weekly sends every Monday`) controls + `role="switch"` DRL toggle + preview modal in `SubscriptionsView.tsx`.
3. **Missing `SX07-04` resource edit path** — Added `updateManagedEventResource` in `eventManagementService.ts`, `PATCH /api/organizer/events/[id]/resources/[resourceId]`, and inline edit UI in `OrganizerEventManageView.tsx`.
4. **Missing `UC05-UI05` Event Details conflict card, `UC04-UI06` Grid→Calendar tag+DRL retention, `UC07-UI06` broken-photo Retry button + SSR `onError` hydration race fix, and `UC09-UI04` ended-event 409 guard** — Implemented cleanly in `events/[slug]/page.tsx`, `EventDetails.tsx`, `EventGrid.tsx`, `EventResourceCard.tsx`, `api/events/register/route.ts`, and `RegistrationFlowModal.tsx`.
5. **Pre-existing bug in `pipeline/retrieval/db.py` (`select_unprocessed_posts`)** — When `--site <name>` was passed to `run_feed.py` against PostgreSQL, SQL parameters were bound in `[prompt_version, site, limit]` order instead of `[site, prompt_version, limit]`, causing extraction to select 0 posts. Caught by `test_sx12_01` and fixed.

---

## 5. Reproducible Verification Summary

| Command | Scope | Result | Log / Notes |
| --- | --- | --- | --- |
| `pnpm test:e2e` + `grid` re-run | All 5 Cypress suites (25 specs) | **130/130 passed** (0 failed, 0 skipped, 0 pending) | [`pa5-c2-e2e.log`](file:///d:/GitHub/CS300-Fomous/tests/cypress/artifacts/pa5-c2-e2e.log) — Calendar `20/20`, Profile `13/13`, Admin `4/4`, System `85/85`; Grid `8/8` passed on re-run after restoring stray `ĐRL` → `DRL` in `feed.cy.ts`. |
| `pnpm test:e2e:pipeline` | SX12 CLI pipeline system suite | **5/5 passed** (`7.28s`) | [`pa5-c2-pipeline.log`](file:///d:/GitHub/CS300-Fomous/tests/cypress/artifacts/pa5-c2-pipeline.log) |
| Mailpit live SMTP check (`pnpm dev` + `pnpm digest:run --date 2026-12-28 --force`) | End-to-end SMTP email digest delivery | **1 sent, 0 logged, 0 failed** | Subject `[Fomous Digest] 4 upcoming campus events`, received in Mailpit (`ID: 4dZTsHiM87zl1w5TCDxyqW`), `email_deliveries.status = 'sent'`, `provider_message_id = <35b842b3-83f8-dc38-cf96-15332f979e18@fomous.local>`. |
| `pnpm test:unit` | TypeScript unit tests (Vitest) | **137/137 passed** (22 files) | Includes new Daily / Weekly-Monday / Off / DRL-only tests |
| `pnpm db:test` | PostgreSQL migration & CRUD/schema tests | **31/31 passed** (5 files, incl. `schema.test.ts` on cleaned `0012`) | Verified green |
| `cd pipeline && .venv/Scripts/python -m pytest` | Python pipeline unit tests | **87/87 passed** (`1.21s`) | Verified green after removing unused keyword hooks |
| `pnpm lint` | ESLint | **0 errors**, 5 existing `<img>` warnings | Verified green |
| `pnpm exec tsc --noEmit` & `pnpm exec tsc -p tests/cypress/tsconfig.json --noEmit` | Full App & Cypress TypeScript checks | **0 errors** | Verified green |

> **Note:** PA5 Part C.3 (code coverage: statement, function/method, and branch coverage) is a separate measurement from C.2 functional coverage.
