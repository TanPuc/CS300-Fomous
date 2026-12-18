import { expectCalendarCount, visit, search, chooseTag, block } from "../../support/calendar";

it("combines text and tags and restores matches when the search is cleared", () => {
  visit();
  search().type("robot");
  expectCalendarCount(2);
  chooseTag("ĐRL");
  expectCalendarCount(1);
  search().clear().type("unmatched");
  expectCalendarCount(0);
  cy.contains("button", "Clear search").click();
  block("robot-lab").should("exist");
  cy.location("search").should("include", "tag=drl").and("not.include", "q=");
});
