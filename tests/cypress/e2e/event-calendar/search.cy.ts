import { expectCalendarEvents, visit, search, chooseTag, block } from "../../support/calendar";

it("combines text and tags and restores matches when the search is cleared", () => {
  visit();
  search().type("robot");
  expectCalendarEvents(["robot-lab", "robot-social"]);
  chooseTag("ĐRL");
  expectCalendarEvents(["robot-lab"]);
  search().clear().type("unmatched");
  cy.contains("No events match all selected tags.").should("be.visible");
  expectCalendarEvents([]);
  cy.contains("button", "Clear search").click();
  block("robot-lab").should("exist");
  cy.location("search").should("include", "tag=drl").and("not.include", "q=");
});
