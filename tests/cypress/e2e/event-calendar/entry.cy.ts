import { block } from "../../support/calendar";

for (const source of [
  "nav[aria-label='Main navigation']",
  "[aria-label='Event view']",
]) {
  it("opens the current month from " + source + " and returns to Grid", () => {
    cy.visit("/events");
    cy.get(source).contains("a", "Calendar").click();
    cy.get("h1:visible").should("have.text", "December 2026");
    cy.get(
      'nav[aria-label="Main navigation"]:visible [aria-current="page"]',
    ).should("have.text", "Calendar");
    block("robot-lab").should("exist");
    cy.get('[data-event="hidden-draft"],[data-event="removed-event"]').should(
      "not.exist",
    );
    cy.get('[role="switch"]')
      .should("be.disabled")
      .and("have.attr", "aria-describedby", "attendance-info");
    cy.get('nav[aria-label="Event view"]').contains("Grid").click();
    cy.location("pathname").should("eq", "/events");
  });
}
