# Cypress coverage for the Fomous test cases

Run `pnpm test:e2e` with Docker running to exercise all five suites. Use `pnpm test:e2e:system` for the System cases alone or the named Grid, Calendar, Admin, and Profile commands for their respective suites. Test titles identify workbook case IDs and can reference multiple cases when one check supplies evidence for each.

| Area | Workbook case IDs | Specs |
| --- | --- | --- |
| Grid, Calendar, search, filters, overlap | UC01–UC05 | `event-grid/`, `event-calendar/`, `system/discovery.cy.ts` |
| Event details, photo viewer, resource links | UC06–UC08 | `event-grid/details-and-retry.cy.ts`, `event-calendar/details.cy.ts`, `system/discovery.cy.ts`, `system/event-management.cy.ts` |
| Registration and Calendar handoffs | UC09, SX03 | `event-calendar/registration.cy.ts`, `system/registration.cy.ts` |
| Club and tag follows, email alert settings, notification bell | UC10–UC11, SX04–SX05, SX06-05 | `system/subscriptions.cy.ts`, `system/discovery.cy.ts`, `system/clubs.cy.ts` |
| User directory, role checks, account and profile | UC12-UI01–UI05, SX01–SX02 | `admin/dashboard.cy.ts`, `profile/account.cy.ts` |
| Club proposals, approvals, roster, and moderation | UC12-UI06, SX06, SX08–SX09 | `system/clubs.cy.ts`, `system/subscriptions.cy.ts`, `system/event-management.cy.ts` |
| Drafts, validation, concurrency, publication, cancellation, and resources | UC14–UC16, SX07 | `system/event-management.cy.ts` |
| Feed review and operational records | SX10–SX11 | `system/feed-review.cy.ts` |

## Coverage limits

- UC01-UI04/05, UC03-UI01/03, UC06-UI01/04, UC07-UI06, and UC11-UI05 exercise the implemented paths. The workbook still lists differences in empty and error copy, image fallback, search highlighting, the Agenda section, gallery retry, and digest preview. A green test for one of these paths does not clear its workbook finding.
- UC05-UI04/05 and UC09-UI01–UI04 still need live calendar or further fixture coverage for personal conflicts, actual Google Calendar writes, consent and callback, and an event expiring while its registration UI is open. Cypress covers the Calendar template link, the local OAuth handoff, and simulated sync failure and retry. Hosted Auth0 completion for UC10-UI05, UC11-UI04, and SX01-01 uses a separate test tenant. The automated checks cover application handoffs or SDK test sessions.
- UC10-UI04, UC11-UI05, and UC13 need the workbook's digest scheduling and preview controls, tag administration, and FIT LLM keyword mapping features before those full paths can be automated. SX07-04 covers adding and removing resources. Its edit step has no corresponding route in the current build.
- The Calendar and Grid specs cover filtering and Back navigation. The workbook's one-second limits, cross-view multi-tag retention, and exact scroll restoration still need separate checks. Resource assertions cover HTTPS link targets and opener attributes. They do not open the external sites.
- UC15-UI03 and UC16-UI01/04 exercise local updates, cancellation, audit, or in-app notifications. Actual Google Calendar changes and SMTP delivery need dedicated external test accounts. SX11-03/04 checks an existing run's concurrency guard and cancellation state. The Cypress suite does not start live ingestion or an AI provider. SX12 retrieval, extraction, and SQLite forwarding have fixture coverage under `pipeline/tests`.
