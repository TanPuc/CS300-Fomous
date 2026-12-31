# PA5 C.3 code coverage

Run `pnpm coverage:unit` and `pnpm coverage:system` from the repository root. The two commands keep their results separate and produce a `summary.json` with counts and the 80% statement result, plus per-language HTML and JSON reports. A failed or incomplete test run does not produce a combined pass/fail verdict.

## Measurement scope

- TypeScript covers application source under `src/`, including UI, routes, services, utilities, and database code. Type declarations and test source are excluded. Standalone JavaScript launchers under `scripts/` are outside the TypeScript source scope.
- Unit coverage uses Vitest's V8 provider and coverage.py. System coverage merges Istanbul counters from each Cypress browser and Node.js server and from the isolated development seed. Application files without counters count as uncovered. Python system coverage includes the pipeline entry points and staging viewer, with subprocess data merged by coverage.py.
- Python statements are executable lines, as reported by coverage.py. A named function counts as covered when a line in its body executes. Branch measurement is enabled in both Python runs.
- Combined percentages use the covered and total counts from both languages. The TypeScript instrumentation engines define their own statement and branch boundaries, so the unit and system denominators can differ. The 80% target applies to statements in each combined run. Function and branch percentages are reported separately.

## Coverage progress

The original baseline was 29.68% combined unit statement coverage (3,580/12,063) and 58.83% combined system statement coverage (7,069/12,016). The added tests keep the same application source scope and denominators.

## Unit results

The latest complete run passed 438 TypeScript tests and 108 Python tests on Windows with Node.js 26.13.0 and Python 3.15.2. Added cases cover organizer and admin workspaces, event discovery and registration, Google Calendar credential and event updates with controlled provider responses, media uploads and permissions, audit queries, feed and club administration routes, and the Python staging viewer, imports, and retrieval CLI. Verification used one Vitest worker to fit available memory.

| Scope | Statements | Functions | Branches |
| --- | ---: | ---: | ---: |
| TypeScript | 78.46% (8,009/10,208) | 69.68% (1,652/2,371) | 68.45% (6,557/9,579) |
| Python | 89.38% (1,658/1,855) | 97.37% (111/114) | 77.58% (436/562) |
| **Combined** | **80.14% (9,667/12,063)** | **70.95% (1,763/2,485)** | **68.96% (6,993/10,141)** |

**The combined unit suite meets the 80% statement target.** The TypeScript unit suite reaches 78.46% on its own.

The measured unit run wrote its reports under `coverage/unit/run-vbqTOr/`. [JSON summary](../coverage/unit/run-vbqTOr/summary.json) · [TypeScript HTML](../coverage/unit/run-vbqTOr/typescript/index.html) · [Python HTML](../coverage/unit/run-vbqTOr/python/html/index.html)

## System results

The latest complete run passed 180 Cypress tests across 26 specs and 20 pipeline scenarios. It used Windows, Node.js 26.13.0, Python 3.15.2, headless Electron, and disposable PostgreSQL 15 databases. All five Cypress suites produced browser and server counters. Added cases cover club governance and roster conflicts, CSV exports, event publication and deletion recovery, resource uploads and edits, taxonomy keyword mapping, feed review, digest preview and dispatch, Calendar OAuth and token refresh, SQLite imports, and offline retrieval. Provider tests use loopback servers and synthetic accounts.

| Scope | Statements | Functions | Branches |
| --- | ---: | ---: | ---: |
| TypeScript | 78.90% (8,017/10,161) | 76.77% (1,821/2,372) | 69.93% (6,699/9,579) |
| Python | 86.20% (1,599/1,855) | 94.74% (108/114) | 70.46% (396/562) |
| **Combined** | **80.03% (9,616/12,016)** | **77.59% (1,929/2,486)** | **69.96% (7,095/10,141)** |

**The combined system suite meets the 80% statement target.** It covers three more statements than the 9,613 required at this denominator.

The measured system run wrote its reports under `coverage/system/run-KDGjr2/`. [JSON summary](../coverage/system/run-KDGjr2/summary.json) · [TypeScript HTML](../coverage/system/run-KDGjr2/typescript/index.html) · [Python HTML](../coverage/system/run-KDGjr2/python/html/index.html)

## Remaining gaps

- **Unit.** The largest TypeScript gaps are club management service (93 uncovered statements), organizer event form (82), and event management service (73).
- **System.** The largest TypeScript gaps are event management service (71 uncovered statements), club management service (69), and organizer event form (52). Python gaps include additional faculty adapter paths, persistence failures, and recovery during long-running scheduler operation.
- **Providers.** Calendar token exchange, refresh, event updates, and cancellation use a local fixture. Delivery, rejection, and digest dispatch use a loopback SMTP server. Live provider accounts require separate verification.
- **Instrumentation.** The isolated Next.js Edge middleware contributes 25 statements to the system denominator and shows zero hits. The runtime reports also omit execution that occurs only during the build.
