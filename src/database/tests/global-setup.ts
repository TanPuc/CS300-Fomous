import dotenv from "dotenv";
import { fileURLToPath } from "node:url";
import { Client } from "pg";
import { migrate } from "drizzle-orm/node-postgres/migrator";

dotenv.config({ path: ".env.local" });
dotenv.config();

export default async function globalSetup() {
  process.env.DATABASE_URL ??=
    "postgresql://fomous:fomous@localhost:5433/fomous";

  const client = new Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  try {
    // Rebuild from scratch so the test suite exercises the real migrations.
    await client.query("DROP SCHEMA IF EXISTS public CASCADE");
    await client.query("DROP SCHEMA IF EXISTS drizzle CASCADE");
    await client.query("CREATE SCHEMA public");
  } finally {
    await client.end();
  }

  const { getDb, closeDb } = await import("../client");
  await migrate(getDb(), {
    migrationsFolder: fileURLToPath(
      new URL("../migrations", import.meta.url),
    ),
  });
  await closeDb();
}
