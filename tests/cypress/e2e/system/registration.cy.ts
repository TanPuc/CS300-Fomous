import { action, eventPath, signIn, systemFixture } from "../../support/system";

describe("Registration and Calendar handoffs", () => {
  it("SX03-04 separates current and past registrations in My Events", () => {
    systemFixture({ pastRegistration: true }).then((fixture) => {
      signIn(fixture.student);
      cy.request("POST", "/api/events/register", { eventId: fixture.upcoming.id });
      cy.visit("/dashboard");
      cy.location("pathname").should("equal", "/profile");
      cy.location("search").should("include", "tab=my-events");
      cy.contains(fixture.upcoming.title).should("be.visible");
      cy.contains(fixture.archived.title).should("not.exist");
      cy.get('nav[aria-label="My Events tabs"]').contains("button", /^Past$/).click();
      cy.contains(fixture.archived.title).should("be.visible");
      cy.contains(fixture.upcoming.title).should("not.exist");
    });
  });

  it("UC09-UI06 prompts a guest without submitting registration or sync", () => {
    systemFixture().then((fixture) => {
      const registration = cy.stub();
      cy.intercept("POST", "/api/events/register", (req) => {
        registration();
        req.reply({ statusCode: 401 });
      });
      cy.visit(eventPath(fixture.upcoming));
      action(/^Register$/).click();
      cy.contains("h2", "Sign in to register").should("be.visible");
      action(/^Sign in$/).should("be.visible");
      action(/^Register an account$/).should("be.visible");
      cy.wrap(registration).should("not.have.been.called");
    });
  });

  it("UC09-UI02 opens the OAuth handoff with the event and return path", () => {
    systemFixture().then((fixture) => {
      signIn(fixture.student);
      cy.intercept({ method: "GET", pathname: "/api/auth/google-calendar/connect" }, {
        headers: { "content-type": "text/html" },
        body: "<h1>Google OAuth test handoff</h1>",
      }).as("connectGoogle");
      cy.visit(eventPath(fixture.upcoming));
      action(/^Register$/).click();
      action(/^Register & sync to Google Calendar$/).click();
      cy.contains("h2", "Connect Google Calendar").should("be.visible");
      action(/^Continue to Google$/).click();
      cy.wait("@connectGoogle").then(({ request }) => {
        const url = new URL(request.url);
        expect(url.searchParams.get("eventId")).to.equal(fixture.upcoming.id);
        expect(url.searchParams.get("returnTo")).to.equal(eventPath(fixture.upcoming));
      });
    });
  });

  for (const outcome of ["retry", "continue without calendar"]) {
    it(`UC09-UI01/03 handles a simulated sync failure and ${outcome}`, () => {
      systemFixture({ linkedCalendar: true }).then((fixture) => {
        signIn(fixture.student);
        let attempts = 0;
        cy.intercept("POST", "/api/events/register", (req) => {
          attempts++;
          if (attempts === 1) {
            req.reply({ registered: true, syncStatus: "FAILED" });
          } else {
            req.reply({
              registered: true,
              syncStatus: "SYNCED",
              calendarEventUrl: "https://calendar.google.com/calendar/r/eventedit/synthetic-event",
            });
          }
        }).as("sync");
        cy.visit(eventPath(fixture.upcoming));
        action(/^Register$/).click();
        action(/^Register & add to Google Calendar$/).click();
        cy.contains("label", "1 hour before").click().find("input").should("be.checked");
        action(/^Add to calendar$/).click();
        cy.wait("@sync").its("request.body").should("deep.equal", {
          eventId: fixture.upcoming.id, syncCalendar: true, reminder: "1_hour",
        });
        cy.contains("h2", "Calendar sync failed").should("be.visible");
        if (outcome === "retry") {
          action(/^Retry sync$/).click();
          cy.wait("@sync").its("request.body.reminder").should("equal", "1_hour");
          cy.contains("Added to your Google Calendar.").should("be.visible");
          cy.contains("a", "Open in Google Calendar").should("have.attr", "href")
            .and("include", "synthetic-event");
        } else {
          action(/^Continue without calendar$/).click();
          cy.contains("h2", /registered/i).should("be.visible");
          cy.contains("a", "Open in Google Calendar").should("not.exist");
          cy.then(() => expect(attempts).to.equal(1));
        }
      });
    });
  }

  it("UC09-UI04 blocks registration and calendar sync if an open event has ended", () => {
    systemFixture({ linkedCalendar: true }).then((fixture) => {
      signIn(fixture.student);
      cy.visit(eventPath(fixture.upcoming));
      action(/^Register$/).click();
      action(/^Register & add to Google Calendar$/).click();
      cy.task("expireSystemEvent", fixture.upcoming.id);
      cy.intercept("POST", "/api/events/register").as("staleSync");
      action(/^Add to calendar$/).click();
      cy.wait("@staleSync").its("response.statusCode").should("equal", 409);
      cy.get('[role="alert"]').should("contain.text", "This event has ended and cannot be added to your calendar.");
      action(/^Add to calendar$/).should("be.disabled");
    });
  });

  it("UC09-UI05 registers an unscheduled event without offering sync", () => {
    systemFixture().then((fixture) => {
      signIn(fixture.student);
      cy.intercept("POST", "/api/events/register").as("register");
      cy.visit(eventPath(fixture.unscheduled));
      action(/^Register$/).click();
      cy.contains("h2", "Confirm your registration").parent().within(() => {
        action(/Google Calendar/).should("not.exist");
        action(/^Register$/).click();
      });
      cy.wait("@register").its("response.body").should("deep.equal", {
        registered: true, syncStatus: "SKIPPED",
      });
    });
  });

  it("keeps registration open for retry after a failed save", () => {
    systemFixture().then((fixture) => {
      signIn(fixture.student);
      cy.intercept("POST", "/api/events/register", {
        statusCode: 503,
        body: { error: "Unavailable" },
      }).as("failedRegistration");
      cy.visit(eventPath(fixture.upcoming));
      action(/^Register$/).click();
      cy.get("dialog[open]").within(() => {
        cy.focused().should("have.text", "Cancel");
        action(/^Register without sync$/).click();
        cy.wait("@failedRegistration");
        cy.get('[role="alert"]').should("contain", "confirm your registration");
        cy.contains("h2", "Confirm your registration").should("be.visible");
        action(/^Register without sync$/).should("be.enabled");
      });
      cy.get("dialog[open]").contains("button", /^Cancel$/).focus();
      cy.press(Cypress.Keyboard.Keys.ESC);
      cy.get("dialog[open]").should("not.exist");
      cy.focused().should("have.text", "Register");
    });
  });
});
