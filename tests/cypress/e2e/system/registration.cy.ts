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

  it("preserves cancelled and removed registrations in My Events with the correct status", () => {
    systemFixture().then((fixture) => {
      signIn(fixture.student);
      cy.request("POST", "/api/events/register", { eventId: fixture.upcoming.id });
      cy.request("POST", "/api/events/register", { eventId: fixture.unscheduled.id });
      signIn(fixture.admin);
      cy.request("PATCH", `/api/admin/events/${fixture.upcoming.id}`, { action: "cancel", reason: "Venue closure" });
      cy.request("DELETE", `/api/admin/events/${fixture.unscheduled.id}`, { reason: "Superseded announcement" });
      signIn(fixture.student);
      cy.visit("/profile?tab=my-events");
      cy.contains("article", fixture.upcoming.title).should("contain.text", "Cancelled");
      cy.contains("article", fixture.unscheduled.title).should("contain.text", "Unavailable");
      cy.contains("article", fixture.unscheduled.title).within(() => {
        cy.contains("button", /Add to Google Calendar|Retry sync/).should("not.exist");
      });
      cy.contains("article", fixture.upcoming.title).within(() => action(/^Unregister$/).click());
      cy.get("dialog").within(() => action(/^Unregister$/).click());
      cy.contains("article", fixture.upcoming.title).should("not.exist");
      cy.reload();
      cy.contains("article", fixture.upcoming.title).should("not.exist");
      cy.contains("article", fixture.unscheduled.title).should("contain.text", "Unavailable");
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

  it("connects Calendar, refreshes credentials, deduplicates sync, and propagates venue changes and cancellation", () => {
    systemFixture().then((fixture) => {
      signIn(fixture.student);
      const path = eventPath(fixture.upcoming);
      const query = new URLSearchParams({ eventId: fixture.upcoming.id, returnTo: path });
      cy.request({ url: `/api/auth/google-calendar/connect?${query}`, followRedirect: false }).then(({ status, headers }) => {
        expect(status).to.equal(307);
        const destination = new URL(headers.location as string);
        expect(destination.origin).to.equal("https://accounts.google.com");
        expect(destination.searchParams.get("client_id")).to.equal("fomous-system-client");
        const callback = new URLSearchParams({
          state: destination.searchParams.get("state")!,
          code: `system-code-${fixture.key}`,
        });
        cy.visit(`/api/auth/google-calendar/callback?${callback}`);
      });
      cy.location("pathname").should("eq", path);
      cy.contains("h2", /add to Google Calendar/i).should("be.visible");
      cy.contains("label", "1 day before").click();
      cy.intercept("POST", "/api/events/register").as("syncProvider");
      action(/^Add to calendar$/).click();
      cy.wait("@syncProvider").then(({ request, response }) => {
        expect(request.body.reminder).to.equal("1_day");
        expect(response?.body).to.include({ registered: true, syncStatus: "SYNCED" });
        const link = new URL(response?.body.calendarEventUrl);
        const eventId = link.searchParams.get("eid");
        expect(eventId).to.match(/^fixture-[a-f0-9-]+$/);
        cy.contains("a", "Open in Google Calendar").should("have.attr", "href", link.href);
        cy.request("POST", "/api/events/register", { eventId: fixture.upcoming.id, syncCalendar: true })
          .its("body").should("include", {
            syncStatus: "SYNCED", calendarEventUrl: `https://calendar.google.com/calendar/r/eventedit/${eventId}`,
          });
        const providerEvent = `${Cypress.expose("googleFixtureOrigin")}/calendar/v3/calendars/primary/events/${eventId}`;
        const providerRequest = { url: providerEvent, headers: { Authorization: `Bearer system-code-${fixture.key}` } };
        cy.request(providerRequest).its("body.reminders.overrides").should("deep.equal", [{ method: "popup", minutes: 1440 }]);

        signIn(fixture.organizer);
        const venue = `Updated Calendar venue ${fixture.key}`;
        const managedEvent = `/api/organizer/events/${fixture.upcoming.id}`;
        cy.request("PATCH", managedEvent, {
          title: fixture.upcoming.title, description: "Hands-on system workshop.", clubId: fixture.club.id,
          startAt: fixture.startAt, endAt: fixture.endAt, tagIds: [fixture.tag.id], locationName: venue,
        }).its("body.sideEffects.affectedCalendarLinks").should("equal", 1);
        cy.request(providerRequest).its("body.location").should("equal", venue);
        cy.request("POST", `${managedEvent}/cancel`, { reason: "The room is unavailable." })
          .its("body.data.publicationStatus").should("equal", "cancelled");
        cy.request({ ...providerRequest, failOnStatusCode: false }).its("status").should("equal", 404);
      });
      cy.location("search").should("not.include", "calendarLinked");
    });
  });

  it("keeps an event registration when the Calendar provider rejects the token", () => {
    systemFixture({ linkedCalendar: true }).then((fixture) => {
      signIn(fixture.student);
      cy.visit(eventPath(fixture.upcoming));
      action(/^Register$/).click();
      action(/^Register & add to Google Calendar$/).click();
      cy.intercept("POST", "/api/events/register").as("providerRejected");
      action(/^Add to calendar$/).click();
      cy.wait("@providerRejected").its("response.body").should("deep.equal", { registered: true, syncStatus: "FAILED" });
      cy.contains("h2", "Calendar sync failed").should("be.visible");
      action(/^Continue without calendar$/).click();
      cy.contains("a", "View My Events").click();
      cy.contains(fixture.upcoming.title).should("be.visible");
      cy.contains("Sync failed").should("be.visible");
      action(/^Retry sync$/).should("be.enabled");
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
