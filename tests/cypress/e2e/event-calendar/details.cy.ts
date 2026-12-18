import {
  visit,
  block,
  preview,
  chooseTag,
  anchor,
} from "../../support/calendar";

it("opens the real detail page and restores the filtered calendar on Back", () => {
  visit("week");
  chooseTag("Workshop");
  block("robot-lab").click();
  preview().contains("a", "View details").click();
  cy.location("pathname").should("eq", "/events/robot-lab");
  cy.get("h1").should("contain", "Robot Lab");
  cy.go("back");
  cy.location("search")
    .should("include", anchor)
    .and("include", "scale=week")
    .and("include", "tag=workshop");
  block("robot-lab").should("exist");
});
