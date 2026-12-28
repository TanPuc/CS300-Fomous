# Cypress & System Test Coverage for Fomous (PA5 C.2)

Run `pnpm test:e2e` with Docker running to exercise all five Cypress suites (25 specs, **130 passing tests**). Run `pnpm test:e2e:pipeline` with Docker and Python (`pipeline/.venv` or system Python with `pipeline/requirements.txt`) to run the 5 real CLI `SX12` pipeline system tests. Use `pnpm test:e2e:system` for the System Cypress suite alone, or the named Grid, Calendar, Admin, and Profile commands.

For the full reconciled 28-feature inventory, scenario-by-scenario evidence matrix (**135 executed system tests**), per-use-case counts, and reproducible run logs, see **[docs/pa5-c2-system-test-matrix.md](../../docs/pa5-c2-system-test-matrix.md)**.

## Area Map

| Area | Feature IDs | Specs |
| --- | --- | --- |
| Grid, Calendar, search, filters, overlap | `UC01`–`UC05` | `event-grid/`, `event-calendar/`, `system/discovery.cy.ts` |
| Event details, photo viewer & retry, resource links | `UC06`–`UC08` | `event-grid/details-and-retry.cy.ts`, `event-calendar/details.cy.ts`, `system/discovery.cy.ts`, `system/event-management.cy.ts` |
| Registration, My Events, and Calendar handoffs | `UC09`, `SX03` | `event-calendar/registration.cy.ts`, `system/registration.cy.ts` |
| Club/tag follows, digest scheduling & preview, notifications | `UC10`–`UC11`, `SX04`–`SX05`, `SX06-05` | `system/subscriptions.cy.ts`, `system/discovery.cy.ts`, `system/clubs.cy.ts` |
| User directory, role checks, account and profile | `UC12`, `SX01`–`SX02` | `admin/dashboard.cy.ts`, `profile/account.cy.ts`, `system/clubs.cy.ts` |
| Tag taxonomy admin | `UC13` | `system/tags.cy.ts` |
| Club proposals, approvals, roster, and moderation | `UC12-UI06`, `SX06`, `SX08`–`SX09` | `system/clubs.cy.ts`, `system/subscriptions.cy.ts`, `system/event-management.cy.ts` |
| Drafts, validation, concurrency, cancel, publish, resources | `UC14`–`UC16`, `SX07` | `system/event-management.cy.ts` |
| Feed review and operational records | `SX10`–`SX11` | `system/feed-review.cy.ts` |
| Feed retrieval, extraction, SQLite import, split modes | `SX12` | `tests/pipeline-system/test_feed_system.py` |

## Latest Verified Results (`39316ae`, 2026-12-28)

- **Cypress E2E:** **130/130 passed** — Calendar `20/20`, Profile `13/13`, Admin `4/4`, System `85/85` ([`pa5-c2-e2e.log`](artifacts/pa5-c2-e2e.log)); Grid `8/8` re-run green after restoring stray `ĐRL` → `DRL` in `event-grid/feed.cy.ts`.
- **Pipeline system suite (`pnpm test:e2e:pipeline`):** **5/5 passed** (`7.28s`). Log: `tests/cypress/artifacts/pa5-c2-pipeline.log`.
- **Live Mailpit SMTP digest delivery (`pnpm digest:run --date 2026-12-28 --force`):** **1 sent, 0 logged, 0 failed**, received in Mailpit (`[Fomous Digest] 4 upcoming campus events`) and recorded in `email_deliveries` with `status = 'sent'`.
- **Per-use-case minimum (`≥ 5` scenarios):** **16/16** UCs (`UC01`–`UC16`) reach at least 5 passing automated system scenarios (5–12 each; shortfall = **0**).
- **Functional coverage:** **28/28 = 100.0%** of in-scope features directly verified (strictest count excluding features with live external Google Calendar / SMTP receipt boundaries: **24/28 = 85.7%**).

## Remaining Live External Provider Boundaries

- `UC05-UI04`, `UC09-UI01/02/03`, `UC15-UI03`, and `UC16-UI01`: Automated system tests verify local overlap detection, Event Details conflict alerts, OAuth handoff parameters, simulated sync failure/retry, ended-event `409` rejection, update/cancel in-app notifications, and audit logs. Live Google Calendar API writes/updates/deletes and personal schedule clash checks require an authorized Google test account.
- `UC10-UI04/05`, `UC11-UI04/05`, and `SX01-01`: Automated tests verify Auth0 `returnTo` / pending follow handoffs, SDK test sessions, digest preferences/preview, and logged `email_deliveries` rows with SMTP disabled. Hosted Auth0 sign-in completion and real SMTP inbox delivery require dedicated external test accounts.
- `SX12`: Real CLI `run_feed.py` and `sync_sqlite.py` runs are verified end-to-end against disposable PostgreSQL 15 and local loopback HTTP/Gemini stubs (including `llm_keywords` prompt forwarding). Live scraping of HCMUS sites and live Gemini API quota checks are separate from CI/local automated runs.
- `UC01-UI04`, `UC03-UI01/03`, `UC06-UI01/04`: Implemented paths pass automated checks; minor workbook copy/UI differences (empty-state wording, search match highlight, dedicated Agenda section) remain tracked as workbook findings.
