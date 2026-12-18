import { defineConfig } from "cypress";
import {
  ensureCalendarFixtures,
  ensureEventGridFixtures,
  ensureProfileFixtures,
  mintAdminTestSession,
  prepareCalendarRegistrationFixtures,
} from "./tests/cypress/tasks";

export default defineConfig({
  e2e: {
    baseUrl: "http://localhost:3000",
    specPattern: "tests/cypress/e2e/**/*.cy.ts",
    supportFile: "tests/cypress/support/e2e.ts",
    setupNodeEvents(on) {
      on("task", {
        ensureCalendarFixtures,
        ensureEventGridFixtures,
        ensureProfileFixtures,
        mintAdminTestSession,
        prepareCalendarRegistrationFixtures,
      });
    },
  },

  viewportWidth: 1280,
  viewportHeight: 1000,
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
