# End-to-end test report

Tested December 28, 2026 on Windows with Node.js 26.13.0, Cypress 16.5.0, headless Electron 150, and a disposable PostgreSQL 15 database for each suite. The run covered all five suites in the GitHub Actions matrix against production Next.js builds. GitHub Actions uses Ubuntu and Node.js 22.

## Results

| Suite | Specs | Initial pass count | Verified pass count |
| --- | ---: | ---: | ---: |
| Admin | 1 | 3/4 | 4/4 |
| Calendar | 11 | 19/20 | 20/20 |
| Event Grid | 5 | 8/8 | 8/8 |
| Profile | 1 | 13/13 | 13/13 |
| System | 6 | 56/56 | 56/56 |
| **Total** | **24** | **99/101** | **101/101** |

The complete Admin and Calendar suites were rerun after the fixes. The other three suites passed on the initial run. No tests were skipped or pending. Cypress logged a browser data cleanup timeout after some suites completed successfully. The local logs are in `tests/cypress/artifacts/full-e2e/`. Verification was local.

## Admin suspension and fresh-login recovery

The affected test is “suspends and reactivates an account with second-session revocation and fresh-login recovery.” [Admin dashboard spec](../tests/cypress/e2e/admin/dashboard.cy.ts)

- The PR log showed an unexpected `403 SESSION_REVOKED` on the fresh-session `GET /auth/profile` check. The intentional check for the original session accepts a `403` and asserts its error code.
- The first local browser run failed earlier in the same test. Cypress read a logout request targeting `/account-suspended` while the test was checking for `/session-expired`.

The test corresponds to the current UI. It uses the Edit User dialog to require suspension confirmation, saves the change, checks the Audit Log, then verifies the suspension and expiry notices. The fresh-session check also opens the current Profile form and verifies the student’s name.

The logout stub leaves the browser cookie in place. Opening a notice with the revoked cookie lets Next.js prefetch its links and Auth0 roll that cookie. A late response can overwrite the fresh cookie, which is the likely cause of the PR failure. The local failure exposed a related timing issue. The shared network alias also collected background logout requests and could yield an earlier suspension request during the expiry check.

The updated test checks the top-level browser URL and its exact logout return destination. It clears the old cookie on the stub page and confirms a `401` before opening the notice. It still verifies that the revoked cookie returns `403`, then checks the fresh student identity and compares the stored `lastLoginAt` with the fixture’s issued timestamp.

## Calendar Month overlap legend

The `UC05-UI01` case found the warning indicators on both overlapping events, then timed out waiting for legend text “Overlaps another event.” [Calendar overlaps spec](../tests/cypress/e2e/event-calendar/overlaps.cy.ts)

The feature matches the current UI, but the legend copy in the assertion was outdated. The visible legend says **Overlaps**. **Overlaps another event** is the accessible name of the warning on an event block. The test now checks the visible label within the legend and keeps both existing event-level warning assertions.
