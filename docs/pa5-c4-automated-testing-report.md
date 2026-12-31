# PA5 C.4 Automated testing report

Fomous · Verification on 30 December 2026 · Windows, Node.js 26.13.0, Python 3.15.2

| Requirement | Verified result |
| --- | --- |
| Automated unit tests | 546 passed (438 TypeScript and 108 Python) |
| Automated system tests | 200 passed (180 Cypress and 20 Python pipeline scenarios) |
| Functional coverage | **28 ÷ 28 = 100%** using the fixtures described below |
| Minimum scenario count | All 16 use cases and all 12 system extensions have at least five passing scenarios |
| Combined unit statement coverage | **80.14%** |
| Combined system statement coverage | **80.03%** |

The unit case names and results come from a Vitest JSON run and a pytest JUnit run of the same suites used for the unit coverage measurement. System case names and results come from the successful instrumented system run. The report lists each parameterized execution separately and counts a test once per feature it directly asserts.

## Testing agents and components

The team uses GPT-6.2 Sol and Gemini Neon to generate or extend unit cases during each feature's pull request or Jira task. Vitest and pytest run the checked-in scripts and report assertions automatically. The CI workflow runs both unit suites. The generation step is initiated during feature work, so the project has no unattended generate-run-report workflow for C.1.

| Agent or runner | Components and responsibilities | Command |
| --- | --- | --- |
| Vitest with React Testing Library and Vitest mocks | TypeScript API handlers and profile actions, student and administration UI, authorization and validation, database repositories and development seed, event and club management services, Google Calendar, subscriptions, feeds and notifications | `pnpm test:unit` |
| pytest with `unittest.mock`, monkeypatching, and test fixtures | Python retrieval adapters and HTTP, extraction and LLM validation, staging and SQLite import, and feed orchestration | `python -m pytest` from `pipeline/` |
| Cypress | Five browser suites covering event discovery and Calendar, account and profile, administration, and cross-role workflows. Next.js and PostgreSQL 15 run locally with synthetic accounts. | `pnpm test:e2e` |
| pytest pipeline system runner | Pipeline CLI entry points, retrieval, provider recovery, checkpoint scheduling, SQLite import and the staging viewer. Uses disposable PostgreSQL, temporary SQLite storage, and loopback providers. | `pnpm test:e2e:pipeline` |
| V8, Istanbul, and coverage.py | V8 for TypeScript unit tests, Istanbul for system browser, server and development seed, coverage.py for Python unit and system tests | `pnpm coverage:unit` and `pnpm coverage:system` |

`pnpm test:unit:all` runs both unit suites. [Test commands and prerequisites](../README.md) · [CI workflow](../.github/workflows/node.js.yml)

## Feature inventory and functional coverage

The inventory follows the Features sheet of the test-case workbook. `UC01`–`UC16` are application use cases and `SX01`–`SX12` extend the inventory to profile, administration, and pipeline workflows. The system case catalog gives the IDs for each scenario. Counts are non-additive because a scenario can exercise several features. [Test-case workbook](Artifacts/test-cases.xlsx)

**Functional coverage is 28 features with at least one passing automated system test ÷ 28 inventory features = 100%.** Every use case and system extension has at least five passing scenarios. The percentage covers exercised application behavior at the fixture boundaries. Auth0 tests cover handoffs, local sessions and access controls. Google Calendar and SMTP tests exercise protocol exchanges with loopback providers. Pipeline retrieval and model calls use local fixtures. Production provider consent, hosted delivery, and live source availability remain outside the measured run.

| Feature | Name | Routes or entry points | Actors | Passing system scenarios |
| --- | --- | --- | --- | ---: |
| UC01 | Browse Events in Card/Grid View | `/`, `/events`, `/api/events`, `/api/events/filters` | Visitor, Student | 10 |
| UC02 | Browse Events in Interactive Calendar View | `/events?view=calendar`, `/calendar`, `/api/events/calendar` | Visitor, Student | 12 |
| UC03 | Search Events by Keyword | `/events`, `/api/events`, `/api/events/calendar` | Visitor, Student | 6 |
| UC04 | Filter Events by Multi-Tags | `/events`, `/api/events`, `/api/events/filters`, `/api/events/calendar` | Visitor, Student | 6 |
| UC05 | Detect & Showcase Scheduling Conflicts | `/events?view=calendar`, `/events/[slug]`, `/api/events/conflicts`, `/api/events/calendar` | Student | 5 |
| UC06 | View Event Details | `/events/[slug]`, `/api/events/[id]` | Visitor, Student | 7 |
| UC07 | View Photo Gallery & Media | `/events/[slug]`, `/api/media/[id]`, `EventResourceCard.tsx` | Visitor, Student | 6 |
| UC08 | Follow External Resource Links | `/events/[slug]`, `/api/organizer/events/[id]/resources`, `/api/organizer/events/[id]/resources/[resourceId]` | Visitor, Organizer | 8 |
| UC09 | One-Click Sync to Google Calendar | `/events/[slug]`, `/api/events/register`, `/api/auth/google-calendar/connect`, `/api/auth/google-calendar/callback` | Visitor, Student | 12 |
| UC10 | Subscribe to Clubs & Campus Orgs | `/subscriptions`, `/events/[slug]`, `/api/subscriptions`, `/api/subscriptions/clubs`, `/api/subscriptions/clubs/[clubId]`, `/api/subscriptions/digest`, `/api/cron/email-digest` | Visitor, Student | 12 |
| UC11 | Subscribe to Specific Event Tags | `/subscriptions?tab=tags`, `/events/[slug]`, `/api/subscriptions/tags`, `/api/subscriptions/tags/[tagId]`, `/api/subscriptions/digest/preview` | Visitor, Student | 10 |
| UC12 | Manage User Authorization & Roles | `/admin`, `/api/admin/users`, `/api/admin/users/[id]`, `/api/admin/users/[id]/role`, `/api/admin/audit-logs` | Administrator | 8 |
| UC13 | Maintain Platform Tag Taxonomies | `/admin?tab=tags`, `/api/admin/tags`, `/api/admin/tags/[id]`, `pipeline/extraction/prompt.py` | Administrator | 8 |
| UC14 | Create & Draft Event Announcement | `/organizer/events/new`, `/api/organizer/events`, `/api/media/upload` | Club Organizer | 12 |
| UC15 | Update & Edit Event Details | `/organizer/events/[id]`, `/api/organizer/events/[id]` | Club Organizer | 9 |
| UC16 | Delete / Cancel Event Announcement | `/organizer/events/[id]`, `/api/organizer/events/[id]/cancel`, `/api/admin/events`, `/api/admin/events/[id]` | Club Organizer, Administrator | 11 |
| SX01 | Sign-in, account states and role access | `/`, `/auth/profile`, `/profile`, `/register`, `/account-suspended`, `/session-expired`, `middleware.ts` | Visitor, Student, Organizer, Admin | 9 |
| SX02 | Profile settings and avatar | `/profile`, `/api/profile/me`, `/api/profile/avatar` | Student, Organizer | 6 |
| SX03 | Registration and My Events | `/dashboard`, `/profile?tab=my-events`, `/api/events/register` | Visitor, Student | 10 |
| SX04 | Public clubs and alert preferences | `/clubs/[slug]`, `/api/clubs`, `/api/clubs/[slug]`, `/subscriptions` | Visitor, Student | 16 |
| SX05 | In-app notifications | `NotificationBell.tsx`, `/api/notifications`, `/api/notifications/[id]` | Student, Organizer | 9 |
| SX06 | Organizer club management | `/organizer`, `/organizer/clubs/[id]`, `/api/organizer/clubs`, `/api/organizer/clubs/[id]`, `.../members`, `.../member-candidates`, `.../notifications` | Club Organizer | 16 |
| SX07 | Organizer publication, registrants and resources | `/organizer/events/[id]`, `/api/organizer/events/[id]/publish`, `.../registrants`, `.../resources`, `.../resources/[resourceId]` | Club Organizer | 12 |
| SX08 | Admin club management | `/admin?tab=clubs`, `/api/admin/clubs`, `/api/admin/clubs/[id]`, `/api/admin/clubs/[id]/organizers`, `/api/admin/club-audit-logs` | Administrator | 10 |
| SX09 | Event moderation and audit | `/admin?tab=events`, `/admin?tab=audit-log`, `/api/admin/events`, `/api/admin/event-audit-logs` | Administrator | 7 |
| SX10 | Extracted feed review | `/admin?tab=feed-review`, `/admin/feed-review/[id]`, `/api/admin/feed/items`, `.../[id]`, `.../approve`, `.../reject`, `.../restore` | Administrator | 9 |
| SX11 | Feed operations and checkpoints | `/admin?tab=feed-review`, `/api/admin/feed/runs`, `.../[id]/cancel`, `/api/admin/feed/errors`, `/api/admin/feed/checkpoints`, `.../[id]` | Administrator | 8 |
| SX12 | Feed retrieval, extraction and import | `pipeline/run_feed.py`, `pipeline/retrieval/*`, `pipeline/extraction/*`, `pipeline/sync_sqlite.py` | Administrator, Pipeline Operator | 21 |

## Code coverage

The statement gate applies to combined TypeScript and Python counts independently in each suite. Function and branch coverage are reported separately. The system suite includes three statements above the 80% minimum at the measured denominator.

| Suite | Scope | Statements | Functions | Branches |
| --- | --- | ---: | ---: | ---: |
| Unit | TypeScript | 78.46% (8,009/10,208) | 69.68% (1,652/2,371) | 68.45% (6,557/9,579) |
| Unit | Python | 89.38% (1,658/1,855) | 97.37% (111/114) | 77.58% (436/562) |
| Unit | Combined | 80.14% (9,667/12,063) | 70.95% (1,763/2,485) | 68.96% (6,993/10,141) |
| System | TypeScript | 78.90% (8,017/10,161) | 76.77% (1,821/2,372) | 69.93% (6,699/9,579) |
| System | Python | 86.20% (1,599/1,855) | 94.74% (108/114) | 70.46% (396/562) |
| System | Combined | 80.03% (9,616/12,016) | 77.59% (1,929/2,486) | 69.96% (7,095/10,141) |

The exported coverage summaries are embedded at the end of this report. The full HTML views provide source-level details. [Unit TypeScript HTML](../coverage/unit/run-vbqTOr/typescript/index.html) · [Unit Python HTML](../coverage/unit/run-vbqTOr/python/html/index.html) · [System TypeScript HTML](../coverage/system/run-KDGjr2/typescript/index.html) · [System Python HTML](../coverage/system/run-KDGjr2/python/html/index.html)

TypeScript's largest remaining gaps are in event and club management and the organizer event form. Python gaps include faculty adapter paths and scheduler recovery. Edge middleware counts toward system coverage and reports zero hits because its counters run outside the captured browser and Node.js contexts. [Coverage methodology and gaps](pa5-c3-code-coverage.md)

## System test cases

The linked script heading applies to each case in its table. The result column records the observed execution outcome. The feature IDs refer to the inventory above.

### [tests/cypress/e2e/event-calendar/details.cy.ts](../tests/cypress/e2e/event-calendar/details.cy.ts)

| Test case | Features exercised | Result |
| --- | --- | --- |
| opens the real detail page and restores the filtered calendar on Back | UC02, UC06 | Passed |

### [tests/cypress/e2e/event-calendar/empty.cy.ts](../tests/cypress/e2e/event-calendar/empty.cy.ts)

| Test case | Features exercised | Result |
| --- | --- | --- |
| renders an empty calendar with working period navigation | UC02 | Passed |

### [tests/cypress/e2e/event-calendar/entry.cy.ts](../tests/cypress/e2e/event-calendar/entry.cy.ts)

| Test case | Features exercised | Result |
| --- | --- | --- |
| opens the current month from Feed and returns to Grid | UC02 | Passed |
| redirects legacy calendar links to the calendar view in Feed | UC02 | Passed |

### [tests/cypress/e2e/event-calendar/navigation.cy.ts](../tests/cypress/e2e/event-calendar/navigation.cy.ts)

| Test case | Features exercised | Result |
| --- | --- | --- |
| navigates across the year and restores month | UC02 | Passed |
| navigates across the year and restores week | UC02 | Passed |
| navigates across the year and restores day | UC02 | Passed |

### [tests/cypress/e2e/event-calendar/overlaps.cy.ts](../tests/cypress/e2e/event-calendar/overlaps.cy.ts)

| Test case | Features exercised | Result |
| --- | --- | --- |
| UC05-UI01 identifies overlapping events and the Month legend | UC05 | Passed |
| UC05-UI02/03 flags true intersections before filters and excludes events sharing an endpoint | UC05 | Passed |

### [tests/cypress/e2e/event-calendar/preview.cy.ts](../tests/cypress/e2e/event-calendar/preview.cy.ts)

| Test case | Features exercised | Result |
| --- | --- | --- |
| opens and dismisses the quick preview using hover | UC02 | Passed |
| opens and dismisses the quick preview using keyboard | UC02 | Passed |
| opens and dismisses the quick preview using touch | UC02 | Passed |

### [tests/cypress/e2e/event-calendar/registration.cy.ts](../tests/cypress/e2e/event-calendar/registration.cy.ts)

| Test case | Features exercised | Result |
| --- | --- | --- |
| requires sign-in for upcoming events and closes past or deadline-passed events | UC09, SX03 | Passed |
| registers a signed-in student and persists registration and cancellation | SX03 | Passed |

### [tests/cypress/e2e/event-calendar/retry.cy.ts](../tests/cypress/e2e/event-calendar/retry.cy.ts)

| Test case | Features exercised | Result |
| --- | --- | --- |
| retries the failed window without losing date, mode, or tags | UC02 | Passed |

### [tests/cypress/e2e/event-calendar/search.cy.ts](../tests/cypress/e2e/event-calendar/search.cy.ts)

| Test case | Features exercised | Result |
| --- | --- | --- |
| combines text and tags and restores matches when the search is cleared | UC03 | Passed |

### [tests/cypress/e2e/event-calendar/tags.cy.ts](../tests/cypress/e2e/event-calendar/tags.cy.ts)

| Test case | Features exercised | Result |
| --- | --- | --- |
| intersects tags and removes one pill | UC04 | Passed |
| clears all selected tags | UC04 | Passed |
| explains an empty tag intersection and recovers | UC04 | Passed |

### [tests/cypress/e2e/event-calendar/views.cy.ts](../tests/cypress/e2e/event-calendar/views.cy.ts)

| Test case | Features exercised | Result |
| --- | --- | --- |
| positions concurrent and overnight events on the week and day timelines | UC02, UC05 | Passed |

### [tests/cypress/e2e/event-grid/details-and-retry.cy.ts](../tests/cypress/e2e/event-grid/details-and-retry.cy.ts)

| Test case | Features exercised | Result |
| --- | --- | --- |
| opens event details, club events, resources, and navigates back | UC01, UC06, UC08 | Passed |
| shows an error alert when loading fails and recovers on Try again | UC01 | Passed |

### [tests/cypress/e2e/event-grid/feed.cy.ts](../tests/cypress/e2e/event-grid/feed.cy.ts)

| Test case | Features exercised | Result |
| --- | --- | --- |
| renders the default upcoming event grid, card metadata, and view switcher | UC01 | Passed |

### [tests/cypress/e2e/event-grid/filters.cy.ts](../tests/cypress/e2e/event-grid/filters.cy.ts)

| Test case | Features exercised | Result |
| --- | --- | --- |
| filters by tag, club, DRL toggle, date range, and keyword search | UC01, UC03, UC04 | Passed |
| initializes club filter from query parameters | UC01 | Passed |
| UC01-UI06 intersects DRL and club filters, then restores the feed | UC01 | Passed |

### [tests/cypress/e2e/event-grid/lifecycle.cy.ts](../tests/cypress/e2e/event-grid/lifecycle.cy.ts)

| Test case | Features exercised | Result |
| --- | --- | --- |
| switches between Upcoming, Happening Now, Past, and All statuses | UC01 | Passed |

### [tests/cypress/e2e/event-grid/sort-pagination.cy.ts](../tests/cypress/e2e/event-grid/sort-pagination.cy.ts)

| Test case | Features exercised | Result |
| --- | --- | --- |
| sorts upcoming events and paginates multi-page results | UC01 | Passed |

### [tests/cypress/e2e/profile/account.cy.ts](../tests/cypress/e2e/profile/account.cy.ts)

| Test case | Features exercised | Result |
| --- | --- | --- |
| returns unauthenticated visitors to Profile after sign-in | SX01 | Passed |
| opens from the navbar and saves the existing student's settings | SX02 | Passed |
| provisions a verified student | SX01 | Passed |
| shows a student the Forbidden page for privileged dashboards | SX01 | Passed |
| acknowledges an organizer and keeps Admin restricted | SX01 | Passed |
| binds a pre-seeded administrator and acknowledges both dashboard permissions | SX01 | Passed |
| previews, validates and stores an avatar on mobile | SX02 | Passed |
| displays the organizer's own connection and avatar state | SX02 | Passed |
| prevents profile access for unverified | SX01 | Passed |
| prevents profile access for conflict | SX01 | Passed |
| redirects suspended accounts through /auth/logout to /account-suspended and blocks APIs | SX01 | Passed |
| shows a light loading screen on the way to Feed | SX02 | Passed |
| keeps the embedded calendar loading state readable in dark mode | SX02 | Passed |

### [tests/cypress/e2e/admin/dashboard.cy.ts](../tests/cypress/e2e/admin/dashboard.cy.ts)

| Test case | Features exercised | Result |
| --- | --- | --- |
| recovers the user directory and audit history after service failures using keyboard navigation | UC12 | Passed |
| supports desktop and mobile layouts, filtering, pagination, and keyboard-accessible editing | UC12 | Passed |
| changes a user's role, preserves filters, and records the audit entry | UC12 | Passed |
| prevents the remaining administrator from demoting themselves | UC12 | Passed |
| suspends and reactivates an account with second-session revocation and fresh-login recovery | UC12, SX01 | Passed |

### [tests/cypress/e2e/system/club-workspaces.cy.ts](../tests/cypress/e2e/system/club-workspaces.cy.ts)

| Test case | Features exercised | Result |
| --- | --- | --- |
| saves a club profile and shows the updated information on the public page | SX04, SX06 | Passed |
| adds, edits and removes a student through the roster dialogs | SX06 | Passed |
| handles concurrent roster additions and removals without duplicating a membership | SX06 | Passed |
| rejects an insecure club website and saves the corrected profile | SX06 | Passed |
| filters the roster and downloads matching members as CSV | SX06 | Passed |
| reports an invalid logo and saves a replacement through the club profile | SX06 | Passed |
| sends a member announcement through SMTP and records the delivery in history | SX05, SX06 | Passed |
| records a rejected SMTP recipient without losing the other deliveries | SX06 | Passed |
| uses event registrants as the only announcement audience and excludes followers | SX05, SX06 | Passed |
| creates and edits a club from the admin directory | SX04, SX08 | Passed |
| promotes an existing member to organizer only when the admin enables promotion | UC12, SX08 | Passed |
| requires a reason to suspend a club and restores its visibility on reactivation | SX04, SX08 | Passed |
| proposes a club from My Clubs and keeps it private until admin approval | UC14, SX04, SX06, SX08 | Passed |
| rejects a pending proposal and shows the organizer the recorded reason | SX04, SX05, SX06, SX08 | Passed |
| filters My Events and deletes a draft from the dashboard confirmation | UC16 | Passed |
| publishes and cancels an event through My Events and records the reason | UC16, SX07, SX09 | Passed |

### [tests/cypress/e2e/system/clubs.cy.ts](../tests/cypress/e2e/system/clubs.cy.ts)

| Test case | Features exercised | Result |
| --- | --- | --- |
| SX06-01 / UC12-UI06 / SX08-01 approves one club proposal and rejects another with an audit reason | UC12, SX06, SX08 | Passed |
| SX06-02 updates the organizer's assigned club profile on the public page | SX06 | Passed |
| SX06-03/04 adds, edits and removes a member while rejecting duplicates | SX06 | Passed |
| SX08-02 assigns and removes a second organizer for a club | SX08 | Passed |
| SX04-02 / SX06-04 / SX08-03 hides a suspended club and blocks roster writes until reactivation | SX04, SX06, SX08 | Passed |
| SX08-04 rejects a duplicate active club slug | SX08 | Passed |
| SX09-01 filters event moderation results by publication state | SX09 | Passed |
| SX08-01 / UC12-UI01 denies non-admin access to admin club and user APIs | UC12, SX08 | Passed |

### [tests/cypress/e2e/system/discovery.cy.ts](../tests/cypress/e2e/system/discovery.cy.ts)

| Test case | Features exercised | Result |
| --- | --- | --- |
| loads the signed-in profile menu and opens My Events from the feed | SX02, SX03 | Passed |
| UC01-UI05 renders the category fallback for a missing card banner | UC01 | Passed |
| UC03-UI01 searches matching event titles | UC03 | Passed |
| UC03-UI02 searches matching organizing clubs and venues | UC03 | Passed |
| UC03-UI06 sanitizes SQL-like and script search input without crashing | UC03 | Passed |
| UC01-UI04 / UC03-UI03/04/06 handles an unmatched punctuation query and clears it | UC01, UC03 | Passed |
| UC04-UI01/03 applies a calendar tag, shows a removable pill and clears it | UC04 | Passed |
| UC04-UI06 preserves selected tag and DRL filters when switching from Grid to Calendar | UC04 | Passed |
| UC05-UI05 displays a schedule conflict alert on Event Details for an overlapping registered event | UC05 | Passed |
| UC05-UI03 validates overlap API boundaries for intersecting, disjoint, unscheduled, and invalid ranges | UC05 | Passed |
| UC06-UI01/02 provides event details and a Google Calendar template link | UC06, UC09 | Passed |
| UC06-UI04 shows the event-not-found view with a link back to the feed | UC06 | Passed |
| UC06-UI03 / SX04-01 opens the organizer club and hides its draft | UC06, SX04 | Passed |
| SX04-02 keeps an unknown club out of the public directory | SX04 | Passed |
| UC07-UI01 renders recap, slides, and gallery thumbnails on an archived event | UC07 | Passed |
| UC07-UI02 opens a high-resolution photo in the lightbox viewer | UC07 | Passed |
| UC07-UI03 cycles gallery photos with Next/Previous buttons and arrow keys | UC07 | Passed |
| UC07-UI04 closes the lightbox via Escape and Close while keeping details open | UC07 | Passed |
| UC07-UI05 hides gallery controls when an event has no photos | UC07 | Passed |
| UC07-UI06 shows a fallback with Retry when a gallery photo fails and recovers | UC07 | Passed |
| UC08-UI01/02/03/05 renders independent HTTPS resources with safe tab attributes | UC08 | Passed |
| UC09-UI05 / SX03-03 omits the Google export for an unscheduled event | UC06, UC09, SX03 | Passed |

### [tests/cypress/e2e/system/event-management.cy.ts](../tests/cypress/e2e/system/event-management.cy.ts)

| Test case | Features exercised | Result |
| --- | --- | --- |
| UC14-UI01 previews and saves a scheduled draft without publishing it | UC14 | Passed |
| UC14-UI02 saves a draft with only a title in its assigned club | UC14 | Passed |
| keeps a draft while cancelling navigation to another section, then discards it | UC14 | Passed |
| shows the server rejection for a corrupt banner and still saves without the asset | UC14 | Passed |
| keeps an organizer draft editable after temporary banner upload and save failures | UC14 | Passed |
| recovers a staged PDF upload and attaches the file when saving the draft | UC08, UC14, SX07 | Passed |
| publishes an online event with staged resources and leaves removed resources out | UC08, UC14, SX07 | Passed |
| publishes a hybrid event after correcting the deadline, capacity, and registration link | UC06, UC14, SX07 | Passed |
| reloads a concurrent edit, reapplies one field and preserves the other organizer's change | UC15 | Passed |
| cancels an event from admin moderation and verifies the recorded reason in the audit tab | UC16, SX09 | Passed |
| recovers the admin moderation list and permanently removes a duplicate draft | UC16, SX09 | Passed |
| UC14-UI03 rejects a reversed schedule, late deadline and malformed URL | UC14 | Passed |
| UC14-UI04 rejects unsupported and oversized banner files | UC14 | Passed |
| UC14-UI05 discards a dirty create form only after confirmation | UC14 | Passed |
| UC15-UI01 persists a draft edit and reflects it in the organizer view | UC15 | Passed |
| saves edits before publishing and keeps the updated draft version when publication fails | UC15, SX07 | Passed |
| locks an archived event schedule and still allows an organizer to update its recap | UC15 | Passed |
| UC15-UI05 discards unsaved edits on cancel without modifying the saved event | UC15 | Passed |
| UC15-UI03 records an update notification when a published event's venue changes | UC15, SX05 | Passed |
| UC15-UI02 updates the lifecycle when a published event becomes current | UC15 | Passed |
| UC15-UI04 rejects a stale update from a second organizer of the same club | UC15 | Passed |
| UC16-UI02 preserves a published event when cancellation is declined | UC16 | Passed |
| retains the deletion note after a failed request and removes the published event on retry | UC16, SX09 | Passed |
| UC16-UI01 cancels an event announcement with confirmation and notifies registrants | UC16, SX05 | Passed |
| UC16-UI05 denies a student and unrelated organizer from cancelling or deleting an event | UC16 | Passed |
| UC16-UI03 requires an admin moderation reason before deleting an event | UC16, SX09 | Passed |
| UC16-UI04 / SX09-02 records the admin moderation reason and alerts the organizer | UC16, SX05, SX09 | Passed |
| SX07-01 publishes a complete draft to the student feed | SX07 | Passed |
| SX07-02 rejects publishing an incomplete draft | SX07 | Passed |
| SX07-03 limits the organizer's registrant list to its event | SX07 | Passed |
| downloads a filtered event registrant CSV and rejects exports by other organizers | SX07 | Passed |
| UC08-UI04 blocks malformed, javascript, and non-HTTPS resource URLs | UC08 | Passed |
| SX07-04 adds, edits inline, reloads, and removes an event resource | UC08, SX07 | Passed |
| SX07-05 rejects a duplicate event resource with the same type and URL | UC08, SX07 | Passed |
| uploads a PDF from the resource manager and deletes the associated asset when removing the resource | UC08, SX07 | Passed |

### [tests/cypress/e2e/system/feed-review.cy.ts](../tests/cypress/e2e/system/feed-review.cy.ts)

| Test case | Features exercised | Result |
| --- | --- | --- |
| SX11-03 rejects a concurrent feed run request for an active source | SX11 | Passed |
| SX11-04 cancels an active feed run record with administrator reason | SX11 | Passed |
| SX10-01 filters the queue by source and status and opens the original source | SX10 | Passed |
| SX10-02 saves workbench edits without publishing the extracted event | SX10 | Passed |
| checks feed preview validation and persists corrected attendance details | SX10 | Passed |
| preserves unsaved workbench edits after a failed save or cancelled navigation | SX10 | Passed |
| SX10-03 approves a pending extraction and publishes exactly one public event | SX10 | Passed |
| repairs an incomplete extraction and approves only a private draft | SX10 | Passed |
| maps extracted keywords to the active taxonomy and reuses original source metadata | UC13, SX10 | Passed |
| SX10-04 disapproves with a review note and restores without publishing | SX10 | Passed |
| SX10-05 shows the matching published event as a possible duplicate | SX10 | Passed |
| SX11-01 reads the failed run, its recorded error and checkpoint settings | SX11 | Passed |
| SX11-02 creates, changes and deletes a checkpoint and rejects duplicate times | SX11 | Passed |
| rejects invalid pipeline commands and prevents updates to a deleted checkpoint | SX11 | Passed |
| shows failed run details and lets administrators pause and resume a daily checkpoint | SX11 | Passed |
| starts a retrieval process from the admin queue and shows its successful completion | SX11, SX12 | Passed |

### [tests/cypress/e2e/system/registration.cy.ts](../tests/cypress/e2e/system/registration.cy.ts)

| Test case | Features exercised | Result |
| --- | --- | --- |
| SX03-04 separates current and past registrations in My Events | SX03 | Passed |
| preserves cancelled and removed registrations in My Events with the correct status | SX03 | Passed |
| UC09-UI06 prompts a guest without submitting registration or sync | UC09 | Passed |
| UC09-UI02 opens the OAuth handoff with the event and return path | UC09 | Passed |
| connects Calendar, refreshes credentials, deduplicates sync, and propagates venue changes and cancellation | UC09, UC15, UC16, SX03 | Passed |
| keeps an event registration when the Calendar provider rejects the token | UC09, SX03 | Passed |
| UC09-UI01/03 handles a simulated sync failure and retry | UC09 | Passed |
| UC09-UI01/03 handles a simulated sync failure and continue without calendar | UC09 | Passed |
| UC09-UI04 blocks registration and calendar sync if an open event has ended | UC09 | Passed |
| UC09-UI05 registers an unscheduled event without offering sync | UC09, SX03 | Passed |
| keeps registration open for retry after a failed save | UC09, SX03 | Passed |

### [tests/cypress/e2e/system/subscriptions.cy.ts](../tests/cypress/e2e/system/subscriptions.cy.ts)

| Test case | Features exercised | Result |
| --- | --- | --- |
| UC10-UI01/02 / SX04-03 persists follow, email alerts and confirmed unfollow | UC10, SX04 | Passed |
| UC10-UI03 narrows the club directory by its search input | UC10 | Passed |
| only returns followed clubs in the personalized directory response | UC10, SX04 | Passed |
| completes pending club and tag subscriptions after sign-in and clears the return parameters | UC10, UC11, SX04 | Passed |
| filters followed clubs and restores a tag alert preference after a rejected change | UC10, UC11, SX04 | Passed |
| keeps digest edits after a save error and retries a failed digest preview | UC10, UC11 | Passed |
| dispatches a tag-only digest once per date and bypasses students who opted out | UC11 | Passed |
| restores the saved alert preference after a failed update and retries unfollowing | UC10, SX04 | Passed |
| UC10-UI04 enforces weekly Monday-only digest scheduling and DRL-only preference | UC10 | Passed |
| UC11-UI05 reflects followed tags and DRL filter in the email digest preview modal | UC11 | Passed |
| UC10-UI01 / SX04-03 follows and unfollows a club directly from Event Details | UC10, SX04 | Passed |
| persists email alerts and unfollowing through the public club profile | UC10, SX04 | Passed |
| UC10-UI05 preserves the requested club at the Auth0 handoff | UC10 | Passed |
| UC11-UI01/02/05 / SX04-04 persists tag follow state and independent email settings | UC11, SX04 | Passed |
| UC11-UI03 follows a tag directly from a student event detail | UC11 | Passed |
| UC11-UI04 preserves the requested tag at the Auth0 handoff | UC11 | Passed |
| UC11-UI01 / SX05-03 delivers one in-app event alert to a follower | UC11, SX05 | Passed |
| UC10-UI01 / SX05-03 delivers one in-app notification to a club follower on publish | UC10, SX05 | Passed |
| SX05-01/02 / SX06-05 delivers a club announcement and persists read actions | SX05, SX06 | Passed |

### [tests/cypress/e2e/system/tags.cy.ts](../tests/cypress/e2e/system/tags.cy.ts)

| Test case | Features exercised | Result |
| --- | --- | --- |
| UC13-UI01 creates a custom taxonomy tag with live preview and exposes it in discovery | UC13 | Passed |
| UC13-UI02 prevents creating a duplicate taxonomy tag name case-insensitively | UC13 | Passed |
| UC13-UI03 renames an editable tag and propagates the new name across events | UC13 | Passed |
| UC13-UI04 warns with usage counts and deactivates an in-use tag from active discovery | UC11, UC13 | Passed |
| recovers the taxonomy list, corrects an invalid color, and permanently deletes an unused tag | UC13 | Passed |
| UC13-UI05 protects the fixed system tag DRL from renaming, recoloring, editing, and deletion | UC13 | Passed |
| UC13-UI06 reactivates a deactivated tag into discovery and denies non-admin access | UC13 | Passed |

### [tests/pipeline-system/test_feed_system.py](../tests/pipeline-system/test_feed_system.py)

| Test case | Features exercised | Result |
| --- | --- | --- |
| test_due_checkpoint_claims_and_processes_one_run_across_two_polls | SX12, SX11 | Passed |
| test_retries_extraction_after_quota_exhaustion_without_fetching_post_again | SX12 | Passed |
| test_sx12_01_retrieve_extract_and_persist_pending_event | SX12 | Passed |
| test_sx12_02_non_event_and_idempotent_rerun | SX12 | Passed |
| test_sx12_03_records_fetch_and_malformed_errors_while_processing_sibling | SX12 | Passed |
| test_sx12_04_offline_sqlite_import_persists_and_is_idempotent | SX12 | Passed |
| test_sx12_05_split_retrieve_and_extract_runs_record_independently | SX12 | Passed |
| test_staging_dashboard_displays_a_retrieved_and_extracted_post | SX12 | Passed |
| test_wordpress_source_merges_duplicate_posts_with_their_newest_content | SX12 | Passed |
| test_retrieval_respects_robots_and_recovers_from_a_transient_source_error | SX12 | Passed |
| test_faculty_retrieval_preserves_links_and_recent_published_dates_over_https[math] | SX12 | Passed |
| test_faculty_retrieval_preserves_links_and_recent_published_dates_over_https[phys] | SX12 | Passed |
| test_mst_retrieval_keeps_form_state_and_fetches_the_second_listing_page | SX12 | Passed |
| test_geology_retrieval_loads_only_ids_confirmed_by_the_faculty_listing | SX12 | Passed |
| test_local_extraction_recovers_from_a_provider_retry_and_saves_the_event | SX12 | Passed |
| test_sqlite_import_records_completed_and_failed_runs | SX12 | Passed |
| test_standalone_extraction_previews_a_sqlite_record_without_saving_it | SX12 | Passed |
| test_wordpress_repeated_page_is_logged_and_retrieval_recovers | SX12 | Passed |
| test_offline_wordpress_retrieval_parses_saved_html_and_rejects_navigation_pages | SX12 | Passed |
| test_staging_dashboard_distinguishes_current_and_old_classifier_results | SX12 | Passed |

## Unit test cases

The linked script heading applies to every case in its table.

### TypeScript unit tests

#### [src/app/api/admin/__tests__/admin-club-routes.unit.test.ts](../src/app/api/admin/__tests__/admin-club-routes.unit.test.ts)

| Test case | Result |
| --- | --- |
| administrative club routes passes directory filters and clamps the result limit | Passed |
| administrative club routes rejects invalid directory query ?status=removed | Passed |
| administrative club routes rejects invalid directory query ?page=0 | Passed |
| administrative club routes rejects invalid directory query ?limit=invalid | Passed |
| administrative club routes creates a pending club, forwards valid organizers and preserves the session timestamp | Passed |
| administrative club routes separates profile edits from governance changes and returns delivery results | Passed |
| administrative club routes assigns an organizer and accepts removal identifiers in the query or JSON body | Passed |
| administrative club routes rejects invalid identifiers, unsupported actions and malformed mutation payloads | Passed |
| administrative club routes returns permissions and validation failures with stable HTTP status and field messages | Passed |
| administrative club routes returns an authorization failure before processing requests | Passed |

#### [src/app/api/admin/__tests__/admin-clubs-routes.unit.test.ts](../src/app/api/admin/__tests__/admin-clubs-routes.unit.test.ts)

| Test case | Result |
| --- | --- |
| Admin Club Governance API routes enforces platform_admin RBAC on admin club routes | Passed |
| Admin Club Governance API routes creates a club and moderates pending/verified/suspended transitions | Passed |
| Admin Club Governance API routes assigns an organizer to a club | Passed |
| Admin Club Governance API routes enforces RBAC and query validation on club & event audit log routes | Passed |

#### [src/app/api/admin/__tests__/admin-feed-routes.unit.test.ts](../src/app/api/admin/__tests__/admin-feed-routes.unit.test.ts)

| Test case | Result |
| --- | --- |
| administrative feed routes lists and creates checkpoints and passes an exact schedule update to the service | Passed |
| administrative feed routes paginates feed errors using a bounded page size and sensible defaults | Passed |
| administrative feed routes cancels a queued run and records a rejection reason before restoring a review candidate | Passed |
| administrative feed routes rejects malformed checkpoint payloads and identifiers before performing mutations | Passed |
| administrative feed routes maps missing items, invalid schedules, and run conflicts to their API responses | Passed |
| administrative feed routes refuses anonymous reads and mutations | Passed |

#### [src/app/api/admin/__tests__/admin-routes.unit.test.ts](../src/app/api/admin/__tests__/admin-routes.unit.test.ts)

| Test case | Result |
| --- | --- |
| GET /api/admin/users enforces 401 and 403 authorization with private no-store headers | Passed |
| GET /api/admin/users validates query params and forwards search, filters, sorting, and pagination | Passed |
| PATCH /api/admin/users/[id] enforces 401 and 403 | Passed |
| PATCH /api/admin/users/[id] rejects invalid UUID, empty payloads, unknown fields, invalid types, and oversized reasons | Passed |
| PATCH /api/admin/users/[id] maps self-modification, no-op, missing user, last-admin 409, and success | Passed |
| GET /api/admin/audit-logs enforces 401/403, validates action, and returns paginated logs | Passed |

#### [src/app/api/admin/__tests__/admin-tag-routes.unit.test.ts](../src/app/api/admin/__tests__/admin-tag-routes.unit.test.ts)

| Test case | Result |
| --- | --- |
| admin taxonomy routes lists, creates, and updates taxonomy entries with private cache headers | Passed |
| admin taxonomy routes uses the correct notice when a tag is deleted | Passed |
| admin taxonomy routes uses the correct notice when a tag is deactivated | Passed |
| admin taxonomy routes rejects invalid identifiers and malformed mutation payloads before calling the service | Passed |
| admin taxonomy routes preserves taxonomy conflict codes and refuses changes to a protected system tag | Passed |
| admin taxonomy routes returns authorization failures before accepting listing or mutation requests | Passed |

#### [src/app/api/auth/google-calendar/google-calendar-routes.unit.test.ts](../src/app/api/auth/google-calendar/google-calendar-routes.unit.test.ts)

| Test case | Result |
| --- | --- |
| Google Calendar connection routes preserves the event and return path when Google consent is declined | Passed |
| Google Calendar connection routes exchanges a code and saves the provider account before redirecting the user | Passed |
| Google Calendar connection routes retains the existing refresh token when Google omits it on reconnection | Passed |
| Google Calendar connection routes returns to the event if the provider rejects the token request | Passed |
| Google Calendar connection routes sends guests to sign in and gives forbidden accounts a 403 response | Passed |

#### [src/app/api/cron/email-digest/route.unit.test.ts](../src/app/api/cron/email-digest/route.unit.test.ts)

| Test case | Result |
| --- | --- |
| runs a forced digest at the requested Vietnam calendar date and closes the connection | Passed |
| rejects invalid digest date 30-12-2026 before processing | Passed |
| rejects invalid digest date 2026-13-01 before processing | Passed |
| returns the digest failure and closes the database even when delivery fails | Passed |

#### [src/app/api/events/conflicts/conflicts-routes.unit.test.ts](../src/app/api/events/conflicts/conflicts-routes.unit.test.ts)

| Test case | Result |
| --- | --- |
| public event conflicts API rejects incomplete or invalid time ranges | Passed |
| public event conflicts API rejects incomplete or invalid time ranges | Passed |
| public event conflicts API rejects incomplete or invalid time ranges | Passed |
| public event conflicts API rejects incomplete or invalid time ranges | Passed |
| public event conflicts API excludes the reference event from its own conflict results | Passed |
| public event conflicts API accepts an explicit exclusion by UUID or public slug with a provided time range | Passed |
| public event conflicts API returns 404 for an unknown event and an empty list for an event with no dates | Passed |

#### [src/app/api/events/public-routes.unit.test.ts](../src/app/api/events/public-routes.unit.test.ts)

| Test case | Result |
| --- | --- |
| public event routes lists filtered events and provides an OPTIONS response for public clients | Passed |
| public event routes rejects an invalid filter before contacting the event service | Passed |
| public event routes returns a stable response for PlatformUnAvailableError: Platform unavailable | Passed |
| public event routes returns a stable response for DatabaseUnAccessibleError: Database unaccessible | Passed |
| public event routes returns a stable response for Error: lookup failed | Passed |
| public event routes looks up an event by its trimmed slug and distinguishes a missing identifier from an unknown event | Passed |
| public event routes distinguishes detail lookup failures with DatabaseUnAccessibleError: Database unaccessible | Passed |
| public event routes distinguishes detail lookup failures with Error: lookup failed | Passed |
| public event routes uses the local-day calendar window and handles invalid parameters and database errors | Passed |

#### [src/app/api/events/register/__tests__/route.unit.test.ts](../src/app/api/events/register/__tests__/route.unit.test.ts)

| Test case | Result |
| --- | --- |
| /api/events/register creates a provider entry with the requested reminder and stores the returned identifier | Passed |
| /api/events/register retains the local registration and updates an existing failed link on retry | Passed |
| /api/events/register returns validation failures for missing or unknown events without changing registrations | Passed |
| /api/events/register POST returns 401 when unauthenticated | Passed |
| /api/events/register POST registers without sync (slug lookup, no UUID query) | Passed |
| /api/events/register POST returns NOT_LINKED when sync requested but no Google connection | Passed |
| /api/events/register POST saves registration without contacting Google when the schedule is missing | Passed |
| /api/events/register POST does not create duplicate Google event when already synced | Passed |
| /api/events/register POST rejects registration and sync for an ended event | Passed |
| /api/events/register DELETE cancels registration by slug | Passed |

#### [src/app/api/media/media-routes.unit.test.ts](../src/app/api/media/media-routes.unit.test.ts)

| Test case | Result |
| --- | --- |
| media upload route normalizes an image to WebP and associates it with a managed event | Passed |
| media upload route keeps a staged PDF byte-for-byte | Passed |
| media upload route rejects not multipart without creating media | Passed |
| media upload route rejects unknown purpose without creating media | Passed |
| media upload route rejects missing file without creating media | Passed |
| media upload route rejects invalid identifier without creating media | Passed |
| media upload route rejects unsupported file type without creating media | Passed |
| media upload route rejects malformed PNG without creating media | Passed |
| media upload route rejects malformed PDF without creating media | Passed |
| media upload route reports a persistence failure and does not return an asset URL | Passed |
| media read route serves media linked to a published event with public cache headers | Passed |
| media read route serves media linked to a cancelled event with public cache headers | Passed |
| media read route permits the owning organizer to view draft media with private cache headers | Passed |
| media read route requires a signed-in viewer with draft access | Passed |

#### [src/app/api/notifications/__tests__/notifications-routes.unit.test.ts](../src/app/api/notifications/__tests__/notifications-routes.unit.test.ts)

| Test case | Result |
| --- | --- |
| Notifications API routes requires authentication for listing and marking notifications | Passed |
| Notifications API routes lists notifications with unreadCount and clamps limit to [1, 50] | Passed |
| Notifications API routes marks all notifications read and validates single notification read transitions | Passed |

#### [src/app/api/organizer/__tests__/organizer-clubs-routes.unit.test.ts](../src/app/api/organizer/__tests__/organizer-clubs-routes.unit.test.ts)

| Test case | Result |
| --- | --- |
| Organizer Club, Roster & Notification API routes blocks students and guests from organizer club routes | Passed |
| Organizer Club, Roster & Notification API routes proposes a pending club and manages student roster + CSV export | Passed |
| Organizer Club, Roster & Notification API routes dispatches manual club notifications and returns 409 when club is suspended | Passed |
| Organizer Club, Roster & Notification API routes handles club detail/update, member updates/candidate search, and notification preview/history | Passed |

#### [src/app/api/organizer/events/__tests__/organizer-events-routes.unit.test.ts](../src/app/api/organizer/events/__tests__/organizer-events-routes.unit.test.ts)

| Test case | Result |
| --- | --- |
| Organizer resource routes lists, creates, updates, and deletes resources through the organizer routes | Passed |
| Organizer resource routes requires an organizer and a valid event identifier for GET | Passed |
| Organizer resource routes requires an organizer and a valid event identifier for POST | Passed |
| Organizer resource routes requires an organizer and a valid event identifier for PATCH | Passed |
| Organizer resource routes requires an organizer and a valid event identifier for DELETE | Passed |
| Organizer resource routes reports invalid JSON, duplicate resources and organizer access failures | Passed |
| Organizer & Admin Event API authorization and flows blocks unauthenticated and student users on organizer endpoints | Passed |
| Organizer & Admin Event API authorization and flows creates an event and maps validation field errors to 400 | Passed |
| Organizer & Admin Event API authorization and flows returns 409 EVENT_CONCURRENT_EDIT with latestEvent on optimistic lock mismatch | Passed |
| Organizer & Admin Event API authorization and flows exports registrants CSV with attachment header | Passed |
| Organizer & Admin Event API authorization and flows supports organizer cancel & delete, and enforces mandatory reason for admin moderation | Passed |
| Organizer & Admin Event API authorization and flows publishes draft events (UC 3.6.3) and maps invalid UUIDs, validation failures, and state errors | Passed |

#### [src/app/api/profile/me/__tests__/route.unit.test.ts](../src/app/api/profile/me/__tests__/route.unit.test.ts)

| Test case | Result |
| --- | --- |
| GET /api/profile/me returns 401 for unauthenticated visitors | Passed |
| GET /api/profile/me returns 403 for suspended sessions | Passed |
| GET /api/profile/me returns compact profile summary for active users | Passed |

#### [src/app/api/subscriptions/__tests__/digest-routes.unit.test.ts](../src/app/api/subscriptions/__tests__/digest-routes.unit.test.ts)

| Test case | Result |
| --- | --- |
| digest preference and preview routes loads the signed-in user's preferences and saves a partial preference patch | Passed |
| digest preference and preview routes returns the digest preview and keeps the message private | Passed |
| digest preference and preview routes rejects malformed payloads and preserves preference validation errors | Passed |
| digest preference and preview routes reports an unavailable preview without exposing internal errors | Passed |
| digest preference and preview routes requires authentication for each preference and preview route | Passed |

#### [src/app/api/subscriptions/__tests__/subscriptions-routes.unit.test.ts](../src/app/api/subscriptions/__tests__/subscriptions-routes.unit.test.ts)

| Test case | Result |
| --- | --- |
| club and subscription API routes serves public GET /api/clubs and GET /api/clubs/[slug] | Passed |
| club and subscription API routes rejects unauthenticated requests across all subscription endpoints | Passed |
| club and subscription API routes validates payloads and rejects unverified clubs or inactive tags | Passed |
| club and subscription API routes supports club subscribe, notifyEmail PATCH, and unsubscribe DELETE | Passed |
| club and subscription API routes supports tag follow, notifyEmail PATCH, and unfollow DELETE | Passed |

#### [src/app/profile/profile-actions.unit.test.ts](../src/app/profile/profile-actions.unit.test.ts)

| Test case | Result |
| --- | --- |
| saveProfile returns the appropriate message for a guest session | Passed |
| saveProfile returns the appropriate message for a suspended session | Passed |
| saveProfile returns the appropriate message for a revoked session | Passed |
| saveProfile returns the appropriate message for a denied session | Passed |
| saveProfile reports field errors before attempting to decode an uploaded image | Passed |
| saveProfile rejects a bad text/plain avatar | Passed |
| saveProfile rejects a bad image/png avatar | Passed |
| saveProfile omits an unsubmitted legacy faculty, and accepts an explicit new faculty with a normalized avatar | Passed |
| saveProfile reports an unsuccessful write without revalidating the profile | Passed |

#### [src/components/__tests__/account-navigation-and-events.unit.test.tsx](../src/components/__tests__/account-navigation-and-events.unit.test.tsx)

| Test case | Result |
| --- | --- |
| TopNavbar retries a failed account summary and refreshes the avatar cache after a profile save | Passed |
| TopNavbar keeps controlled search in the current view and uses feed navigation for standalone search | Passed |
| MyEventsView retries calendar sync without removing the registration | Passed |
| MyEventsView keeps an item when cancellation fails and removes it on retry | Passed |

#### [src/components/__tests__/admin-dashboard.unit.test.tsx](../src/components/__tests__/admin-dashboard.unit.test.tsx)

| Test case | Result |
| --- | --- |
| AdminDashboard retries a failed filtered directory request and resets paging when a filter changes | Passed |
| AdminDashboard requires confirmation before suspending a user and refreshes the directory after saving | Passed |
| AdminDashboard renders the users audit records from the correct endpoint | Passed |
| AdminDashboard renders the clubs audit records from the correct endpoint | Passed |
| AdminDashboard renders the events audit records from the correct endpoint | Passed |
| AdminDashboard preserves the edited values when the authorization service rejects a role change | Passed |
| AdminDashboard retries a failed audit query, switches the audit category, and clears incompatible filters | Passed |
| AdminDashboard wraps keyboard focus from the first admin tab to the last | Passed |

#### [src/components/__tests__/admin-event-moderation.unit.test.tsx](../src/components/__tests__/admin-event-moderation.unit.test.tsx)

| Test case | Result |
| --- | --- |
| AdminEventModeration recovers from a load failure and sends filters with the page reset | Passed |
| AdminEventModeration requires a reason to Cancel, and preserves it when the server rejects the request | Passed |
| AdminEventModeration requires a reason to Delete, and preserves it when the server rejects the request | Passed |

#### [src/components/__tests__/admin-feed-queue.unit.test.tsx](../src/components/__tests__/admin-feed-queue.unit.test.tsx)

| Test case | Result |
| --- | --- |
| AdminFeedReviewQueue preserves filter and search context in the review link | Passed |
| AdminFeedReviewQueue disables new runs while active and refreshes history after cancellation | Passed |
| AdminFeedReviewQueue adds, pauses, and removes a checkpoint, then displays the fetch error details | Passed |
| AdminFeedReviewQueue starts the selected pipeline mode and reports an unavailable SQLite import | Passed |
| AdminFeedReviewQueue recovers from a failed queue request and resets pagination when the review bucket changes | Passed |

#### [src/components/__tests__/calendar.unit.test.tsx](../src/components/__tests__/calendar.unit.test.tsx)

| Test case | Result |
| --- | --- |
| EventCalendar retries the requested day, shows overlap markers, and navigates to the next week | Passed |
| EventCalendar intersects taxonomy filters and preserves only a registered event after clearing a tag | Passed |
| EventCalendar keeps a registration after cancellation fails and removes it on retry | Passed |

#### [src/components/__tests__/club-profile.unit.test.tsx](../src/components/__tests__/club-profile.unit.test.tsx)

| Test case | Result |
| --- | --- |
| ClubProfileView opens the current event list by default and switches to upcoming and past empty states | Passed |
| ClubProfileView follows after retrying and rolls back email preferences on update failure | Passed |
| ClubProfileView completes a pending follow after sign-in and requires confirmation to remove it | Passed |

#### [src/components/__tests__/club-workspaces.unit.test.tsx](../src/components/__tests__/club-workspaces.unit.test.tsx)

| Test case | Result |
| --- | --- |
| OrganizerClubManageView saves a profile after displaying the server's field validation error | Passed |
| OrganizerClubManageView finds an eligible student, adds and updates their roster entry, and confirms removal | Passed |
| OrganizerClubManageView previews a club announcement and sends it without an event audience when no event is selected | Passed |
| OrganizerClubManageView previews registrants for a linked event and preserves the message when sending fails | Passed |
| OrganizerClubManageView resets the roster page when role or search changes and links to a filtered CSV | Passed |
| OrganizerClubManageView keeps roster dialogs open and preserves edits after a stale membership is rejected | Passed |
| OrganizerClubManageView shows the suspension reason and disables profile mutations | Passed |
| admin club dialogs generates a slug, preserves a custom slug, and submits the newly selected organizer | Passed |
| admin club dialogs shows a duplicate name error without calling the save callback | Passed |
| admin club dialogs updates assigned organizers on an existing club and keeps them visible when removal fails | Passed |
| admin club dialogs requires a suspension reason, shows failed moderation, and retries with a trimmed reason | Passed |
| AdminClubManagement retries a failed directory load and resets pagination after a filtered search | Passed |
| AdminClubManagement verifies a pending club and refreshes the displayed moderation counts | Passed |
| OrganizerClubsSection recovers the directory and presents governance notices for restricted clubs | Passed |
| OrganizerClubsSection uploads a logo, preserves a custom slug after validation fails, and refreshes after submission | Passed |

#### [src/components/__tests__/drl-category-picker.unit.test.tsx](../src/components/__tests__/drl-category-picker.unit.test.tsx)

| Test case | Result |
| --- | --- |
| DrlCategoryPicker opens on the selected category and wraps keyboard focus across the category tabs | Passed |
| DrlCategoryPicker shows no matches for an unknown criterion and lets the user select across sections by code | Passed |
| DrlCategoryPicker dismisses without changing the selected criterion on Escape and outside click | Passed |

#### [src/components/__tests__/event-details.unit.test.tsx](../src/components/__tests__/event-details.unit.test.tsx)

| Test case | Result |
| --- | --- |
| EventDetails expands the banner and shows the meeting, external registration and conflicting event links | Passed |
| EventDetails disables registration with the label 'Event cancelled' | Passed |
| EventDetails disables registration with the label 'Event ended' | Passed |
| EventDetails disables registration with the label 'Registration closed' | Passed |
| EventDetails follows the event's host club and leaves it followed until unfollow is confirmed | Passed |
| EventResourceCard retries a gallery thumbnail without discarding its existing query string | Passed |
| EventResourceCard wraps gallery navigation between images and video by keyboard and button | Passed |
| EventResourceCard groups recap, slides and supplemental links with their descriptions | Passed |

#### [src/components/__tests__/event-form.unit.test.tsx](../src/components/__tests__/event-form.unit.test.tsx)

| Test case | Result |
| --- | --- |
| EventFormWorkspace stages valid resources and includes them in a private draft | Passed |
| EventFormWorkspace keeps edits when a discard dialog is dismissed and leaves only after confirmation | Passed |
| EventFormWorkspace guards page reload and internal navigation while the form has unsaved edits | Passed |
| EventFormWorkspace keeps the banner drop zone available after an interrupted upload | Passed |
| EventFormWorkspace reloads a newer draft, reapplies the edited title, and saves against the new version | Passed |
| EventFormWorkspace validates publication, then confirms and publishes an existing draft | Passed |
| EventFormWorkspace preserves the server's new edit version when saving succeeds but publishing fails | Passed |
| EventFormWorkspace shows a schedule update notice when editing a published event | Passed |
| EventFormWorkspace validates banner file types, accepts a preview, and removes the banner from the save payload | Passed |
| EventFormWorkspace keeps draft edits after a network failure and retries from the same form | Passed |
| EventFormWorkspace adds an uploaded photo as a staged resource and recovers from an upload rejection | Passed |
| EventFormWorkspace preserves archived dates while saving updates to the published recap | Passed |

#### [src/components/__tests__/event-grid.unit.test.tsx](../src/components/__tests__/event-grid.unit.test.tsx)

| Test case | Result |
| --- | --- |
| EventGrid resets pagination when filters or sort order change, and clears all filters | Passed |
| EventGrid keeps search and tags when switching views and reacts to browser history | Passed |
| EventGrid retries the feed after a failed request | Passed |

#### [src/components/__tests__/feed-workbench.unit.test.tsx](../src/components/__tests__/feed-workbench.unit.test.tsx)

| Test case | Result |
| --- | --- |
| FeedReviewWorkbench shows the original source, validates edits, and saves normalized draft fields before approval | Passed |
| FeedReviewWorkbench records an optional disapproval note and can restore an item to pending review | Passed |
| FeedReviewWorkbench repairs a missing schedule and saves event details prepared in the preview editor | Passed |
| FeedReviewWorkbench protects unsaved edits when navigating by button or keyboard shortcut | Passed |
| FeedReviewWorkbench promotes a non-event using the source title, poster, and outbound registration link | Passed |

#### [src/components/__tests__/notifications-and-tag-follows.unit.test.tsx](../src/components/__tests__/notifications-and-tag-follows.unit.test.tsx)

| Test case | Result |
| --- | --- |
| NotificationBell retries a failed list request and marks a selected announcement read before navigating | Passed |
| NotificationBell keeps unread items on a bulk update failure and restores focus after retry | Passed |
| useTagSubscriptions keeps a local mutation when a stale server response arrives and rolls back rejected changes | Passed |
| useTagSubscriptions processes a post-login intent once and preserves unrelated search parameters | Passed |

#### [src/components/__tests__/organizer-dashboard.unit.test.tsx](../src/components/__tests__/organizer-dashboard.unit.test.tsx)

| Test case | Result |
| --- | --- |
| OrganizerDashboard retries a failed filtered listing and builds the correct event management links | Passed |
| OrganizerDashboard publishes, cancels, and deletes an event, refreshing the row after each confirmed action | Passed |

#### [src/components/__tests__/organizer-event-management.unit.test.tsx](../src/components/__tests__/organizer-event-management.unit.test.tsx)

| Test case | Result |
| --- | --- |
| OrganizerEventManageView uploads a slide, saves its metadata, validates an edit and removes the saved resource | Passed |
| OrganizerEventManageView renders filtered registrants and applies the same search to CSV export | Passed |
| OrganizerEventManageView can publish after a server validation failure and then cancel the published event | Passed |
| OrganizerEventManageView preserves resource details across an edit failure and retains the row when removal is rejected | Passed |
| OrganizerEventManageView returns to the organizer directory only after the draft deletion succeeds | Passed |

#### [src/components/__tests__/profile-form.unit.test.tsx](../src/components/__tests__/profile-form.unit.test.tsx)

| Test case | Result |
| --- | --- |
| ProfileForm disables a legacy faculty option and applies validation to the replacement | Passed |
| ProfileForm falls back to initials when the sign-in avatar cannot be loaded | Passed |
| ProfileForm previews a valid avatar after rejecting an invalid type and updates the cached avatar on save | Passed |

#### [src/components/__tests__/registration-flow.unit.test.tsx](../src/components/__tests__/registration-flow.unit.test.tsx)

| Test case | Result |
| --- | --- |
| RegistrationFlowModal preserves the event destination for both sign-in and sign-up | Passed |
| RegistrationFlowModal lets a user back out of calendar consent and register without sync | Passed |
| RegistrationFlowModal shows the provider link after saving the selected reminder | Passed |
| RegistrationFlowModal keeps the registration if sync fails, and lets the user retry successfully | Passed |
| RegistrationFlowModal shows an ended-event API error without marking the user registered | Passed |
| RegistrationFlowModal restores registration after a failed OAuth return and allows cancellation after retrying | Passed |

#### [src/components/__tests__/subscriptions.unit.test.tsx](../src/components/__tests__/subscriptions.unit.test.tsx)

| Test case | Result |
| --- | --- |
| SubscriptionsView filters the directory by category and search, then clears the empty filter | Passed |
| SubscriptionsView follows a club, rolls back a rejected email toggle, and retries an unfollow | Passed |
| SubscriptionsView rolls back a failed tag follow, changes alerts independently, and unfollows the tag | Passed |
| SubscriptionsView consumes a post-login club and tag intent once and removes both query parameters | Passed |
| SubscriptionsView saves weekly digest preferences and retries an unavailable preview | Passed |
| SubscriptionsView preserves an unsaved Off setting after request failure and previews an empty digest after retry | Passed |

#### [src/components/__tests__/tag-management.unit.test.tsx](../src/components/__tests__/tag-management.unit.test.tsx)

| Test case | Result |
| --- | --- |
| AdminTagManagement retries loading and updates the live tag preview before adding a custom tag | Passed |
| AdminTagManagement shows failed rename errors and deactivates an in-use tag before reactivating it | Passed |

#### [src/database/repositories/__tests__/directory-repositories.unit.test.ts](../src/database/repositories/__tests__/directory-repositories.unit.test.ts)

| Test case | Result |
| --- | --- |
| club and event audit queries records action, snapshot names and reasons even when a removed entity has no identifier | Passed |
| club and event audit queries avoids querying clubs outside an empty authorized scope | Passed |
| club and event audit queries filters club governance history by scope, actor, action, and literal search text | Passed |
| club and event audit queries filters event audit entries by identity, permitted clubs, and moderator role | Passed |
| event queries scopes a filtered search to verified clubs and intersects distinct tag IDs and slugs | Passed |
| event queries avoids a database query when no allowed clubs exist | Passed |
| event queries applies the happening_now lifecycle cutoff | Passed |
| event queries applies the archived lifecycle cutoff | Passed |
| event queries uses strict overlap boundaries and limits calendar conflict joins to public events | Passed |
| event queries returns null for a stale version and avoids UPDATE for an empty patch | Passed |
| club and taxonomy queries filters club listings and counts only non-deleted rows by status | Passed |
| club and taxonomy queries updates moderation fields without losing the suspension reason or leaking empty categories | Passed |
| club and taxonomy queries filters active tags attached to a given event and skips queries for an empty event list | Passed |
| calendar persistence paginates public connections without fetching provider credentials or revoked rows | Passed |
| calendar persistence returns credentials only from the explicit server-side lookup and allows revoked connections during OAuth reconnect | Passed |
| calendar persistence inserts a connection on first consent and clears revocation on reconnection | Passed |
| calendar persistence queries only synced links when counting confirmed calendar entries | Passed |
| calendar persistence queues calendar updates while skipping already removed links and revoked accounts | Passed |
| admin review directories filters the feed queue bucket 'pending' at the database | Passed |
| admin review directories filters the feed queue bucket 'needs_attention' at the database | Passed |
| admin review directories filters the feed queue bucket 'approved' at the database | Passed |
| admin review directories filters the feed queue bucket 'rejected' at the database | Passed |
| admin review directories filters the feed queue bucket 'non_events' at the database | Passed |
| admin review directories finds previous and next queue entries within the filtered sort order | Passed |
| admin review directories keeps every review count associated with the selected source | Passed |
| admin review directories sorts suspended users by most recent login with stable pagination and excludes credential columns | Passed |
| admin review directories finds user audit records by action and actor or target snapshots | Passed |
| club memberships paginates a roster scoped to its club and returned role | Passed |
| club memberships filters membership queries by assigning administrator and requested role | Passed |
| club memberships counts organizers separately and skips unnecessary database requests for an empty club list | Passed |
| club memberships updates a roster title and omits a no-op patch | Passed |
| email run and delivery persistence atomically claims a date and clears previous run data when retrying | Passed |
| email run and delivery persistence records counts on success and truncates provider error details on failure | Passed |
| email run and delivery persistence skips empty delivery inserts and caps filtered history queries | Passed |
| user profile persistence binds an active unclaimed SSO account and leaves existing role decisions intact | Passed |
| user profile persistence re-reads an Auth0 profile after the subject is created concurrently | Passed |
| user profile persistence applies the configured admin role only before a recorded role change | Passed |
| user profile persistence updates the last login only when it is newer and lets only an active profile save changes | Passed |
| user profile persistence lists inactive, unverified SSO accounts without exposing credentials | Passed |
| feed run persistence lists filtered runs in a time window with stable pagination | Passed |
| feed run persistence finds only queued or running jobs when checking source conflicts | Passed |
| feed run persistence ends a run with the database clock and preserves optional extraction totals | Passed |
| feed run persistence looks up checkpoints by time and scopes paused schedule queries to their owner | Passed |

#### [src/database/repositories/__tests__/registration-and-follow-repositories.unit.test.ts](../src/database/repositories/__tests__/registration-and-follow-repositories.unit.test.ts)

| Test case | Result |
| --- | --- |
| club subscription queries lists muted follows with both identities and stable paging | Passed |
| club subscription queries reuses the same subscription, retains an explicit mute, and removes it by both identities | Passed |
| club subscription queries returns followed IDs and grouped follower counts | Passed |
| tag subscription queries lists muted follows with both identities and stable paging | Passed |
| tag subscription queries reuses the same subscription, retains an explicit mute, and removes it by both identities | Passed |
| tag subscription queries returns followed IDs and grouped follower counts | Passed |
| registration persistence creates a registration and reuses an existing active entry | Passed |
| registration persistence reactivates the original registration and cancels only active records | Passed |
| registration persistence paginates active event registrants and joins only their current Google Calendar entry | Passed |
| event taxonomy and resources queries tag assignments by event and tag, and sorts multi-tag results stably | Passed |
| event taxonomy and resources skips empty tag batches and scopes tag changes to their event association | Passed |
| event taxonomy and resources paginates the event's resources by contributor and resource type | Passed |
| event taxonomy and resources keeps resource editing and removal scoped to the selected resource | Passed |

#### [src/database/seed/seed.unit.test.ts](../src/database/seed/seed.unit.test.ts)

| Test case | Result |
| --- | --- |
| development database seed populates a fresh fixture, repairs an existing club, and keeps subsequent runs idempotent | Passed |

#### [src/lib/__tests__/current-user.unit.test.ts](../src/lib/__tests__/current-user.unit.test.ts)

| Test case | Result |
| --- | --- |
| current user resolution reports guest sessions and rejects sign-in identities without a verified email | Passed |
| current user resolution binds an eligible first sign-in and records its login time | Passed |
| current user resolution preserves a recorded role decision and avoids rewriting a newer login timestamp | Passed |
| current user resolution promotes the configured account only if its role has no prior decision | Passed |
| current user resolution rejects suspended accounts and sessions issued before an account status change | Passed |
| current user resolution gives public routes a guest viewer when profile data is unavailable | Passed |

#### [src/lib/__tests__/google-calendar.unit.test.ts](../src/lib/__tests__/google-calendar.unit.test.ts)

| Test case | Result |
| --- | --- |
| google-calendar builds Google Calendar event payload with reminder | Passed |
| google-calendar refreshes expired access token and persists it | Passed |
| google-calendar reports an expired credential that cannot refresh and keeps the old record | Passed |
| google-calendar updates the provider event with encoded identifiers and clears an empty venue | Passed |
| google-calendar treats an already-deleted event as success and reports other provider errors | Passed |

#### [src/lib/__tests__/google-oauth-state.unit.test.ts](../src/lib/__tests__/google-oauth-state.unit.test.ts)

| Test case | Result |
| --- | --- |
| google-oauth-state encodes and decodes a valid state | Passed |
| google-oauth-state rejects a tampered state | Passed |
| google-oauth-state rejects expired state | Passed |
| google-oauth-state sanitizeReturnTo blocks unsafe redirects | Passed |

#### [src/lib/__tests__/rbac.unit.test.ts](../src/lib/__tests__/rbac.unit.test.ts)

| Test case | Result |
| --- | --- |
| RBAC policy applies the guest navigation and role matrix | Passed |
| RBAC policy applies the student navigation and role matrix | Passed |
| RBAC policy applies the club_organizer navigation and role matrix | Passed |
| RBAC policy applies the platform_admin navigation and role matrix | Passed |
| Auth0 account resolution, bootstrap precedence & session revocation provisions an ordinary verified identity as a student | Passed |
| Auth0 account resolution, bootstrap precedence & session revocation acknowledges a pre-seeded club_organizer on first sign-in | Passed |
| Auth0 account resolution, bootstrap precedence & session revocation acknowledges a pre-seeded platform_admin on first sign-in | Passed |
| Auth0 account resolution, bootstrap precedence & session revocation matches a verified default admin email case-insensitively | Passed |
| Auth0 account resolution, bootstrap precedence & session revocation promotes an unaudited default admin account | Passed |
| Auth0 account resolution, bootstrap precedence & session revocation does NOT re-promote DEFAULT_ADMIN_EMAIL after an audited demotion | Passed |
| Auth0 account resolution, bootstrap precedence & session revocation rejects an unverified or already claimed account without granting a role | Passed |
| Auth0 account resolution, bootstrap precedence & session revocation conservatively rejects cookies issued at or before latestStatusChangeAt, including same-second cookies | Passed |
| Auth0 account resolution, bootstrap precedence & session revocation keeps pre-suspension cookies invalid after reactivation and updates lastLoginAt only for newer accepted sessions | Passed |
| page, API, profile, and logout authorization redirects signed-out page visitors and returns JSON 401 for the API | Passed |
| page, API, profile, and logout authorization allows organizers into Organizer and rejects them from Admin | Passed |
| page, API, profile, and logout authorization sends suspended and revoked browser sessions through /auth/logout to static notice pages | Passed |
| page, API, profile, and logout authorization guards /auth/profile and /api/profile/avatar against suspended and revoked sessions | Passed |
| page, API, profile, and logout authorization preserves public notice routes and routes /auth/profile past Edge Auth0 middleware | Passed |
| admin role-only endpoint delegation rejects guests, students and organizers before changing a role | Passed |
| admin role-only endpoint delegation rejects invalid roles, isActive on /role, unknown fields, IDs, and malformed payloads | Passed |
| admin role-only endpoint delegation delegates valid role updates (including platform_admin and reason) and maps repository outcomes | Passed |

#### [src/lib/clubs/__tests__/validation.unit.test.ts](../src/lib/clubs/__tests__/validation.unit.test.ts)

| Test case | Result |
| --- | --- |
| club validation helpers slugifies Vietnamese club names cleanly | Passed |
| club validation helpers validates club profile inputs and rejects unsafe URLs | Passed |
| club validation helpers enforces moderation reason requirement and length | Passed |
| club validation helpers validates member metadata and manual announcement audience rules | Passed |

#### [src/lib/events/__tests__/validation.unit.test.ts](../src/lib/events/__tests__/validation.unit.test.ts)

| Test case | Result |
| --- | --- |
| HCMUS Decision 1028/QD-KHTN DRL classification contains all 5 sections and every official subcategory code | Passed |
| HCMUS Decision 1028/QD-KHTN DRL classification validates subcategory points against the parent section cap | Passed |
| Event validation helpers enforces strict HTTPS URLs and valid internal media URLs | Passed |
| Event validation helpers validates banner and PDF upload metadata | Passed |
| Event validation helpers slugifies Vietnamese event titles cleanly | Passed |
| Event validation helpers validates draft vs publish event form rules | Passed |
| Event validation helpers validates event resources and neutralizes CSV formula injection | Passed |

#### [src/lib/feed/__tests__/validation.unit.test.ts](../src/lib/feed/__tests__/validation.unit.test.ts)

| Test case | Result |
| --- | --- |
| evaluateFeedReadiness reports missing required fields and non-event flags | Passed |
| evaluateFeedReadiness rejects end_at <= start_at and deadline > start_at | Passed |
| evaluateFeedReadiness rejects non-https URLs and invalid DRL selections | Passed |
| evaluateFeedReadiness passes valid event with optional DRL and internal media URL | Passed |
| preview builders and timezone conversions converts Asia/Ho_Chi_Minh local datetime strings round-trip | Passed |
| preview builders and timezone conversions builds summary and detail previews safely even when dates are empty | Passed |

#### [src/server/__tests__/admin-tags.unit.test.ts](../src/server/__tests__/admin-tags.unit.test.ts)

| Test case | Result |
| --- | --- |
| admin tag taxonomy service prioritizes the system tag and reports active usage without leaking the stored system color | Passed |
| admin tag taxonomy service normalizes name, slug, color, and description before inserting a custom tag | Passed |
| admin tag taxonomy service rejects invalid input and name collisions before writing | Passed |
| admin tag taxonomy service protects the fixed system tag and rejects missing IDs | Passed |
| admin tag taxonomy service updates valid editable fields while preserving the published slug | Passed |
| admin tag taxonomy service deactivates referenced tags and deletes unreferenced tags (true) | Passed |
| admin tag taxonomy service deactivates referenced tags and deletes unreferenced tags (false) | Passed |

#### [src/server/clubs/__tests__/clubManagementService.unit.test.ts](../src/server/clubs/__tests__/clubManagementService.unit.test.ts)

| Test case | Result |
| --- | --- |
| Admin Club Creation & Updates creates a verified club with colliding slug fallback and promotes a student organizer when enabled | Passed |
| Admin Club Creation & Updates rejects assigning a student without elevation or an inactive user as organizer | Passed |
| Admin Club Creation & Updates rejects slug conflict when updating an existing club | Passed |
| Club directory and announcement history returns admin status counts alongside the filtered club page and hydrated organizer details | Passed |
| Club directory and announcement history sorts assigned clubs and returns only suspension and rejection notices in the organizer directory | Passed |
| Club directory and announcement history updates verified club profile fields and audits the edit | Passed |
| Club directory and announcement history resolves event titles and delivery totals in the organizer announcement history | Passed |
| Admin Club Moderation Transitions (approve / reject / suspend / reactivate) approves pending club, rejects invalid transitions, and notifies organizers | Passed |
| Admin Club Moderation Transitions (approve / reject / suspend / reactivate) requires a mandatory reason to reject a pending proposal and soft-deletes it | Passed |
| Admin Club Moderation Transitions (approve / reject / suspend / reactivate) requires a mandatory reason to suspend a verified club and allows reactivation from suspended | Passed |
| Admin Organizer Assignment upgrades an existing member to organizer, blocks duplicates, and removes organizers | Passed |
| Organizer Club Proposal, Student Roster & Notifications proposes a pending club and blocks organizer profile edits when suspended or unauthorized | Passed |
| Organizer Club Proposal, Student Roster & Notifications adds, updates, searches, exports CSV, and removes student club members | Passed |
| Organizer Club Proposal, Student Roster & Notifications blocks notifications from unverified/suspended clubs, validates event ownership, and sends club notifications | Passed |

#### [src/server/event/__tests__/eventManagementService.unit.test.ts](../src/server/event/__tests__/eventManagementService.unit.test.ts)

| Test case | Result |
| --- | --- |
| UC 3.6.1 — Create & Draft Event Announcement saves a draft with DRL tag normalization, staged resources, and audit log without sending publish alerts | Passed |
| UC 3.6.1 — Create & Draft Event Announcement rejects invalid dates, blank title, or insecure links with EventValidationError (Alt Flow 2) | Passed |
| UC 3.6.1 — Create & Draft Event Announcement enforces organizer club authorization and blocks suspended or unverified club publishing | Passed |
| UC 3.6.1 — Create & Draft Event Announcement publishes directly when mode='publish' and dispatches publish notifications | Passed |
| UC 3.6.2 — Update & Edit Event Details throws ConcurrentEditError (Alt Flow 1) when optimistic lock expectedUpdatedAt mismatches | Passed |
| UC 3.6.2 — Update & Edit Event Details syncs Google Calendar & notifies registrants/members when schedule or venue changes on published event (Alt Flow 2) | Passed |
| UC 3.6.2 — Update & Edit Event Details locks schedule fields on archived published events and blocks edits on cancelled events | Passed |
| UC 3.6.3 & UC 3.6.4 — Publish Event Announcement publishes a complete future draft and triggers subscriber notifications | Passed |
| UC 3.6.3 & UC 3.6.4 — Publish Event Announcement blocks publishing when required fields are missing or startAt is in the past (Alt Flow 1) | Passed |
| UC 3.6.5 & UC16 — Delete / Cancel Event & Admin Removal Reason + Notification hard-deletes eligible organizer draft with 0 resources and removes without sending UC16 admin email | Passed |
| UC 3.6.5 & UC16 — Delete / Cancel Event & Admin Removal Reason + Notification rejects cancelling a draft and cancels published events with subscriber + calendar sync effects | Passed |
| UC 3.6.5 & UC16 — Delete / Cancel Event & Admin Removal Reason + Notification enforces mandatory reason for UC16 admin removal/cancellation and notifies club organizers | Passed |
| Managed event directory scopes organizer event queries to assigned clubs and includes registration totals | Passed |
| Managed event directory rejects an organizer's attempt to list another club, while administrators can select it | Passed |
| Managed event directory returns event details with public resource fields and editor names | Passed |
| Managed event directory returns filtered roster pagination and serializable registration timestamps | Passed |
| Event resources & registrant CSV export attaches an uploaded file, appends the resource after existing entries, and audits the upload | Passed |
| Event resources & registrant CSV export rejects resource updates when the assigned organizer no longer has access | Passed |
| Event resources & registrant CSV export updates a resource without reordering it and records the audit log | Passed |
| Event resources & registrant CSV export rejects missing resource without saving a change | Passed |
| Event resources & registrant CSV export rejects another event's resource without saving a change | Passed |
| Event resources & registrant CSV export rejects an invalid URL without saving a change | Passed |
| Event resources & registrant CSV export rejects a duplicate URL without saving a change | Passed |
| Event resources & registrant CSV export prevents duplicate resources, removes internal media assets, and escapes CSV formula cells | Passed |

#### [src/server/event/__tests__/myEventsService.unit.test.ts](../src/server/event/__tests__/myEventsService.unit.test.ts)

| Test case | Result |
| --- | --- |
| My Events service deduplicates joined rows and preserves current, past and synced events | Passed |
| My Events service retains cancelled, unavailable, and unscheduled registrations with sync disabled | Passed |

#### [src/server/event/__tests__/publicEvents.unit.test.ts](../src/server/event/__tests__/publicEvents.unit.test.ts)

| Test case | Result |
| --- | --- |
| parseEventFilters normalizes aliases, preserves explicit dates, and caps the page size | Passed |
| parseEventFilters rejects invalid query lifecycle=unsupported | Passed |
| parseEventFilters rejects invalid query dateWindow=yesterday | Passed |
| parseEventFilters rejects invalid query sort=bad | Passed |
| parseEventFilters rejects invalid query page=0 | Passed |
| parseEventFilters rejects invalid query limit=2.5 | Passed |
| parseEventFilters rejects invalid query startsBefore=invalid | Passed |
| parseEventFilters rejects invalid query startsAfter=2027-02-01&startsBefore=2027-01-01 | Passed |
| EventService lists public events with scoped tags, a computed weekly window, and normalized summaries | Passed |
| EventService loads visible event details and falls back to related events from the same verified club | Passed |
| EventService never exposes drafts or events belonging to suspended clubs | Passed |
| EventService drops unscheduled calendar rows and preserves authoritative overlap markers | Passed |
| EventService limits public filter options to active tags and verified clubs and propagates database failures | Passed |

#### [src/server/feed/__tests__/feedPipelineService.unit.test.ts](../src/server/feed/__tests__/feedPipelineService.unit.test.ts)

| Test case | Result |
| --- | --- |
| FeedPipelineService clamps an oversized request, starts a tracked process, and cancels it | Passed |
| FeedPipelineService reclaims an orphaned old run, then records a spawned process failure with stderr | Passed |
| FeedPipelineService rejects overlapping runs before probing Python and reports missing packages without queuing | Passed |
| FeedPipelineService starts SQLite import only when staging exists and records launch errors | Passed |
| FeedPipelineService maps pagination and dates for run and error history | Passed |
| FeedPipelineService validates, round-trips, and removes checkpoint settings | Passed |

#### [src/server/feed/__tests__/feedReviewService.unit.test.ts](../src/server/feed/__tests__/feedReviewService.unit.test.ts)

| Test case | Result |
| --- | --- |
| FeedReviewService preserves queue filters, review bucket totals, and source context | Passed |
| FeedReviewService normalizes staged edits and keeps cleared optional fields distinct from omitted fields | Passed |
| FeedReviewService rejects an invalid club or an oversized moderation note without updating the staged item | Passed |
| FeedReviewService returns possible duplicates with missing event schedules | Passed |
| FeedReviewService blocks approval when endAt is missing | Passed |
| FeedReviewService blocks approval of already approved items | Passed |
| FeedReviewService approves and publishes an extracted event inside a transaction | Passed |
| FeedReviewService rejects and restores pending review status | Passed |
| FeedReviewService allows promoting a non-event via saveEdits | Passed |

#### [src/server/notifications/__tests__/digestScheduler.unit.test.ts](../src/server/notifications/__tests__/digestScheduler.unit.test.ts)

| Test case | Result |
| --- | --- |
| digestScheduler computes milliseconds until the next 07:00 ICT | Passed |
| digestScheduler fires immediately with --run-now, then reschedules after each run | Passed |
| digestScheduler keeps scheduling when a scheduled digest request fails | Passed |

#### [src/server/notifications/__tests__/digestService.unit.test.ts](../src/server/notifications/__tests__/digestService.unit.test.ts)

| Test case | Result |
| --- | --- |
| digestService defaults missing preferences and applies a partial update without losing the DRL setting | Passed |
| digestService rejects an unsupported digest frequency without changing the user's preferences | Passed |
| digestService builds a deduplicated DRL preview across the user's enabled club and tag follows | Passed |
| digestService computes the ICT date and 7-day lookahead window | Passed |
| digestService groups events per user, dedupes by event id, and skips empty digests | Passed |
| digestService returns skipped without sending when the ICT date was already claimed | Passed |
| digestService runs a digest end-to-end and records the summary | Passed |
| digestService marks the run failed and rethrows when dispatch throws | Passed |
| digestService reclaims an existing run when force is set | Passed |
| digestService enforces daily, Monday-only weekly, and off schedules in Asia/Ho_Chi_Minh | Passed |
| digestService skips weekly subscribers on non-Monday ICT dates and honors drlOnly | Passed |

#### [src/server/notifications/__tests__/emailService.unit.test.ts](../src/server/notifications/__tests__/emailService.unit.test.ts)

| Test case | Result |
| --- | --- |
| emailService escapes HTML in UC16 admin moderation emails and includes the reason | Passed |
| emailService deduplicates recipients and logs to email_deliveries when SMTP_HOST is unset | Passed |
| emailService sends via SMTP when configured and catches SMTP errors without throwing | Passed |
| emailService returns zeros on empty/invalid email batches without calling nodemailer or DB | Passed |
| emailService renders club governance, lifecycle, welcome, and announcement email templates safely | Passed |
| emailService renders a grouped event digest with escaped fields and per-event links | Passed |

#### [src/server/notifications/__tests__/notificationService.unit.test.ts](../src/server/notifications/__tests__/notificationService.unit.test.ts)

| Test case | Result |
| --- | --- |
| UC 3.6.4 — Event Publication, Update & Cancellation Notifications deduplicates club members, club subscribers, and tag subscribers on event publish | Passed |
| UC 3.6.4 — Event Publication, Update & Cancellation Notifications returns zero counts without inserting notifications or sending mail when audience is empty | Passed |
| UC 3.6.4 — Event Publication, Update & Cancellation Notifications notifies registrants & club members on schedule/venue updates (UC 3.6.2 Alt Flow 2) and subscribers on cancellation (UC 3.6.5) | Passed |
| UC16 — Admin Event Moderation & Club Governance Notifications resolves active organizers, fallback creator, and club contactEmail, deduplicates cleanly, and still sends email if bell insert fails | Passed |
| UC16 — Admin Event Moderation & Club Governance Notifications dispatches club status notifications for approved, rejected, suspended, and reactivated actions | Passed |
| UC16 — Admin Event Moderation & Club Governance Notifications notifies student added to club and persists manual club announcement metrics | Passed |

#### [src/server/subscriptions/__tests__/subscriptionService.unit.test.ts](../src/server/subscriptions/__tests__/subscriptionService.unit.test.ts)

| Test case | Result |
| --- | --- |
| public subscription directory short-circuits a guest requesting followed clubs | Passed |
| public subscription directory returns directory counts, sanitized profile URLs, and the viewer's email preference | Passed |
| public subscription directory uses event list totals for a verified club when aggregate rows are absent | Passed |
| public subscription directory aggregates followed tags and serializes subscription timestamps | Passed |
| public subscription directory translates a repository failure for the public API | Passed |

### Python unit tests

#### [pipeline/tests/extraction/test_extraction_db.py](../pipeline/tests/extraction/test_extraction_db.py)

| Test case | Result |
| --- | --- |
| test_selection_orders_eligible_posts_and_decodes_lists | Passed |
| test_insert_is_idempotent_and_selection_tracks_versions_and_edits | Passed |

#### [pipeline/tests/extraction/test_extraction_pipeline.py](../pipeline/tests/extraction/test_extraction_pipeline.py)

| Test case | Result |
| --- | --- |
| test_process_once_and_keep_non_events | Passed |
| test_new_prompt_reprocesses_once_and_preserves_description_sections | Passed |
| test_format_retry_exhaustion_continues_and_paces_posts | Passed |
| test_skipped_post_is_retryable_but_title_only_calls_provider | Passed |
| test_abort_preserves_completed_rows_and_reports_summary[QuotaExceeded] | Passed |
| test_abort_preserves_completed_rows_and_reports_summary[ProviderUnavailable] | Passed |
| test_cli_dry_run_uses_read_only_db_and_honors_limit | Passed |
| test_cli_dry_run_missing_database_creates_nothing | Passed |

#### [pipeline/tests/extraction/test_images.py](../pipeline/tests/extraction/test_images.py)

| Test case | Result |
| --- | --- |
| test_images_filter_skip_failures_resize_and_cache | Passed |
| test_image_settings_disable_downloads[False-1500] | Passed |
| test_image_settings_disable_downloads[True-1] | Passed |
| test_fetch_bytes_reuses_robots_and_bounds_stream | Passed |

#### [pipeline/tests/extraction/test_llm.py](../pipeline/tests/extraction/test_llm.py)

| Test case | Result |
| --- | --- |
| test_gemini_payload_and_response | Passed |
| test_ollama_payload[cpu] | Passed |
| test_ollama_payload[gpu] | Passed |
| test_transient_failures_retry_until_success | Passed |
| test_provider_failures[result0-QuotaExceeded-HTTP 429-3] | Passed |
| test_provider_failures[result1-LLMError-HTTP 503-3] | Passed |
| test_provider_failures[result2-LLMError-timed out-3] | Passed |
| test_provider_failures[result3-ProviderUnavailable-Cannot connect-1] | Passed |
| test_provider_failures[result4-LLMError-no candidate-1] | Passed |
| test_provider_failures[result5-LLMError-HTTP 401-1] | Passed |
| test_missing_key_aborts_without_request | Passed |

#### [pipeline/tests/extraction/test_validation.py](../pipeline/tests/extraction/test_validation.py)

| Test case | Result |
| --- | --- |
| test_prompt_formats_source_fallback_and_numbered_links | Passed |
| test_parse_fenced_json | Passed |
| test_parse_rejects_non_json_constants | Passed |
| test_invalid_structure[bad0] | Passed |
| test_invalid_structure[None] | Passed |
| test_invalid_structure[bad2] | Passed |
| test_non_boolean_is_invalid[0] | Passed |
| test_non_boolean_is_invalid[true] | Passed |
| test_non_boolean_is_invalid[None] | Passed |
| test_non_event_clears_event_fields | Passed |
| test_string_cleanup_type_title_and_url_rules | Passed |
| test_dates[values0-expected0] | Passed |
| test_dates[values1-expected1] | Passed |
| test_dates[values2-expected2] | Passed |
| test_dates[values3-expected3] | Passed |

#### [pipeline/tests/retrieval/test_cli.py](../pipeline/tests/retrieval/test_cli.py)

| Test case | Result |
| --- | --- |
| test_lists_enabled_and_disabled_sources | Passed |
| test_parses_local_html_without_opening_a_database | Passed |
| test_run_all_ignores_disabled_sites_and_propagates_retrieval_failure | Passed |
| test_argument_and_input_errors[args0-limit must be nonnegative] | Passed |
| test_argument_and_input_errors[args1-site 'fbb' is disabled] | Passed |
| test_argument_and_input_errors[args2-missing.html] | Passed |

#### [pipeline/tests/retrieval/test_environment.py](../pipeline/tests/retrieval/test_environment.py)

| Test case | Result |
| --- | --- |
| test_general_announcements_only | Passed |

#### [pipeline/tests/retrieval/test_faculty_pipeline.py](../pipeline/tests/retrieval/test_faculty_pipeline.py)

| Test case | Result |
| --- | --- |
| test_enabled_adapter_stages_eligible_posts_once[math] | Passed |
| test_enabled_adapter_stages_eligible_posts_once[mst] | Passed |
| test_enabled_adapter_stages_eligible_posts_once[phys] | Passed |
| test_enabled_adapter_stages_eligible_posts_once[fetel] | Passed |
| test_enabled_adapter_stages_eligible_posts_once[environment] | Passed |
| test_enabled_adapter_stages_eligible_posts_once[fis] | Passed |
| test_enabled_adapter_stages_eligible_posts_once[geology] | Passed |

#### [pipeline/tests/retrieval/test_fetel.py](../pipeline/tests/retrieval/test_fetel.py)

| Test case | Result |
| --- | --- |
| test_fetel_paging_dates_categories_and_replay | Passed |
| test_quiet_section | Passed |

#### [pipeline/tests/retrieval/test_fis.py](../pipeline/tests/retrieval/test_fis.py)

| Test case | Result |
| --- | --- |
| test_child_only_posts_and_multiple_labels | Passed |

#### [pipeline/tests/retrieval/test_geology.py](../pipeline/tests/retrieval/test_geology.py)

| Test case | Result |
| --- | --- |
| test_only_matching_listing_ids | Passed |
| test_listing_batches | Passed |
| test_unrecognized_listing_is_reported[<div>Changed layout</div>] | Passed |
| test_unrecognized_listing_is_reported[<a class="page-numbers next">Next</a>] | Passed |
| test_empty_listing_issues_no_posts_query | Passed |

#### [pipeline/tests/retrieval/test_hcmus_main.py](../pipeline/tests/retrieval/test_hcmus_main.py)

| Test case | Result |
| --- | --- |
| test_hcmus_main_discover_and_parse | Passed |
| test_hcmus_main_html_fallback | Passed |

#### [pipeline/tests/retrieval/test_http.py](../pipeline/tests/retrieval/test_http.py)

| Test case | Result |
| --- | --- |
| test_mst_post_obeys_robots_and_retries | Passed |

#### [pipeline/tests/retrieval/test_math.py](../pipeline/tests/retrieval/test_math.py)

| Test case | Result |
| --- | --- |
| test_math_sections_and_pagination | Passed |
| test_store_retry_and_incremental_selection | Passed |

#### [pipeline/tests/retrieval/test_mst.py](../pipeline/tests/retrieval/test_mst.py)

| Test case | Result |
| --- | --- |
| test_pagination_rotates_state_and_stops_at_cutoff | Passed |
| test_stalled_or_unsafe_form[-Repeated results] | Passed |
| test_stalled_or_unsafe_form[https://other.example-Invalid MST pagination] | Passed |
| test_mst_article_excludes_sidebar | Passed |

#### [pipeline/tests/retrieval/test_phys.py](../pipeline/tests/retrieval/test_phys.py)

| Test case | Result |
| --- | --- |
| test_physics_only_vietnamese_articles | Passed |
| test_physics_publication_fallback_and_missing_dates | Passed |

#### [pipeline/tests/retrieval/test_retrieval.py](../pipeline/tests/retrieval/test_retrieval.py)

| Test case | Result |
| --- | --- |
| test_discover_deduplicates_and_filters | Passed |
| test_parse_post_and_persist_json_fields | Passed |
| test_select_new_respects_lookback_and_known_versions | Passed |
| test_fetcher_enforces_sitemap_robots_and_request_settings | Passed |
| test_run_records_post_errors_and_continues | Passed |

#### [pipeline/tests/retrieval/test_wordpress.py](../pipeline/tests/retrieval/test_wordpress.py)

| Test case | Result |
| --- | --- |
| test_shared_wordpress_adapter[hcmus_main] | Passed |
| test_shared_wordpress_adapter[fetel] | Passed |
| test_shared_wordpress_adapter[environment] | Passed |
| test_shared_wordpress_adapter[fis] | Passed |
| test_shared_wordpress_adapter[geology] | Passed |
| test_date_window_and_duplicate_merging | Passed |
| test_later_page_failure_is_reported[repeat] | Passed |
| test_later_page_failure_is_reported[invalid] | Passed |
| test_later_page_failure_is_reported[empty] | Passed |
| test_later_page_failure_is_reported[timeout] | Passed |
| test_rest_discovery_obeys_robots | Passed |

#### [pipeline/tests/test_run_feed.py](../pipeline/tests/test_run_feed.py)

| Test case | Result |
| --- | --- |
| test_midnight_window_and_conflicting_claim | Passed |
| test_long_batch_and_schedule_changes | Passed |
| test_scheduler_reconnects_after_failure | Passed |
| test_full_run_records_site_totals_and_returns_success | Passed |
| test_aborted_extraction_finishes_failed_and_preserves_provider_reason | Passed |
| test_cli_routes_commands_and_closes_connection[args0-checkpoints] | Passed |
| test_cli_routes_commands_and_closes_connection[args1-extract] | Passed |
| test_run_update_binds_counters_and_summary_inside_a_transaction | Passed |

#### [pipeline/tests/test_staging_view.py](../pipeline/tests/test_staging_view.py)

| Test case | Result |
| --- | --- |
| test_missing_or_unreadable_staging_database_is_reported | Passed |
| test_source_filter_matches_extractions_to_displayed_post | Passed |
| test_older_non_event_result_and_empty_view_are_explained | Passed |
| test_invalid_post_link_is_plain_text[javascript:alert(1)] | Passed |
| test_invalid_post_link_is_plain_text[https://[invalid] | Passed |
| test_non_list_json_is_ignored[None] | Passed |
| test_non_list_json_is_ignored[not JSON] | Passed |
| test_non_list_json_is_ignored[{"tag":"robotics"}] | Passed |

#### [pipeline/tests/test_sync_sqlite.py](../pipeline/tests/test_sync_sqlite.py)

| Test case | Result |
| --- | --- |
| test_sync_sqlite_to_postgres_reads_and_forwards_rows | Passed |
| test_sync_legacy_staging_preserves_skipped_posts_and_ignores_invalid_tags | Passed |
| test_sync_command_records_failure_and_closes_the_connection | Passed |

## Exported coverage summaries

### Unit coverage export

[Original summary.json](../coverage/unit/run-vbqTOr/summary.json)

```json
{
  "mode": "unit",
  "complete": true,
  "typescript": {
    "testsPassed": true,
    "coverage": {
      "statements": {
        "covered": 8009,
        "total": 10208,
        "percent": 78.46
      },
      "functions": {
        "covered": 1652,
        "total": 2371,
        "percent": 69.68
      },
      "branches": {
        "covered": 6557,
        "total": 9579,
        "percent": 68.45
      }
    }
  },
  "python": {
    "testsPassed": true,
    "coverage": {
      "statements": {
        "covered": 1658,
        "total": 1855,
        "percent": 89.38
      },
      "functions": {
        "covered": 111,
        "total": 114,
        "percent": 97.37
      },
      "branches": {
        "covered": 436,
        "total": 562,
        "percent": 77.58
      }
    }
  },
  "combined": {
    "statements": {
      "covered": 9667,
      "total": 12063,
      "percent": 80.14
    },
    "functions": {
      "covered": 1763,
      "total": 2485,
      "percent": 70.95
    },
    "branches": {
      "covered": 6993,
      "total": 10141,
      "percent": 68.96
    }
  },
  "meets80PercentStatementTarget": true
}
```

### System coverage export

[Original summary.json](../coverage/system/run-KDGjr2/summary.json)

```json
{
  "mode": "system",
  "complete": true,
  "typescript": {
    "testsPassed": true,
    "coverage": {
      "statements": {
        "covered": 8017,
        "total": 10161,
        "percent": 78.9
      },
      "functions": {
        "covered": 1821,
        "total": 2372,
        "percent": 76.77
      },
      "branches": {
        "covered": 6699,
        "total": 9579,
        "percent": 69.93
      }
    }
  },
  "python": {
    "testsPassed": true,
    "coverage": {
      "statements": {
        "covered": 1599,
        "total": 1855,
        "percent": 86.2
      },
      "functions": {
        "covered": 108,
        "total": 114,
        "percent": 94.74
      },
      "branches": {
        "covered": 396,
        "total": 562,
        "percent": 70.46
      }
    }
  },
  "combined": {
    "statements": {
      "covered": 9616,
      "total": 12016,
      "percent": 80.03
    },
    "functions": {
      "covered": 1929,
      "total": 2486,
      "percent": 77.59
    },
    "branches": {
      "covered": 7095,
      "total": 10141,
      "percent": 69.96
    }
  },
  "meets80PercentStatementTarget": true
}
```
