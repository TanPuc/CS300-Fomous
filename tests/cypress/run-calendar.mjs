import { execFileSync, spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import pg from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import cypress from "cypress";
import { seedCalendar } from "./seed-calendar.mjs";

// Each invocation owns a new container and its randomized host port.
const name = "fomous-calendar-" + randomUUID();
const docker = (...args) =>
  execFileSync("docker", args, { encoding: "utf8", windowsHide: true }).trim();
const port = 3000;
const baseUrl = `http://localhost:${port}`;
const password = randomUUID();
let server;
let created = false;
try {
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
    await seedCalendar(pool);
  } finally {
    await pool.end();
  }

  server = spawn(
    process.execPath,
    [
      "node_modules/next/dist/bin/next",
      "start",
      "-H",
      "127.0.0.1",
      "-p",
      String(port),
    ],
    {
      stdio: "inherit",
      windowsHide: true,
      env: {
        ...process.env,
        DATABASE_URL: databaseUrl,
        APP_BASE_URL: baseUrl,
        AUTH0_DOMAIN: "calendar.example.test",
        AUTH0_CLIENT_ID: "calendar-test",
        AUTH0_CLIENT_SECRET: "calendar-test",
        AUTH0_SECRET: "0123456789abcdef".repeat(4),
      },
    },
  );
  for (let i = 0; ; i++) {
    if (server.exitCode !== null)
      throw new Error("Calendar test server exited.");
    const ready = await fetch(
      baseUrl + "/api/events/calendar?date=2026-12-07&view=day",
    ).catch(() => null);
    if (
      ready?.ok &&
      (await ready.json()).data.some((event) => event.slug === "robot-lab")
    )
      break;
    if (i >= 80)
      throw new Error("Calendar test server did not return the seeded events.");
    await delay(500);
  }
  process.env.DATABASE_URL = databaseUrl;
  const specFlag = process.argv.indexOf("--spec");
  const result = await cypress.run({
    config: { baseUrl },
    spec:
      specFlag >= 0
        ? process.argv[specFlag + 1]
        : "tests/cypress/e2e/event-calendar/*.cy.ts",
  });
  process.exitCode = result.status === "failed" || result.totalFailed ? 1 : 0;
} finally {
  if (server && server.exitCode === null) {
    const closed = once(server, "exit");
    server.kill();
    await closed;
  }
  if (created) docker("stop", "-t", "1", name);
}
