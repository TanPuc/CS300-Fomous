import { visit, anchor } from "../../support/calendar";

for (const [view, next] of [
  ["month", "2027-01-31"],
  ["week", "2027-01-07"],
  ["day", "2027-01-01"],
]) {
  it("navigates across the year and restores " + view, () => {
    visit(view, "2026-12-31");
    cy.get('[aria-label="Next ' + view + '"]').click();
    cy.location("search").should("include", next);
    cy.reload();
    cy.contains('[role="status"]', "Loading events").should("not.exist");
    cy.location("search").should("include", next);
    cy.get('[aria-label="Previous ' + view + '"]').click();
    cy.location("search").should("include", "2026-12-31");
    cy.contains("button", "Today").click();
    cy.location("search")
      .should("include", anchor)
      .and("include", "scale=" + view);
  });
}
