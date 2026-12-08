import { visit, block, chooseTag } from "../../support/calendar";

it("flags true intersections before filters and excludes events sharing an endpoint", () => {
  visit("day");
  block("robot-lab")
    .find('[aria-label="Overlaps another event"]')
    .should("be.visible");
  block("career-seminar")
    .find('[aria-label="Overlaps another event"]')
    .should("be.visible");
  block("robot-social")
    .find('[aria-label="Overlaps another event"]')
    .should("not.exist");
  // Its competing event finished yesterday and falls outside today's response.
  block("night-lab")
    .find('[aria-label="Overlaps another event"]')
    .should("exist");
  chooseTag("Workshop");
  cy.get('[data-event="career-seminar"]').should("not.exist");
  block("robot-lab")
    .find('[aria-label="Overlaps another event"]')
    .should("be.visible");
});
