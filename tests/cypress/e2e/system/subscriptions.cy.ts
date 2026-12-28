import { action, eventPath, signIn, systemFixture, type SystemFixture } from "../../support/system";

function stubSubscriptionLogin() {
  cy.intercept(
    { method: "GET", pathname: "/auth/login", query: { returnTo: /^\/subscriptions\?/ } },
    { headers: { "content-type": "text/html" }, body: "<h1>Auth0 test handoff</h1>" },
  );
}

function expectSubscriptionHandoff(tab: "clubs" | "tags", pending: "pendingClub" | "pendingTag", id: string) {
  cy.contains("h1", /^Auth0 test handoff$/).should("be.visible");
  cy.location().should(({ origin, pathname, search }) => {
    expect(pathname).to.equal("/auth/login");
    const target = new URLSearchParams(search).get("returnTo");
    expect(target, "subscription return path").to.be.a("string");
    const returnUrl = new URL(target!, origin);
    expect(returnUrl.pathname).to.equal("/subscriptions");
    expect(returnUrl.searchParams.get("tab")).to.equal(tab);
    expect(returnUrl.searchParams.get(pending)).to.equal(id);
  });
}

describe("Subscriptions and student notifications", () => {
  let fixture: SystemFixture;
  const clubRow = () => cy.get(`a[aria-label="${fixture.club.name} profile"]`).closest("li");
  const tagFollow = (verb: "Follow" | "Unfollow") =>
    cy.get(`[role="switch"][aria-label="${verb} ${fixture.tag.name} tag"]`);

  beforeEach(() => {
    // Keep directory targets ahead of accumulated Other Club and System Club fixtures.
    systemFixture({ clubNamePrefix: "Club Directory Fixture" }).then((data) => { fixture = data; });
  });

  it("UC10-UI01/02 / SX04-03 persists follow, email alerts and confirmed unfollow", () => {
    signIn(fixture.student);
    cy.visit("/subscriptions");
    clubRow().contains("button", /^Follow$/).click();
    cy.contains(`Following ${fixture.club.name}.`).should("be.visible");
    const alerts = () => clubRow().find('[role="switch"]');
    alerts().should("have.attr", "aria-checked", "true").click();
    alerts().should("have.attr", "aria-checked", "false");
    cy.reload();
    alerts().should("have.attr", "aria-checked", "false").click();
    alerts().should("have.attr", "aria-checked", "true");
    cy.reload();
    alerts().should("have.attr", "aria-checked", "true");
    clubRow().contains("button", /^Following$/).click();
    cy.contains("h2", `Unfollow ${fixture.club.name}?`).should("be.visible");
    action("Keep following").click();
    clubRow().contains("button", /^Following$/).click();
    action(/^Unfollow$/).click();
    clubRow().contains("button", /^Follow$/).should("be.visible");
    cy.reload();
    clubRow().contains("button", /^Follow$/).should("be.visible");
  });

  it("UC10-UI03 narrows the club directory by its search input", () => {
    signIn(fixture.student);
    cy.visit("/subscriptions");
    cy.contains("a", fixture.otherClub.name).should("be.visible");
    cy.get('[aria-label="Search clubs by name or description"]').type(fixture.club.name);
    clubRow().should("be.visible");
    cy.contains("a", fixture.otherClub.name).should("not.exist");
  });

  it("UC10-UI04 enforces weekly Monday-only digest scheduling and DRL-only preference", () => {
    cy.task("tagSystemEventDrl", fixture.upcoming.id);
    signIn(fixture.student);
    cy.visit("/subscriptions");
    clubRow().contains("button", /^Follow$/).click();
    cy.contains(`Following ${fixture.club.name}.`).should("be.visible");

    cy.get("#digest-frequency").select("weekly");
    cy.get("#digest-drl-only").should("have.attr", "aria-checked", "false").click();
    cy.get("#digest-drl-only").should("have.attr", "aria-checked", "true");
    cy.contains("Dispatches at 07:00 GMT+7 · Weekly sends every Monday.").should("be.visible");
    cy.intercept("PATCH", "/api/subscriptions/digest").as("saveDigest");
    action(/^Save settings$/).click();
    cy.wait("@saveDigest").its("response.statusCode").should("equal", 200);
    cy.contains("Digest preferences saved.").should("be.visible");

    cy.reload();
    cy.get("#digest-frequency").should("have.value", "weekly");
    cy.get("#digest-drl-only").should("have.attr", "aria-checked", "true");

    // Tuesday ICT (2026-12-29): weekly subscriber must be skipped.
    cy.request("/api/cron/email-digest?date=2026-12-29&force=1").its("status").should("equal", 200);
    cy.task<Array<{ templateType: string; status: string }>>(
      "listSystemEmailDeliveries",
      fixture.student.email,
    ).should((rows) => {
      expect(rows.some((row) => row.templateType === "event_digest")).to.equal(false);
    });

    // Monday ICT (2026-12-28): weekly subscriber receives the digest.
    cy.request("/api/cron/email-digest?date=2026-12-28&force=1").its("status").should("equal", 200);
    cy.task<Array<{ templateType: string; status: string }>>(
      "listSystemEmailDeliveries",
      fixture.student.email,
    ).should((rows) => {
      expect(rows.some((row) => row.templateType === "event_digest")).to.equal(true);
    });
  });

  it("UC11-UI05 reflects followed tags and DRL filter in the email digest preview modal", () => {
    signIn(fixture.student);
    cy.visit("/subscriptions?tab=tags");
    tagFollow("Follow").click();
    cy.contains(`Following ${fixture.tag.name} tag.`).should("be.visible");

    action(/^View full template$/).click();
    cy.get('dialog[open][aria-label="Email digest preview"]').within(() => {
      cy.contains(fixture.upcoming.title).should("be.visible");
      action(/^Close$/).click();
    });

    cy.get("#digest-drl-only").should("have.attr", "aria-checked", "false").click();
    cy.get("#digest-drl-only").should("have.attr", "aria-checked", "true");
    action(/^Save settings$/).click();
    cy.contains("Digest preferences saved.").should("be.visible");
    action(/^View full template$/).click();
    cy.get('dialog[open][aria-label="Email digest preview"]').within(() => {
      cy.contains("No upcoming events in the next 7 days match").should("be.visible");
      action(/^Close$/).click();
    });
  });

  it("UC10-UI01 / SX04-03 follows and unfollows a club directly from Event Details", () => {
    signIn(fixture.student);
    cy.visit(eventPath(fixture.upcoming));
    cy.contains("section", "Hosted by").within(() => {
      action(/^Follow$/).click();
      action(/^Following$/).should("be.visible").click();
    });
    action(/^Unfollow$/).click();
    cy.contains("section", "Hosted by").contains("button", /^Follow$/).should("be.visible");
  });

  it("UC10-UI05 preserves the requested club at the Auth0 handoff", () => {
    stubSubscriptionLogin();
    cy.visit("/subscriptions");
    clubRow().contains("button", /^Follow$/).click();
    expectSubscriptionHandoff("clubs", "pendingClub", fixture.club.id);
  });

  it("UC11-UI01/02/05 / SX04-04 persists tag follow state and independent email settings", () => {
    signIn(fixture.student);
    cy.visit("/subscriptions?tab=tags");
    tagFollow("Follow").click();
    cy.contains(`Following ${fixture.tag.name} tag.`).should("be.visible");
    const alerts = () => cy.get(`[aria-label="Email alerts for ${fixture.tag.name} tag"]`);
    alerts().should("have.attr", "aria-checked", "true").click();
    alerts().should("have.attr", "aria-checked", "false");
    cy.reload();
    tagFollow("Unfollow").should("have.attr", "aria-checked", "true");
    alerts().should("have.attr", "aria-checked", "false").click();
    alerts().should("have.attr", "aria-checked", "true");
    cy.reload();
    alerts().should("have.attr", "aria-checked", "true");
    tagFollow("Unfollow").click();
    cy.contains(`Unfollowed ${fixture.tag.name} tag.`).should("be.visible");
    cy.reload();
    tagFollow("Follow").should("have.attr", "aria-checked", "false");
  });

  it("UC11-UI03 follows a tag directly from a student event detail", () => {
    signIn(fixture.student);
    cy.visit(eventPath(fixture.upcoming));
    cy.get(`button[aria-label="Follow ${fixture.tag.name} tag"]:visible`).first().click();
    cy.get(`button[aria-label="Unfollow ${fixture.tag.name} tag"]:visible`).first().should("be.visible");
    cy.location("pathname").should("equal", eventPath(fixture.upcoming));
    cy.visit("/subscriptions?tab=tags");
    tagFollow("Unfollow").should("have.attr", "aria-checked", "true");
  });

  it("UC11-UI04 preserves the requested tag at the Auth0 handoff", () => {
    stubSubscriptionLogin();
    cy.visit("/subscriptions?tab=tags");
    tagFollow("Follow").click();
    expectSubscriptionHandoff("tags", "pendingTag", fixture.tag.id);
  });

  it("UC11-UI01 / SX05-03 delivers one in-app event alert to a follower", () => {
    signIn(fixture.student);
    cy.visit("/subscriptions?tab=tags");
    tagFollow("Follow").click();
    cy.contains(`Following ${fixture.tag.name} tag.`).should("be.visible");
    cy.visit("/account-suspended");
    signIn(fixture.organizer);
    cy.request("POST", `/api/organizer/events/${fixture.draft.id}/publish`)
      .its("body.data.publicationStatus").should("equal", "published");
    signIn(fixture.student);
    cy.visit("/events");
    cy.get('button[aria-label="Notifications (1 unread)"]:visible').click();
    cy.contains('button', fixture.draft.title).should("be.visible");
    cy.request("/api/notifications").its("body.meta.unreadCount").should("equal", 1);
    signIn(fixture.otherStudent);
    cy.request("/api/notifications").its("body.data").should("be.empty");
  });

  it("UC10-UI01 / SX05-03 delivers one in-app notification to a club follower on publish", () => {
    signIn(fixture.student);
    cy.request("POST", "/api/subscriptions/clubs", { clubId: fixture.club.id, notifyEmail: true });
    signIn(fixture.organizer);
    cy.request("POST", `/api/organizer/events/${fixture.draft.id}/publish`)
      .its("body.data.publicationStatus").should("equal", "published");
    signIn(fixture.student);
    cy.request("/api/notifications").its("body.data").should((items) => {
      expect(items.some((item: { eventId: string }) => item.eventId === fixture.draft.id)).to.equal(true);
    });
    signIn(fixture.otherStudent);
    cy.request("/api/notifications").its("body.data").should("be.empty");
  });

  it("SX05-01/02 / SX06-05 delivers a club announcement and persists read actions", () => {
    signIn(fixture.organizer);
    cy.request("POST", `/api/organizer/clubs/${fixture.club.id}/members`, { userId: fixture.student.id });
    for (const subject of ["First system announcement", "Second system announcement"]) {
      cy.request("POST", `/api/organizer/clubs/${fixture.club.id}/notifications`, {
        subject,
        message: "The test club publishes a synthetic member announcement.",
        audiences: ["members"],
      }).its("status").should("be.oneOf", [200, 201]);
    }

    signIn(fixture.student);
    cy.intercept({ method: "PATCH", pathname: /\/api\/notifications\/[^/]+$/ }).as("readNotification");
    cy.visit("/events");
    cy.get('button[aria-label="Notifications (3 unread)"]:visible').click();
    cy.contains('button', "First system announcement").click();
    cy.wait("@readNotification").its("response.statusCode").should("equal", 200);
    cy.request("/api/notifications").its("body.meta.unreadCount").should("equal", 2);
    cy.reload();
    cy.get('button[aria-label="Notifications (2 unread)"]:visible').click();
    action(/^Mark all read$/).click();
    cy.get('button[aria-label="Notifications"]:visible').should("exist");
    cy.reload();
    cy.get('button[aria-label="Notifications"]:visible').should("exist");

    signIn(fixture.otherStudent);
    cy.request("/api/notifications").its("body.data").should("be.empty");
  });
});
