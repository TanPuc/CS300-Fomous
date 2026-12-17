import { visit, chooseTag } from "../../support/calendar";

beforeEach(() => {
  visit();
  chooseTag("Workshop");
  chooseTag("ĐRL");
});
it("intersects tags and removes one pill", () => {
  cy.get('[role="status"]').should("have.text", "1 event");
  cy.get('[aria-label="Remove drl"]').click();
  cy.get('[role="status"]').should("have.text", "2 events");
});
it("clears all selected tags", () => {
  cy.contains("button", "Clear All Filters").click();
  cy.get('[role="status"]').should("have.text", "6 events");
});
it("explains an empty tag intersection and recovers", () => {
  chooseTag("Application");
  cy.contains("No events match all selected tags.").should("be.visible");
  cy.get('[aria-label="Remove application"]').click();
  cy.get('[role="status"]').should("have.text", "1 event");
});
