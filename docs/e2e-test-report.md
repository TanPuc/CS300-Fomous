# End-to-end test report

## Merged `dev` review at `fdda4c5`

Compared `dev` with `57a51a8`, the commit before the latest three merges, and with `cf1df43`, the previously tested UI branch.

| Merge | Changes | Effect on earlier tests |
| --- | --- | --- |
| #28 · UI consistency | Updated keyboard navigation, dialogs, notices, branding, filters, and event views. Added six System specs and put System into the CI matrix. | Retained the earlier Grid, Calendar, Profile, and Admin scenarios. Updated selectors and actions to match the new controls. Added checks such as the keyboard skip link, combined event filters, Month overlap legend, and profile avatar size limit. The earlier Admin recovery and Calendar legend fixes are included. |
| #26 · Extraction prompt | Updated the extraction prompt and reprocessing test, expanded the active feed-source list, and shortened the Admin feed launcher labels. | The existing Feed Review specs still cover queue filtering, review, publication, and run records. The new prompt behavior has a Python fixture test. The browser suite exercises existing run records and does not launch a live extraction. |
| #27 · Email digest | Added the digest route, scheduler, email template, database migration, and delivery tracking. The merge also brought in Vercel Analytics. | Added digest unit coverage and a migration schema check. The earlier Subscriptions E2E tests still cover following clubs and tags and toggling alerts. They do not cover a digest preview UI or live email delivery. |

### Failures found after the merges

| Failure | Correspondence to the earlier test | Cause and fix |
| --- | --- | --- |
| Production build rejected the committed root layout. | No E2E spec could start. The existing Grid keyboard test also depends on the root skip link. | The merge left an HTML comment and duplicate layout markup inside JSX, with references to undefined Geist variables. Preserved the local layout correction, removed the unused font import, and kept the skip link, icon metadata, and Analytics integration. |
| Calendar readiness timed out before Cypress ran any spec. | Runner setup failure. The Calendar spec expectations were unaffected. | The fixed port `3000` overlapped with a running development app. The readiness probe received a successful response that lacked the disposable fixture. Each isolated suite now reserves a free IPv4 loopback port and uses that exact address for Next.js, Auth0, and Cypress. |
| System Subscriptions `UC11-UI04` failed with `Unexpected token '<'`. | The earlier case still applies. The browser reached the correct Auth0 URL and carried the requested tag. | On a standalone production build, Analytics requested `/_vercel/insights/script.js` and was redirected to Auth0. The broad Cypress login stub could return HTML to that script request. Analytics now loads on Vercel, and its endpoints pass through authentication middleware. Both subscription handoff tests scope the stub to subscription return paths and assert the actual browser destination, tab, and pending ID. |

The Analytics condition uses Vercel’s `VERCEL=1` deployment flag. [Vercel system environment variables](https://vercel.com/docs/environment-variables/system-environment-variables) · [Web Analytics request routing](https://vercel.com/docs/analytics/troubleshooting)

### Merged branch verification

| E2E suite | Specs | First run after the layout repair | Full rerun |
| --- | ---: | ---: | ---: |
| Admin | 1 | 4/4 | 4/4 |
| Calendar | 11 | Blocked at startup | 20/20 |
| Event Grid | 5 | 8/8 | 8/8 |
| Profile | 1 | 13/13 | 13/13 |
| System | 6 | 55/56 | 56/56 |
| **Total** | **24** | **80 passing, 1 failing, 20 blocked** | **101/101** |

The full rerun used Cypress 16.5.0, headless Electron 150, Node.js 26.13.0 on Windows, and a fresh PostgreSQL 15 container per suite. No E2E tests were skipped or pending. Both subscription handoff cases and the earlier Admin recovery and Calendar legend cases passed. GitHub Actions on Ubuntu with Node.js 22 remains unverified.

The production build with Webpack, 5 auth smoke tests, 134 TypeScript unit tests, 31 database integration tests, and 84 Python pipeline tests passed. Cypress type checking passed. ESLint exited successfully with five existing image warnings. A separate local digest smoke check recorded one delivery for an opted-in synthetic subscriber with SMTP disabled and skipped a repeat run for the same date.

Local logs are under `tests/cypress/artifacts/merged-dev-fdda4c5/`. See the existing workbook mapping for case coverage and limits. [Cypress coverage notes](../tests/cypress/system-coverage.md)

### Default E2E command

The earlier verification invoked each isolated suite. At the time, `pnpm test:e2e` still ran plain Cypress against `http://localhost:3000`. That entry point skipped the isolated fixture setup and excluded System specs. A focused reproduction of the old command failed all four Admin cases because Cypress had no `adminSessions` fixture. The Admin test still matches the UI and now reports a missing fixture directly when launched outside its runner.

`pnpm test:e2e` now builds the production app and runs all five suites through the same isolated runner as the named commands. Each suite gets a fresh database, application port, and the fixtures it requires. The aggregate command reports failed suites after running the full matrix and exits nonzero when any suite fails. Suite-specific screenshot folders preserve earlier failures while subsequent suites run.

The corrected `pnpm test:e2e` exited with code 0 on Windows. All 101 tests passed across 24 specs, with none skipped or pending. The transcript is in `tests/cypress/artifacts/test-e2e-command.log`.

## Earlier UI branch verification

Tested December 28, 2026 on Windows with Node.js 26.13.0, Cypress 16.5.0, headless Electron 150, and a disposable PostgreSQL 15 database for each suite. The run covered all five suites in the GitHub Actions matrix against production Next.js builds. GitHub Actions uses Ubuntu and Node.js 22.

### Results

| Suite | Specs | Initial pass count | Verified pass count |
| --- | ---: | ---: | ---: |
| Admin | 1 | 3/4 | 4/4 |
| Calendar | 11 | 19/20 | 20/20 |
| Event Grid | 5 | 8/8 | 8/8 |
| Profile | 1 | 13/13 | 13/13 |
| System | 6 | 56/56 | 56/56 |
| **Total** | **24** | **99/101** | **101/101** |

The complete Admin and Calendar suites were rerun after the fixes. The other three suites passed on the initial run. No tests were skipped or pending. Cypress logged a browser data cleanup timeout after some suites completed successfully. The local logs are in `tests/cypress/artifacts/full-e2e/`. Verification was local.

### Admin suspension and fresh-login recovery

The affected test is “suspends and reactivates an account with second-session revocation and fresh-login recovery.” [Admin dashboard spec](../tests/cypress/e2e/admin/dashboard.cy.ts)

- The PR log showed an unexpected `403 SESSION_REVOKED` on the fresh-session `GET /auth/profile` check. The intentional check for the original session accepts a `403` and asserts its error code.
- The first local browser run failed earlier in the same test. Cypress read a logout request targeting `/account-suspended` while the test was checking for `/session-expired`.

The test corresponds to the current UI. It uses the Edit User dialog to require suspension confirmation, saves the change, checks the Audit Log, then verifies the suspension and expiry notices. The fresh-session check also opens the current Profile form and verifies the student’s name.

The logout stub leaves the browser cookie in place. Opening a notice with the revoked cookie lets Next.js prefetch its links and Auth0 roll that cookie. A late response can overwrite the fresh cookie, which is the likely cause of the PR failure. The local failure exposed a related timing issue. The shared network alias also collected background logout requests and could yield an earlier suspension request during the expiry check.

The updated test checks the top-level browser URL and its exact logout return destination. It clears the old cookie on the stub page and confirms a `401` before opening the notice. It still verifies that the revoked cookie returns `403`, then checks the fresh student identity and compares the stored `lastLoginAt` with the fixture’s issued timestamp.

### Calendar Month overlap legend

The `UC05-UI01` case found the warning indicators on both overlapping events, then timed out waiting for legend text “Overlaps another event.” [Calendar overlaps spec](../tests/cypress/e2e/event-calendar/overlaps.cy.ts)

The feature matches the current UI, but the legend copy in the assertion was outdated. The visible legend says **Overlaps**. **Overlaps another event** is the accessible name of the warning on an event block. The test now checks the visible label within the legend and keeps both existing event-level warning assertions.
