import { block } from "../../support/calendar";

it("opens the current month from Feed and returns to Grid", () => {
  cy.visit("/events");
  cy.get('[aria-label="Event view"]').contains("button", "Calendar").click();
  cy.location("search").should("include", "view=calendar");
  cy.contains("h2", "December 2026").should("be.visible");
  cy.get(
    'nav[aria-label="Main navigation"]:visible [aria-current="page"]',
  ).should("have.text", "Feed");
  block("robot-lab").should("exist");
  cy.get('[data-event="hidden-draft"],[data-event="removed-event"]').should(
    "not.exist",
  );
  cy.get('[role="switch"]').should("not.exist");
  cy.get('[aria-label="Event view"]').contains("button", "Grid").click();
  cy.location("pathname").should("eq", "/events");
  cy.location("search").should("not.include", "view=calendar");
});

it("redirects legacy calendar links to the calendar view in Feed", () => {
  cy.visit("/calendar?date=2026-12-07&view=day&tag=workshop");
  cy.location("pathname").should("eq", "/events");
  cy.location("search").should("include", "view=calendar").and("include", "scale=day");
  block("robot-lab").should("exist");
  cy.location("search").should("include", "tag=workshop");
});
