import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "src"),
    },
  },
  test: {
    environment: "node",
    include: ["src/**/*.unit.test.{ts,tsx}"],
    clearMocks: true,
    restoreMocks: true,
    coverage: {
      provider: "v8",
      include: ["src/**/*.{ts,tsx}"],
      exclude: ["src/**/*.unit.test.{ts,tsx}", "src/**/*.d.ts", "src/database/tests/**"],
      reportsDirectory: "coverage/unit/typescript",
      reporter: ["text-summary", "json-summary", "html"],
      reportOnFailure: true,
    },
  },
});
