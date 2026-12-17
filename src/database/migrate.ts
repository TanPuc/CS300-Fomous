import dotenv from "dotenv";
import { fileURLToPath } from "node:url";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { closeDb, getDb } from "./client";

dotenv.config({ path: ".env.local" });
dotenv.config();

const migrationsFolder = fileURLToPath(new URL("./migrations", import.meta.url));

async function main() {
  console.log("Applying database migrations...");
  await migrate(getDb(), { migrationsFolder });
  console.log("Migrations applied successfully.");
}

main()
  .catch((error) => {
    console.error("Migration failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeDb();
  });
