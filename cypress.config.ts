import { defineConfig } from "cypress";
import { writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import {
  ensureCalendarFixtures,
  ensureEventGridFixtures,
  ensureProfileFixtures,
  createSystemFixture,
  createOverlappingSystemEvent,
  expireSystemEvent,
  listSystemEmailDeliveries,
  mintAdminTestSession,
  prepareCalendarRegistrationFixtures,
  tagSystemEventDrl,
} from "./tests/cypress/tasks";

const require = createRequire(path.resolve("cypress.config.ts"));

export default defineConfig({
  e2e: {
    baseUrl: "http://localhost:3000",
    specPattern: "tests/cypress/e2e/**/*.cy.ts",
    excludeSpecPattern: process.env.FOMOUS_SYSTEM_TEST_DATABASE_URL
      ? []
      : ["tests/cypress/e2e/system/*.cy.ts"],
    supportFile: "tests/cypress/support/e2e.ts",
    setupNodeEvents(on, config) {
      on("task", {
        ensureCalendarFixtures,
        ensureEventGridFixtures,
        ensureProfileFixtures,
        createSystemFixture,
        createOverlappingSystemEvent,
        expireSystemEvent,
        listSystemEmailDeliveries,
        mintAdminTestSession,
        prepareCalendarRegistrationFixtures,
        tagSystemEventDrl,
        async readDeletedEventAudit({ search, session }: { search: string; session: string }) {
          // Keep the audit request independent of the organizer's browser cookies.
          const url = new URL("/api/admin/event-audit-logs", config.baseUrl ?? undefined);
          url.search = new URLSearchParams({ search, action: "soft_deleted" }).toString();
          const response = await fetch(url, {
            headers: { Cookie: `__session=${session}` },
            redirect: "error",
          });
          return { status: response.status, body: await response.json() };
        },
      });
      const coverageFile = process.env.FOMOUS_CYPRESS_COVERAGE_FILE;
      if (coverageFile) {
        const coverage = require("istanbul-lib-coverage").createCoverageMap({});
        on("task", {
          collectCoverage(snapshots) {
            for (const snapshot of snapshots) coverage.merge(snapshot);
            writeFileSync(coverageFile, JSON.stringify(coverage));
            return null;
          },
        });
        config.expose = { ...config.expose, fomousCoverage: true };
      }
      return config;
    },
  },

  viewportWidth: 1280,
  viewportHeight: 1000,
  fixturesFolder: "tests/cypress/fixtures",
  screenshotsFolder: "tests/cypress/artifacts/screenshots",
  videosFolder: "tests/cypress/artifacts/videos",
  video: false,

  component: {
    devServer: {
      framework: "next",
      bundler: "webpack",
    },
  },
});
