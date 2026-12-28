import { visit, block, anchor } from "../../support/calendar";

it("positions concurrent and overnight events on the week and day timelines", () => {
  visit();
  block("robot-lab").should("be.visible");
  for (const view of ["week", "day"]) {
    visit(view);
    cy.location("search").should("include", `scale=${view}`);
    cy.location("search").should("include", anchor);
    block("robot-lab").then(($event) => {
      const el = $event[0];
      expect(parseFloat(el.style.top)).to.be.closeTo((555 / 1440) * 100, 0.01);
      expect(parseFloat(el.style.height)).to.be.closeTo(
        (90 / 1440) * 100,
        0.01,
      );
      expect(el.style.width).to.contain("50%");
    });
    block("career-seminar")
      .should("have.attr", "style")
      .and("contain", "left: 50%");
    block("night-lab").then(($el) =>
      expect(parseFloat($el[0].style.height)).to.be.closeTo(
        (30 / 1440) * 100,
        0.01,
      ),
    );
    if (view === "week") {
      // The Sunday segment is in the previous Monday-first week.
      cy.get('button[aria-label="Previous week"]').click();
      block("night-lab", "2026-12-06").then(($el) =>
        expect(parseFloat($el[0].style.top)).to.be.closeTo(
          (1410 / 1440) * 100,
          0.01,
        ),
      );
      cy.get('button[aria-label="Next week"]').click();
      cy.location("search").should("include", anchor);
    }
  }
  visit("month");
  cy.contains("h2", "December 2026").should("be.visible");
  cy.get('[aria-label="Calendar period"]').within(() => {
    cy.contains("button", /^week$/i).click();
    cy.contains("button", /^week$/i).should("have.attr", "aria-pressed", "true");
    cy.contains("button", /^day$/i).click();
  });
  cy.location("search").should("include", "scale=day");
});
