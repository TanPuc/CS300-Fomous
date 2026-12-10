import { visit, block, preview } from "../../support/calendar";

it("supports in-app registration and shows Closed for past or deadline-passed events", () => {
  cy.intercept("GET", "/api/events/calendar*", (req) => {
    req.continue((res) => {
      if (!Array.isArray(res.body?.data)) return;
      for (const item of res.body.data as Array<{
        slug: string;
        lifecycle: string;
      }>) {
        if (
          item.slug === "robot-lab" ||
          item.slug === "robot-social" ||
          item.slug === "career-seminar"
        ) {
          item.lifecycle = "upcoming";
        } else if (item.slug === "recruitment") {
          item.lifecycle = "archived";
        }
      }
    });
  });

  visit();
  block("robot-lab").click();
  preview().should("not.contain", "Quick preview");
  preview().should(($el) => {
    const style = getComputedStyle($el[0]);
    expect(style.paddingLeft).to.equal(style.paddingRight);
  });
  preview().contains("button", "Register").should("not.be.disabled").click();
  cy.contains("h2", "Sign in to register").should("be.visible");
  cy.get("body").type("{esc}");
  cy.contains("h2", "Sign in to register").should("not.exist");

  block("career-seminar").click();
  preview().contains("button", "Closed").should("be.disabled");
  preview().find('[aria-label="Close preview"]').click();

  block("robot-social").click();
  preview().contains("button", "Register").should("not.be.disabled");
  preview().find('[aria-label="Close preview"]').click();

  block("recruitment", "2026-12-08").click();
  preview().contains("button", "Closed").should("be.disabled");
});
