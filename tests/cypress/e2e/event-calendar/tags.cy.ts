import { expectCalendarEvents, visit, chooseTag } from "../../support/calendar";

beforeEach(() => {
  visit();
  chooseTag("Workshop");
  chooseTag("ĐRL");
});
it("intersects tags and removes one pill", () => {
  expectCalendarEvents(["robot-lab"]);
  cy.get('[aria-label="Remove drl"]').click();
  expectCalendarEvents(["robot-lab", "robot-social"]);
});
it("clears all selected tags", () => {
  cy.contains("button", "Clear filters").click();
  expectCalendarEvents(["robot-lab", "robot-social", "career-seminar", "night-lab", "english-night", "recruitment"]);
});
it("explains an empty tag intersection and recovers", () => {
  chooseTag("Application");
  cy.contains("No events match all selected tags.").should("be.visible");
  cy.get('[aria-label="Remove application"]').click();
  expectCalendarEvents(["robot-lab"]);
});
