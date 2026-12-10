import { visit, mode, block, anchor } from "../../support/calendar";

it("positions concurrent and overnight events on the week and day timelines", () => {
  visit();
  block("robot-lab").should("be.visible");
  for (const view of ["week", "day"]) {
    mode(view);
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
    if (view === "week")
      block("night-lab", "2026-12-06").then(($el) =>
        expect(parseFloat($el[0].style.top)).to.be.closeTo(
          (1410 / 1440) * 100,
          0.01,
        ),
      );
  }
  mode("month");
  cy.get("h1").should("have.text", "December 2026");
});
