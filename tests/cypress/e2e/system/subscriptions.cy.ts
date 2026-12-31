import { action, eventPath, localDateTime, signIn, systemFixture, type SystemFixture } from "../../support/system";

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
    systemFixture({ clubNamePrefix: "Club Directory Fixture", tagNamePrefix: "AA Subscription" }).then((data) => { fixture = data; });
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
    const results = () => cy.get('#panel-clubs a[aria-label$=" profile"]');
    results().should("have.length.greaterThan", 1);
    cy.get('[aria-label="Search clubs by name or description"]').type(fixture.club.name);
    clubRow().should("be.visible");
    results().should("have.length", 1);
  });

  it("only returns followed clubs in the personalized directory response", () => {
    const search = `q=${encodeURIComponent(fixture.key)}&page=invalid&limit=500`;
    cy.request(`/api/clubs?${search}`).its("body.data").should((clubs) => {
      expect(clubs.map((club: { id: string }) => club.id)).to.have.members([fixture.club.id, fixture.otherClub.id]);
    });
    signIn(fixture.student);
    cy.request("POST", "/api/subscriptions/clubs", { clubId: fixture.club.id });
    cy.request(`/api/clubs?${search}&subscribedOnly=true`).its("body.data").should((clubs) => {
      expect(clubs).to.have.length(1);
      expect(clubs[0]).to.include({ id: fixture.club.id, isSubscribed: true });
    });
  });

  it("completes pending club and tag subscriptions after sign-in and clears the return parameters", () => {
    signIn(fixture.student);
    cy.intercept("POST", "/api/subscriptions/clubs").as("pendingClub");
    cy.visit(`/subscriptions?tab=clubs&pendingClub=${fixture.club.id}`);
    cy.wait("@pendingClub").its("request.body.clubId").should("equal", fixture.club.id);
    cy.location("search").should("equal", "?tab=clubs");
    cy.contains("Following club updates.").should("be.visible");
    clubRow().contains("button", /^Following$/).should("be.visible");

    cy.intercept("POST", "/api/subscriptions/tags").as("pendingTag");
    cy.visit(`/subscriptions?tab=tags&pendingTag=${fixture.tag.id}`);
    cy.wait("@pendingTag").its("request.body.tagId").should("equal", fixture.tag.id);
    cy.location("search").should("equal", "?tab=tags");
    cy.contains("Tag followed for event updates.").should("be.visible");
    tagFollow("Unfollow").should("have.attr", "aria-checked", "true");
    cy.reload();
    tagFollow("Unfollow").should("have.attr", "aria-checked", "true");
    cy.get("#tab-clubs").click();
    cy.location("search").should("equal", "?tab=clubs");
    clubRow().contains("button", /^Following$/).should("be.visible");
  });

  it("filters followed clubs and restores a tag alert preference after a rejected change", () => {
    signIn(fixture.student);
    cy.request("POST", "/api/subscriptions/clubs", { clubId: fixture.club.id, notifyEmail: true });
    cy.request("POST", "/api/subscriptions/tags", { tagId: fixture.tag.id, notifyEmail: true });
    cy.visit("/subscriptions");
    const followButton = () => cy.contains("#panel-clubs button", /^Follow$/);
    followButton().should("be.visible");
    action(/^Subscribed$/).click();
    clubRow().should("be.visible");
    followButton().should("not.exist");
    action(/^All clubs$/).click();
    followButton().should("be.visible");
    cy.get('[aria-label="Search clubs by name or description"]').type("No campus club matches this exact text");
    cy.contains("No matching clubs found").should("be.visible");
    cy.contains('[aria-label="Subscription categories"] button', "Event Tags").click();
    const filter = () => cy.get('[aria-label="Filter tags by name or description"]');
    filter().type("No taxonomy entry matches this text");
    cy.contains("No matching tags found").should("be.visible");
    action(/^Clear search$/).click();
    filter().should("have.value", "").type(fixture.tag.name);
    tagFollow("Unfollow").should("be.visible");
    action(/^Clear$/).click();
    filter().should("have.value", "");
    const alerts = () => cy.get(`[aria-label="Email alerts for ${fixture.tag.name} tag"]`);
    cy.intercept({ method: "PATCH", url: `/api/subscriptions/tags/${fixture.tag.id}`, times: 1 }, {
      statusCode: 503, body: { error: { message: "Tag preferences temporarily unavailable" } },
    }).as("failedTagPreference");
    alerts().should("have.attr", "aria-checked", "true").click();
    cy.wait("@failedTagPreference");
    cy.contains("Tag preferences temporarily unavailable").should("be.visible");
    alerts().should("have.attr", "aria-checked", "true").click();
    alerts().should("have.attr", "aria-checked", "false");
    cy.reload();
    alerts().should("have.attr", "aria-checked", "false");
  });

  it("keeps digest edits after a save error and retries a failed digest preview", () => {
    signIn(fixture.student);
    cy.visit("/subscriptions");
    const error = { statusCode: 503, body: { error: { message: "Digest service unavailable" } } };
    cy.intercept({ method: "PATCH", url: "/api/subscriptions/digest", times: 1 }, error).as("failedSave");
    cy.get("#digest-frequency").select("off");
    action(/^Save settings$/).click();
    cy.wait("@failedSave");
    cy.contains("Digest service unavailable").should("be.visible");
    cy.get("#digest-frequency").should("have.value", "off");
    action(/^Save settings$/).click();
    cy.contains("Digest preferences saved.").should("be.visible");

    cy.intercept({ method: "GET", url: "/api/subscriptions/digest/preview", times: 1 }, error).as("failedPreview");
    action(/^View full template$/).click();
    cy.wait("@failedPreview");
    const preview = () => cy.get('dialog[open][aria-label="Email digest preview"]');
    preview().should("contain.text", "Digest service unavailable");
    cy.press(Cypress.Keyboard.Keys.ESC);
    preview().should("not.exist");
    action(/^View full template$/).click();
    preview().should("contain.text", "No upcoming events");
    preview().within(() => action(/^Close$/).click());
    cy.reload();
    cy.get("#digest-frequency").should("have.value", "off");
  });

  it("dispatches a tag-only digest once per date and bypasses students who opted out", () => {
    const date = localDateTime(fixture.startAt).slice(0, 10);
    const digest = `/api/cron/email-digest?date=${date}`;
    signIn(fixture.student);
    cy.request("POST", "/api/subscriptions/tags", { tagId: fixture.tag.id, notifyEmail: true });
    cy.request("PATCH", "/api/subscriptions/digest", { frequency: "daily", drlOnly: false });
    signIn(fixture.otherStudent);
    cy.request("POST", "/api/subscriptions/tags", { tagId: fixture.tag.id, notifyEmail: true });
    cy.request("PATCH", "/api/subscriptions/digest", { frequency: "off", drlOnly: false });
    cy.request({ method: "PATCH", url: "/api/subscriptions/digest", failOnStatusCode: false, body: { frequency: "monthly" } })
      .its("status").should("equal", 400);
    cy.request(digest).its("body.data.skipped").should("equal", false);
    cy.request(digest).its("body.data").should("include", { skipped: true, recipientCount: 0 });
    cy.task<Array<{ templateType: string; status: string }>>("listSystemEmailDeliveries", fixture.student.email)
      .should((rows) => {
        const deliveries = rows.filter((row) => row.templateType === "event_digest");
        expect(deliveries).to.have.length(1);
        expect(deliveries[0].status).to.equal("sent");
      });
    cy.task<Array<{ templateType: string }>>("listSystemEmailDeliveries", fixture.otherStudent.email)
      .should((rows) => expect(rows.some((row) => row.templateType === "event_digest")).to.equal(false));
  });

  it("restores the saved alert preference after a failed update and retries unfollowing", () => {
    signIn(fixture.student);
    cy.request("POST", "/api/subscriptions/clubs", { clubId: fixture.club.id, notifyEmail: true });
    cy.visit("/subscriptions");
    const url = `/api/subscriptions/clubs/${fixture.club.id}`;
    const error = { statusCode: 503, body: { error: { code: "UNAVAILABLE", message: "Subscription service unavailable" } } };
    cy.intercept({ method: "PATCH", url, times: 1 }, error).as("failedPreference");
    const alerts = () => clubRow().find('[role="switch"]');
    alerts().should("have.attr", "aria-checked", "true").click();
    cy.wait("@failedPreference");
    cy.contains("Subscription service unavailable").should("be.visible");
    alerts().should("have.attr", "aria-checked", "true").click();
    alerts().should("have.attr", "aria-checked", "false");
    cy.reload();
    alerts().should("have.attr", "aria-checked", "false");

    cy.intercept({ method: "DELETE", url, times: 1 }, error).as("failedUnfollow");
    clubRow().contains("button", /^Following$/).click();
    action(/^Unfollow$/).click();
    cy.wait("@failedUnfollow");
    cy.contains("dialog", "Subscription service unavailable").should("be.visible");
    action(/^Unfollow$/).click();
    clubRow().contains("button", /^Follow$/).should("be.visible");
    cy.request("/api/subscriptions").its("body.data.clubs").should((clubs) => {
      expect(clubs.some((entry: { clubId: string }) => entry.clubId === fixture.club.id)).to.equal(false);
    });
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
      expect(rows.some((row) => row.templateType === "event_digest" && row.status === "sent")).to.equal(true);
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

  it("persists email alerts and unfollowing through the public club profile", () => {
    signIn(fixture.student);
    cy.visit(`/clubs/${fixture.club.slug}`);
    cy.contains("h1", fixture.club.name).should("be.visible");
    action(/^Follow$/).click();
    cy.contains(`Following ${fixture.club.name}.`).should("be.visible");
    const emailAlerts = () => cy.get(`button[role="switch"][aria-label="Email alerts for ${fixture.club.name}"]`);
    emailAlerts().should("have.attr", "aria-checked", "true").click();
    cy.contains(`Email alerts paused for ${fixture.club.name}.`).should("be.visible");
    cy.reload();
    emailAlerts().should("have.attr", "aria-checked", "false");
    action(/^Past events$/).click();
    cy.contains(fixture.archived.title).should("be.visible");
    action(/^Upcoming events$/).click();
    cy.contains(fixture.upcoming.title).should("be.visible");
    action(/^Following$/).click();
    cy.get("dialog").within(() => action(/^Unfollow$/).click());
    cy.contains(`Unfollowed ${fixture.club.name}.`).should("be.visible");
    cy.request("/api/subscriptions").its("body.data.clubs").should((clubs) => {
      expect(clubs.some((entry: { clubId: string }) => entry.clubId === fixture.club.id)).to.equal(false);
    });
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
