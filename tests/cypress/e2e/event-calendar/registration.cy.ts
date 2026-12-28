import { visit, block, preview, expectCalendarEvents } from "../../support/calendar";

let fixture: { dates: Record<string, string>; session: string };

beforeEach(() => {
  // Registration tests use real relative dates on both the server and browser.
  cy.clock().then((clock) => clock.restore());
  cy.task<typeof fixture>("prepareCalendarRegistrationFixtures", null, { log: false })
    .then((result) => {
      fixture = result;
    });
});

function openEvent(slug: string) {
  visit("day", fixture.dates[slug]);
  block(slug, fixture.dates[slug]).click();
}

it("requires sign-in for upcoming events and closes past or deadline-passed events", () => {
  openEvent("robot-lab");
  preview().should("not.contain", "Quick preview");
  preview().should(($el) => {
    const style = getComputedStyle($el[0]);
    expect(style.paddingLeft).to.equal(style.paddingRight);
  });
  preview().contains("Upcoming").should("be.visible");
  preview().contains("button", "Register").should("not.be.disabled").click();
  cy.contains("h2", "Sign in to register").should("be.visible");
  cy.press(Cypress.Keyboard.Keys.ESC);
  cy.contains("h2", "Sign in to register").should("not.exist");

  openEvent("career-seminar");
  preview().contains("Upcoming").should("be.visible");
  preview().contains("button", "Closed").should("be.disabled")
    .and("have.attr", "title", "Registration deadline has passed.");

  openEvent("robot-social");
  preview().contains("button", "Register").should("not.be.disabled");

  openEvent("recruitment");
  preview().contains("button", "Closed").should("be.disabled")
    .and("have.attr", "title", "This event has already ended.");
});

it("registers a signed-in student and persists registration and cancellation", () => {
  cy.setCookie("__session", fixture.session, { log: false });
  cy.intercept({ method: "POST", pathname: "/api/events/register" }).as("register");
  cy.intercept({ method: "DELETE", pathname: "/api/events/register" }).as("unregister");

  openEvent("robot-lab");
  preview().contains("button", "Register").click();
  cy.contains("h2", "Confirm your registration").should("be.visible");
  cy.contains("button", "Register without sync").click();
  cy.wait("@register").then(({ response }) => {
    expect(response?.statusCode).to.equal(200);
    expect(response?.body).to.deep.equal({ registered: true, syncStatus: "SKIPPED" });
  });
  cy.contains("h2", "You're registered").should("be.visible");
  cy.press(Cypress.Keyboard.Keys.ESC);

  cy.reload();
  cy.contains("label", "My registered events only").find('[role="switch"]').check();
  expectCalendarEvents(["robot-lab"]);
  block("robot-lab", fixture.dates["robot-lab"]).click();
  preview().contains("button", "Unregister").click();
  cy.wait("@unregister").then(({ response }) => {
    expect(response?.statusCode).to.equal(200);
    expect(response?.body).to.deep.equal({ cancelled: true });
  });

  cy.reload();
  block("robot-lab", fixture.dates["robot-lab"]).click();
  preview().contains("button", "Register").should("not.be.disabled");
});
