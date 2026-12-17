import { visit, block } from "../../support/calendar";

it("renders an empty calendar with working period navigation", () => {
  visit("day");
  cy.get('[aria-label="Previous day"]').click();
  cy.get('[aria-label="Previous day"]').click();
  cy.contains("No campus events scheduled for this period.").should(
    "be.visible",
  );
  cy.get('[data-date="2026-12-05"]').should("exist");
  cy.get('[aria-label="Next day"]').click();
  block("night-lab", "2026-12-06").should("exist");
});
