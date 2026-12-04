import "dotenv/config";
import { defineConfig } from "vitest/config";

process.env.DATABASE_URL ??=
  "postgresql://fomous:fomous@localhost:5433/fomous";

export default defineConfig({
  test: {
    environment: "node",
    include: ["src/database/tests/**/*.test.ts"],
    globalSetup: ["src/database/tests/global-setup.ts"],
    setupFiles: ["src/database/tests/setup.ts"],
    fileParallelism: false,
    sequence: { concurrent: false },
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
