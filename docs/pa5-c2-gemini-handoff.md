# PA5 C.2 continuation plan for Gemini Neon

Complete the automated system testing audit and close the scenario gaps for Fomous. Deliver a feature inventory, a scenario-to-feature map, per-use-case scenario counts, and reproducible evidence of the final functional coverage.

## Starting point

- This audit started on `feat/job-scheduler` at `d335177`. Check `git status` before editing. The README has an existing C.1 documentation edit to preserve. No C.2 tests or application code were changed during the initial audit.
- Part C.2 requires at least five automated system/UI scenarios per use case and at least 80% functional coverage. `docs/PA5.pdf` was available during the initial review but was absent on the latest check. Use pages 2–3 if the file is restored.
- The **Features** sheet in `docs/Artifacts/test-cases.xlsx` lists 16 UC entries and 12 SX entries. The **Test cases** sheet gives the intended steps, expected results, and case IDs. Start with all 28 entries and reconcile them against the application routes and workflows before fixing the denominator. Include any additional application features in scope and document the inventory decision.
- `tests/cypress/system-coverage.md` provides an area-level map and existing limitations. Audit all five Cypress suites under `tests/cypress/e2e`. The existing report in `docs/e2e-test-report.md` records 101 passes across 24 specs on an earlier baseline. It does not establish the current coverage percentage.
- Reuse `tests/cypress/support/`, `tests/cypress/tasks.ts`, and the isolated runner in `tests/cypress/run-calendar.mjs`. The initial Docker probe returned access denied on the Docker Desktop Linux Engine pipe. Run the suite from an environment with access to the engine and use the runner's disposable PostgreSQL instances.
- Before changing Next.js application code, read the relevant bundled guide under `node_modules/next/dist/docs/`, as required by `AGENTS.md`.

## 1. Build the evidence matrix

1. Read the workbook and inspect each spec's assertions. Record one row per independently identifiable scenario with the case ID or test title, spec path, directly asserted feature IDs, execution result, and fixture or provider limitations. Include tests with unlabelled titles and expand parameterized tests into the cases the runner actually executes.
2. List every in-scope feature with its workbook ID or a new stable ID, its expected behavior, and links to the scenarios that directly verify it. Distinguish full evidence, partial evidence, and no evidence. A test can cover multiple features when it directly asserts each one. Several workbook IDs in one title do not by themselves establish distinct scenarios.
3. Summarize all UC and SX entries with verified scenario count, shortfall to five, and next case to add. Keep workbook manual cases, unit tests, and pipeline fixture tests out of the system-test counts unless the scenario is run through a justified system-level entry point with observable end-to-end assertions.

## 2. Close the gaps

Use the first matrix to prioritize. Add distinct success, boundary, and failure scenarios for implemented workflows with fewer than five. Follow the workbook's expected results and reuse the existing Cypress fixtures. Track each new test against a feature ID.

| Area | Evidence or work to verify |
| --- | --- |
| UC13 tag administration | The existing coverage notes flag create, rename/color, deactivate/delete, protected system tags (including DRL), and FIT LLM keyword mapping. Verify the current implementation against the workbook. If absent, this needs application work before a browser test can establish coverage. Add authorized admin and denial cases along with persistence and extraction mapping checks. |
| UC10 and UC11 email digest | Club/tag follow and email preferences have Cypress evidence. Verify the workbook's scheduling and preview requirements separately. Inspect the existing digest backend and scheduler before adding missing controls and their tests. |
| UC05, UC09, UC15, UC16 integrations | Separate local overlap detection and OAuth handoffs from actual Google Calendar consent, writes, updates, and cancellation. Separate in-app notifications, email delivery records, and real SMTP receipt. Use authorized test accounts for live provider checks. Report exactly which boundary a fixture exercises. |
| UC08 and SX07 event resources | The current organizer suite tests validation, add, deduplication, and removal. Verify whether editing is implemented. If absent, add the edit path and assert validation, persistence, and access restrictions. |
| SX11 and SX12 feed operations | Cypress covers feed review, run records, checkpoints, concurrency guard, and cancellation. `pipeline/tests` covers retrieval, extraction, and SQLite forwarding with fixtures. Add system-level scenarios through the real pipeline entry point with controlled upstream inputs and assertions on persisted and visible results. Record live provider evidence separately. |

If a product requirement or live provider test is blocked, list the affected IDs, the exact missing capability or access, and the remaining scenario count. Keep those features in the denominator.

## 3. Run and report

1. Run focused changed suites first, then `pnpm test:e2e` with Docker and the project dependencies available. Preserve the full run result, including commit SHA and any failures, skips, or blocked cases. Run any separate system-level pipeline scenarios and attach their results.
2. Calculate **passing automated system scenarios per use case** and show whether each reaches five. List failed and unrun scenarios separately. For functional coverage, count unique features whose defined behavior is directly verified by passing automated system scenarios. Compute **tested features ÷ total in-scope features × 100%**. If the finalized inventory is exactly 28 features, the minimum is **23/28 = 82.1%**. Show the actual numerator, denominator, and uncovered IDs.
3. Update `tests/cypress/system-coverage.md` or link it to the final matrix. Include the counts, mapping, run evidence, and remaining gaps for the PA5 submission. Report the actual result if either threshold remains unmet. C.3 statement, function, and branch coverage is a separate measurement.
