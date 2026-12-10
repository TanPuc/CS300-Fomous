import { visit, search, chooseTag, block } from "../../support/calendar";

it("combines text and tags and restores matches when the search is cleared", () => {
  visit();
  search().type("robot");
  cy.get('[role="status"]').should("have.text", "2 events");
  chooseTag("ĐRL");
  cy.get('[role="status"]').should("have.text", "1 event");
  search().clear().type("unmatched");
  cy.get('[role="status"]').should("have.text", "0 events");
  cy.contains("button", "Clear search").click();
  block("robot-lab").should("exist");
  cy.location("search").should("include", "tag=drl").and("not.include", "q=");
});
