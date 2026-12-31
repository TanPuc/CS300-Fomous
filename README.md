# CS300-Fomous

Within `src/`:

`app/`: contains the Next.js App Router pages, layouts, loading and error
states, route handlers, and other route-specific files.

`components/`: contains reusable UI components.

`lib/`: contains shared utilities and application libraries, like database
clients, validation schemas, authentication helpers, constants, and shared
types. This is shared between frontend and backend.

`server/`: contains server-only application code, like services and business logic. Must never be imported by client components or exposed directly to the browser.

### Note:
- Docker configurations belong at the project root.

- Please follow this scaffold as you add your code to the repository. FB scraping and AI extraction may later evolve to be worker jobs. The worker will then be put outside of `src/`, and communicate with each other via a queue broker, such as Redis for example. We will not start a worker inside a Nextjs route handler because a route handler is designed to handle a short-lived HTTP request, while a worker is designed to run continuously in the background.

## Automated unit testing (PA5 C.1)

The team uses GPT-6.2 Sol and Gemini Neon to generate unit tests after implementing each feature, as part of the corresponding pull request or Jira task. Vitest covers TypeScript services, API route handlers, validation, and utilities. pytest covers the Python feed pipeline, including retrieval, extraction, and synchronization.

From the repository root, install the Node.js and Python test dependencies. If you use a Python virtual environment, activate it before installing dependencies and running the tests.

```sh
pnpm install
python -m pip install -r pipeline/requirements.txt -r pipeline/requirements-dev.txt
```

Run both the TypeScript and Python unit suites from the repository root with one command.

```sh
pnpm test:unit:all
```

To run a single suite, use `pnpm test:unit` from the repository root or `python -m pytest` from `pipeline/`.

[GitHub Actions](.github/workflows/node.js.yml) automatically runs both suites and records their results in the job logs on pushes and pull requests targeting `main` or `dev`. Test generation currently happens during feature work. There is no unattended workflow that generates tests, runs them, and reports their results end to end.

## Automated system testing (PA5 C.2)

With Docker running, run the full five-suite Cypress E2E matrix (each suite uses a disposable PostgreSQL 15 database and free loopback port):

```sh
pnpm test:e2e
```

Run the end-to-end SX12 feed pipeline system tests with Docker and OpenSSL 1.1.1 or newer on your `PATH`. The tests run the real `run_feed.py` and `sync_sqlite.py` CLI processes against disposable PostgreSQL 15 and local loopback servers.

```sh
pnpm test:e2e:pipeline
```

See [docs/pa5-c2-system-test-matrix.md](docs/pa5-c2-system-test-matrix.md) and [tests/cypress/system-coverage.md](tests/cypress/system-coverage.md) for the full feature inventory, scenario-to-feature matrix, coverage calculation, and verified results.

## Code coverage (PA5 C.3)

With the unit test dependencies installed and your Python environment active, run these commands from the repository root. System coverage also needs Docker, OpenSSL, and the Cypress binary.

```sh
pnpm coverage:unit
pnpm coverage:system
```

Each command writes a fresh `summary.json` and language-specific JSON and HTML reports under `coverage/unit/` or `coverage/system/`. The summary records whether the test run completed and whether statement coverage reached 80%. The system command uses an instrumented Webpack build and runs the Cypress matrix and the pipeline system suite. See the [PA5 C.3 report](docs/pa5-c3-code-coverage.md) for the measured results and gaps.

## Automated testing report (PA5 C.4)

The [consolidated automated testing report](docs/pa5-c4-automated-testing-report.md) includes the runners and components, individual test results and scripts, the system scenario-to-feature mapping, and the exported coverage summaries.
