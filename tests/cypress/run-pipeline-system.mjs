import { execFileSync, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import pg from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";

const name = `fomous-pipeline-system-${randomUUID()}`;
const password = randomUUID();
const docker = (...args) =>
  execFileSync("docker", args, { encoding: "utf8", windowsHide: true }).trim();

const pythonCandidates = [
  path.join(process.cwd(), "pipeline", ".venv", "Scripts", "python.exe"),
  path.join(process.cwd(), "pipeline", ".venv", "bin", "python"),
  "python3",
  "python",
];
const python = process.env.FOMOUS_PIPELINE_TEST_PYTHON || pythonCandidates.find((candidate) =>
  candidate.includes(path.sep) ? existsSync(candidate) : true,
);
if (!python) {
  throw new Error("No Python runtime found for SX12 pipeline system tests.");
}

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
  } finally {
    await pool.end();
  }

  const collectCoverage = process.env.FOMOUS_PIPELINE_SYSTEM_COVERAGE === "1";
  const result = spawnSync(
    python,
    ["-m", ...(collectCoverage ? ["coverage", "run", "-m"] : []), "pytest", "-v", path.resolve("tests/pipeline-system/test_feed_system.py")],
    {
      cwd: collectCoverage ? "pipeline" : undefined,
      stdio: "inherit",
      windowsHide: true,
      env: {
        ...process.env,
        PYTHONUTF8: "1",
        FOMOUS_PIPELINE_TEST_DATABASE_URL: databaseUrl,
        DATABASE_URL: databaseUrl,
      },
    },
  );
  if (result.error) throw result.error;
  if (result.status !== 0) {
    process.exitCode = result.status ?? 1;
  }
} finally {
  if (created) docker("stop", "-t", "1", name);
}
