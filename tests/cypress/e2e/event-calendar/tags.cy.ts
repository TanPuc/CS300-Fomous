import { expectCalendarCount, visit, chooseTag } from "../../support/calendar";

beforeEach(() => {
  visit();
  chooseTag("Workshop");
  chooseTag("ĐRL");
});
it("intersects tags and removes one pill", () => {
  expectCalendarCount(1);
  cy.get('[aria-label="Remove drl"]').click();
  expectCalendarCount(2);
});
it("clears all selected tags", () => {
  cy.contains("button", "Clear filters").click();
  expectCalendarCount(6);
});
it("explains an empty tag intersection and recovers", () => {
  chooseTag("Application");
  cy.contains("No events match all selected tags.").should("be.visible");
  cy.get('[aria-label="Remove application"]').click();
  expectCalendarCount(1);
});
