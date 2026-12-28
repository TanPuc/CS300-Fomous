import { defineConfig } from "cypress";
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

export default defineConfig({
  e2e: {
    baseUrl: "http://localhost:3000",
    specPattern: "tests/cypress/e2e/**/*.cy.ts",
    excludeSpecPattern: process.env.FOMOUS_SYSTEM_TEST_DATABASE_URL
      ? []
      : ["tests/cypress/e2e/system/*.cy.ts"],
    supportFile: "tests/cypress/support/e2e.ts",
    setupNodeEvents(on) {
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
      });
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
