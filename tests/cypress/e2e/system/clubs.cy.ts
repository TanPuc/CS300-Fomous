import { action, signIn, systemFixture, type SystemFixture } from "../../support/system";

describe("Club directory, organizer roster and admin approval", () => {
  let fixture: SystemFixture;
  const organizerClubs = "/api/organizer/clubs";
  const adminClubs = "/api/admin/clubs";
  const members = () => `${organizerClubs}/${fixture.club.id}/members`;

  beforeEach(() => {
    systemFixture().then((data) => { fixture = data; });
  });

  it("SX06-01 / UC12-UI06 / SX08-01 approves one club proposal and rejects another with an audit reason", () => {
    signIn(fixture.organizer);
    const proposal = (suffix: string) => cy.request("POST", organizerClubs, {
      name: `System proposal ${suffix} ${fixture.key}`,
      slug: `system-proposal-${suffix}-${fixture.key}`,
    }).its("body.data");

    proposal("approve").then((approved) => {
      expect(approved.status).to.equal("pending");
      cy.request({ url: `/api/clubs/${approved.slug}`, failOnStatusCode: false }).its("status").should("equal", 404);
      proposal("reject").then((rejected) => {
        signIn(fixture.admin);
        cy.request("PATCH", `${adminClubs}/${approved.id}`, { action: "approve" }).its("body.data.status").should("equal", "verified");
        cy.request({ method: "PATCH", url: `${adminClubs}/${rejected.id}`, body: { action: "reject" }, failOnStatusCode: false })
          .its("status").should("equal", 400);
        const reason = "Synthetic rejected proposal";
        cy.request("PATCH", `${adminClubs}/${rejected.id}`, { action: "reject", reason }).its("status").should("equal", 200);
        cy.request(`/api/admin/club-audit-logs?search=${encodeURIComponent(rejected.name)}`).its("body.items")
          .should((items) => expect(items.some((item: { reason: string }) => item.reason === reason)).to.equal(true));
        cy.clearCookie("__session");
        cy.visit(`/clubs/${approved.slug}`);
        cy.contains("h1", approved.name).should("be.visible");
        cy.request({ url: `/api/clubs/${rejected.slug}`, failOnStatusCode: false }).its("status").should("equal", 404);
      });
    });
  });

  it("SX06-02 updates the organizer's assigned club profile on the public page", () => {
    const description = "Updated public description for the synthetic campus club.";
    signIn(fixture.organizer);
    cy.request("PATCH", `${organizerClubs}/${fixture.club.id}`, { description, websiteUrl: "https://example.test/club" })
      .its("status").should("equal", 200);
    cy.clearCookie("__session");
    cy.visit(`/clubs/${fixture.club.slug}`);
    cy.contains("main", description).should("be.visible");
    cy.get('a[href="https://example.test/club"]').should("exist");
  });

  it("SX06-03/04 adds, edits and removes a member while rejecting duplicates", () => {
    signIn(fixture.organizer);
    cy.request("POST", members(), { userId: fixture.student.id, memberTitle: "Member" })
      .its("body.data.membershipId").then((membershipId) => {
        cy.request({ method: "POST", url: members(), body: { userId: fixture.student.id }, failOnStatusCode: false })
          .its("status").should("equal", 409);
        cy.request("PATCH", `${members()}/${membershipId}`, { memberTitle: "Coordinator" })
          .its("body.data.memberTitle").should("equal", "Coordinator");
        cy.request("GET", `${members()}?search=${encodeURIComponent(fixture.student.email)}`)
          .its("body.data.0.memberTitle").should("equal", "Coordinator");
        cy.request("DELETE", `${members()}/${membershipId}`).its("body.ok").should("equal", true);
        cy.request("GET", `${members()}?search=${encodeURIComponent(fixture.student.email)}`)
          .its("body.data").should("be.empty");
      });
  });

  it("SX08-02 assigns and removes a second organizer for a club", () => {
    const url = `${adminClubs}/${fixture.club.id}/organizers`;
    const body = { userId: fixture.otherOrganizer.id };
    signIn(fixture.admin);
    cy.request("POST", url, body).its("status").should("equal", 200);
    signIn(fixture.otherOrganizer);
    cy.request(members()).its("status").should("equal", 200);
    signIn(fixture.admin);
    cy.request("DELETE", `${url}?userId=${fixture.otherOrganizer.id}`).its("status").should("equal", 200);
    signIn(fixture.otherOrganizer);
    cy.request({ url: members(), failOnStatusCode: false }).its("status").should("be.oneOf", [403, 404]);
  });

  it("SX04-02 / SX06-04 / SX08-03 hides a suspended club and blocks roster writes until reactivation", () => {
    const url = `${adminClubs}/${fixture.club.id}`;
    signIn(fixture.admin);
    cy.request("PATCH", url, { action: "suspend", reason: "Synthetic club suspension" })
      .its("body.data.status").should("equal", "suspended");
    cy.clearCookie("__session");
    cy.request({ url: `/api/clubs/${fixture.club.slug}`, failOnStatusCode: false }).its("status").should("equal", 404);
    signIn(fixture.organizer);
    cy.request({ method: "POST", url: members(), body: { userId: fixture.student.id }, failOnStatusCode: false })
      .its("status").should("be.oneOf", [403, 409]);
    cy.visit(`/organizer/clubs/${fixture.club.id}`);
    cy.contains('[role="alert"]', "Synthetic club suspension").should("be.visible");
    action(/Add Student/).should("be.disabled");
    cy.contains("a", "+ Create Event").should("not.exist");
    action("Club Profile").click();
    action("Save Club Profile").should("be.disabled");
    action("Notify Club").click();
    cy.contains("Suspended clubs cannot send notifications until reactivated.").should("be.visible");
    cy.request({
      method: "POST",
      url: "/api/organizer/events",
      body: {
        title: "Draft for suspended club", clubId: fixture.club.id, mode: "draft",
        startAt: fixture.startAt, endAt: fixture.endAt,
      },
      failOnStatusCode: false,
    }).its("body.error.code").should("equal", "CLUB_SUSPENDED");
    signIn(fixture.admin);
    cy.request("PATCH", url, { action: "reactivate" }).its("body.data.status").should("equal", "verified");
    cy.visit(`/clubs/${fixture.club.slug}`);
    cy.contains("h1", fixture.club.name).should("be.visible");
  });

  it("SX08-04 rejects a duplicate active club slug", () => {
    signIn(fixture.admin);
    cy.request({ method: "POST", url: adminClubs, body: { name: "Duplicate slug fixture", slug: fixture.club.slug }, failOnStatusCode: false })
      .its("status").should("be.oneOf", [400, 409]);
    cy.visit(`/clubs/${fixture.club.slug}`);
    cy.contains("h1", fixture.club.name).should("be.visible");
  });

  it("SX09-01 filters event moderation results by publication state", () => {
    signIn(fixture.admin);
    cy.visit("/admin?tab=events");
    cy.get("#admin-event-search").type(fixture.key);
    action(/^Drafts$/).click();
    cy.contains("#panel-events", fixture.draft.title).should("be.visible");
    cy.contains("#panel-events", fixture.upcoming.title).should("not.exist");
    action(/^Published$/).click();
    cy.contains("#panel-events", fixture.upcoming.title).should("be.visible");
    cy.contains("#panel-events", fixture.draft.title).should("not.exist");
  });

  it("SX08-01 / UC12-UI01 denies non-admin access to admin club and user APIs", () => {
    signIn(fixture.student);
    cy.request({ url: adminClubs, failOnStatusCode: false }).its("status").should("equal", 403);
    cy.request({ url: "/api/admin/users", failOnStatusCode: false }).its("status").should("equal", 403);
    signIn(fixture.organizer);
    cy.request({ url: adminClubs, failOnStatusCode: false }).its("status").should("equal", 403);
  });
});
