import { execFileSync, spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { readdirSync, unlinkSync, writeFileSync } from "node:fs";
import { createServer as createHttpServer } from "node:http";
import { createServer } from "node:net";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import pg from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import cypress from "cypress";
import libCoverage from "istanbul-lib-coverage";
import { seedAdmin, adminSessions } from "./seed-admin.mjs";
import { seedCalendar } from "./seed-calendar.mjs";
import { seedProfile, profileSessions } from "./seed-profile.mjs";
import { startSmtpFixture } from "./smtp-fixture.mjs";
import { googleCalendarFixture } from "./google-calendar-fixture.mjs";
import { verifyDevelopmentSeed } from "./verify-development-seed.mjs";

// Each invocation owns a fresh database and an available app port.
const profileRun = process.argv.includes("--profile");
const adminRun = process.argv.includes("--admin");
const gridRun = process.argv.includes("--grid");
const systemRun = process.argv.includes("--system");
const suite = systemRun ? "system" : adminRun ? "admin" : profileRun ? "profile" : gridRun ? "grid" : "calendar";
const coverageDir = process.env.FOMOUS_CYPRESS_COVERAGE_DIR;
const suites = {
  calendar: {
    spec: "event-calendar",
    seed: seedCalendar,
    readyPath: "/api/events/calendar?date=2026-12-07&view=day",
  },
  profile: {
    spec: "profile",
    seed: seedProfile,
    readyPath: "/profile",
  },
  admin: {
    spec: "admin",
    seed: seedAdmin,
    readyPath: "/admin",
  },
  grid: { spec: "event-grid", readyPath: "/events" },
  system: { spec: "system", readyPath: "/api/events" },
};
const { spec, seed, readyPath } = suites[suite];
const specPattern = `tests/cypress/e2e/${spec}/*.cy.ts`;
const name = `fomous-${suite}-${randomUUID()}`;
const docker = (...args) =>
  execFileSync("docker", args, { encoding: "utf8", windowsHide: true }).trim();
const appHost = "127.0.0.1";
const portReservation = createServer();
portReservation.listen(0, appHost);
await once(portReservation, "listening");
const { port } = portReservation.address();
const baseUrl = `http://${appHost}:${port}`;
const password = randomUUID();
const authSecret =
  randomUUID().replaceAll("-", "") + randomUUID().replaceAll("-", "");
const testAuth = {
  APP_BASE_URL: baseUrl,
  AUTH0_DOMAIN: "calendar.example.test",
  AUTH0_CLIENT_ID: "calendar-test",
  AUTH0_CLIENT_SECRET: "calendar-test",
  AUTH0_SECRET: authSecret,
};
const systemEnvironment = systemRun ? {
  DEFAULT_ADMIN_EMAIL: "",
  NEXT_PUBLIC_APP_URL: baseUrl,
  NEXT_PUBLIC_API_BASE_URL: "",
  SMTP_HOST: "",
  GOOGLE_CLIENT_ID: "",
  GOOGLE_CLIENT_SECRET: "",
} : {};

let server;
let smtp;
let systemFixtures;
let seedCoverage;
let created = false;
try {
  if (systemRun && process.argv.includes("--build")) {
    execFileSync(process.execPath, ["node_modules/next/dist/bin/next", "build", "--webpack"], {
      env: {
        ...process.env,
        ...testAuth,
        ...systemEnvironment,
        DATABASE_URL: "postgresql://system:unused@127.0.0.1:1/system_build",
      },
      stdio: "inherit",
      windowsHide: true,
    });
  }

  docker(
    "run",
    "-d",
    "--rm",
    "--name",
    name,
    "-p",
    "127.0.0.1::5432",
    "-e",
    "POSTGRES_PASSWORD=" + password,
    "postgres:15",
  );
  created = true;
  const dbPort = docker("port", name, "5432/tcp").split(":").pop();
  const databaseUrl = `postgresql://postgres:${password}@127.0.0.1:${dbPort}/postgres`;
  const pool = new pg.Pool({
    connectionString: databaseUrl,
    connectionTimeoutMillis: 2000,
  });
  try {
    for (let i = 0; ; i++) {
      try {
        await pool.query("select 1");
        break;
      } catch (error) {
        if (i === 59) throw error;
        await delay(500);
      }
    }
    await migrate(drizzle(pool), {
      migrationsFolder: "src/database/migrations",
    });
    if (seed) await seed(pool);
    if (systemRun && process.argv.includes("--build")) {
      const seedOutput = coverageDir && path.join(coverageDir, "seed.tmp.json");
      seedCoverage = await verifyDevelopmentSeed(pool, databaseUrl, seedOutput);
      if (seedOutput) unlinkSync(seedOutput);
    }
  } finally {
    await pool.end();
  }

  const portReleased = once(portReservation, "close");
  portReservation.close();
  await portReleased;
  if (systemRun) {
    smtp = await startSmtpFixture();
    systemFixtures = createHttpServer((request, response) => {
      if (request.url === "/sitemap.xml") {
        response.writeHead(200, { "Content-Type": "application/xml" });
        response.end('<?xml version="1.0"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"/>');
      } else if (request.url === "/robots.txt") {
        response.writeHead(200, { "Content-Type": "text/plain" });
        response.end("User-agent: *\nAllow: /\n");
      } else {
        void googleCalendarFixture(request, response);
      }
    });
    systemFixtures.listen(0, appHost);
    await once(systemFixtures, "listening");
  }
  server = spawn(
    process.execPath,
    [
      ...(coverageDir ? ["--require", "./scripts/coverage/server.cjs"] : []),
      ...(systemRun ? ["--require", "./tests/cypress/google-calendar-proxy.cjs"] : []),
      "node_modules/next/dist/bin/next",
      "start",
      "-H",
      appHost,
      "-p",
      String(port),
    ],
    {
      stdio: coverageDir ? ["inherit", "inherit", "inherit", "ipc"] : "inherit",
      windowsHide: true,
      env: {
        ...process.env,
        ...testAuth,
        ...systemEnvironment,
        DATABASE_URL: databaseUrl,
        ...(systemRun && {
          SMTP_HOST: appHost,
          SMTP_PORT: String(smtp.port),
          SMTP_SECURE: "false",
          SMTP_USER: "",
          SMTP_PASS: "",
          SMTP_FROM: "Fomous Test <no-reply@example.test>",
          GOOGLE_CLIENT_ID: "fomous-system-client",
          GOOGLE_CLIENT_SECRET: "fomous-system-secret",
          GOOGLE_OAUTH_STATE_SECRET: authSecret,
          FOMOUS_GOOGLE_FIXTURE_ORIGIN: `http://${appHost}:${systemFixtures.address().port}`,
          PIPELINE_FBB_BASE_URL: `http://${appHost}:${systemFixtures.address().port}`,
          PIPELINE_FBB_SITEMAP_URL: `http://${appHost}:${systemFixtures.address().port}/sitemap.xml`,
          PIPELINE_REQUEST_DELAY_SECONDS: "0",
          PIPELINE_RETRY_BACKOFF_SECONDS: "0",
          HTTP_PROXY: "http://127.0.0.1:1",
          HTTPS_PROXY: "http://127.0.0.1:1",
          NO_PROXY: "localhost,127.0.0.1",
        }),
      },
    },
  );
  for (let i = 0; ; i++) {
    if (server.exitCode !== null)
      throw new Error(`${suite} test server exited.`);
    const ready = await fetch(baseUrl + readyPath, { redirect: "manual" })
      .catch(() => null);
    if (
      adminRun || profileRun
        ? ready?.status === 307
        : gridRun || systemRun
          ? ready?.ok
          : ready?.ok &&
            (await ready.json()).data.some((event) => event.slug === "robot-lab")
    )
      break;
    if (i >= 80) throw new Error(`${suite} test server did not become ready.`);
    await delay(500);
  }
  process.env.DATABASE_URL = databaseUrl;
  process.env.AUTH0_SECRET = authSecret;
  if (systemRun) process.env.FOMOUS_SYSTEM_TEST_DATABASE_URL = databaseUrl;
  if (coverageDir) process.env.FOMOUS_CYPRESS_COVERAGE_FILE = path.join(coverageDir, `${suite}-browser.json`);
  const specFlag = process.argv.indexOf("--spec");
  const result = await cypress.run({
    config: {
      baseUrl,
      specPattern,
      screenshotsFolder: `tests/cypress/artifacts/screenshots/${suite}`,
      ...(systemRun && {
        expose: { googleFixtureOrigin: `http://${appHost}:${systemFixtures.address().port}` },
      }),
    },
    ...(adminRun && {
      env: { adminSessions: await adminSessions(authSecret) },
    }),
    ...(profileRun && {
      env: { profileSessions: await profileSessions(authSecret) },
    }),
    spec: specFlag >= 0 ? process.argv[specFlag + 1] : specPattern,
  });
  if (coverageDir) {
    const received = once(server, "message", { signal: AbortSignal.timeout(10_000) });
    server.send("fomous:coverage");
    const [{ coverage }] = await received;
    if (!Object.keys(coverage).length) throw new Error(`${suite} server produced no coverage counters.`);
    const combined = libCoverage.createCoverageMap(coverage);
    if (seedCoverage) combined.merge(seedCoverage);
    writeFileSync(path.join(coverageDir, `${suite}-server.json`), JSON.stringify(combined.toJSON()));
  }
  if (
    result.status === "failed" ||
    !result.totalTests ||
    result.totalFailed ||
    result.totalPending ||
    result.totalSkipped ||
    result.totalPassed !== result.totalTests ||
    result.runs.some((run) => run.error || !run.stats.tests || run.stats.passes !== run.stats.tests)
  ) {
    console.error("Cypress did not complete every selected test successfully.");
    process.exitCode = 1;
  } else if (specFlag < 0) {
    const directory = `tests/cypress/e2e/${spec}`;
    const expected = readdirSync(directory).filter((file) => file.endsWith(".cy.ts"));
    const executed = new Set(result.runs.map((run) => run.spec.relative.replaceAll("\\", "/")));
    const missing = expected.filter((file) => !executed.has(`${directory}/${file}`));
    if (missing.length > 0) {
      console.error(`Cypress did not execute: ${missing.join(", ")}`);
      process.exitCode = 1;
    }
  }
} finally {
  if (portReservation.listening) portReservation.close();
  if (server && server.exitCode === null) {
    const closed = once(server, "exit");
    server.kill();
    await closed;
  }
  await smtp?.close();
  if (systemFixtures?.listening) await new Promise((resolve) => systemFixtures.close(resolve));
  if (created) docker("stop", "-t", "1", name);
}
