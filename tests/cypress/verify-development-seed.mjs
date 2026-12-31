import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import pg from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import libCoverage from "istanbul-lib-coverage";

async function seedCounts(pool) {
  const { rows: [counts] } = await pool.query(`
    SELECT
      (SELECT count(*)::int FROM users) AS users,
      (SELECT count(*)::int FROM clubs) AS clubs,
      (SELECT count(*)::int FROM events) AS events,
      (SELECT count(*)::int FROM event_tags) AS tags,
      (SELECT count(*)::int FROM event_resources) AS resources,
      (SELECT count(*)::int FROM feed_fetch_checkpoints) AS checkpoints
  `);
  return counts;
}

export async function verifyDevelopmentSeed(pool, databaseUrl, outputFile) {
  await pool.query("CREATE DATABASE development_seed_test");
  const seedUrl = new URL(databaseUrl);
  seedUrl.pathname = "/development_seed_test";
  const seeded = new pg.Pool({ connectionString: seedUrl.href, connectionTimeoutMillis: 2000 });
  const email = "seed-admin@example.test";
  try {
    await migrate(drizzle(seeded), { migrationsFolder: "src/database/migrations" });
    await seeded.query(
      "INSERT INTO users (email, full_name, role) VALUES ($1, 'Seeded admin', 'student')",
      [email],
    );
    const seed = () => execFileSync(
      process.execPath,
      ["--import", "tsx", outputFile ? "tests/cypress/seed-coverage.mjs" : "src/database/seed/seed.ts"],
      {
        env: { ...process.env, DATABASE_URL: seedUrl.href, DEFAULT_ADMIN_EMAIL: email, FOMOUS_SEED_COVERAGE_FILE: outputFile },
        encoding: "utf8",
        windowsHide: true,
      },
    );
    seed();
    const firstCoverage = outputFile ? JSON.parse(readFileSync(outputFile, "utf8")) : null;
    const before = await seedCounts(seeded);
    const { rows } = await seeded.query("SELECT role FROM users WHERE email = $1", [email]);
    assert.equal(rows[0].role, "platform_admin");
    assert.equal(before.users, 3);
    assert.ok(before.clubs > 0 && before.events > 0 && before.tags > 0 && before.resources > 0);
    assert.equal(before.checkpoints, 3);
    seed();
    assert.deepEqual(await seedCounts(seeded), before);
    console.log("Development seed populated a fresh database and preserved row counts on rerun.");
    if (!firstCoverage) return null;
    const combined = libCoverage.createCoverageMap(firstCoverage);
    combined.merge(JSON.parse(readFileSync(outputFile, "utf8")));
    assert.ok(combined.files().length > 0, "Seed run must produce TypeScript coverage counters.");
    return combined.toJSON();
  } finally {
    await seeded.end();
  }
}
