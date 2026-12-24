import { expectCalendarEvents, block } from "../../support/calendar";

it("retries the failed window without losing date, mode, or tags", () => {
  let shouldFail = true;
  cy.intercept({ method: "GET", pathname: "/api/events/calendar" }, (req) => {
    if (shouldFail) {
      req.reply({ statusCode: 503 });
    }
  });
  cy.visit("/events?view=calendar&date=2026-12-07&scale=day&tag=workshop");
  cy.get('[role="alert"]').should("be.visible");
  cy.then(() => {
    shouldFail = false;
  });
  cy.get('[role="alert"]').contains("Retry").click();
  block("robot-lab").should("exist");
  expectCalendarEvents(["robot-lab", "robot-social"]);
  cy.location("search")
    .should("include", "date=2026-12-07")
    .and("include", "scale=day")
    .and("include", "tag=workshop");
});
