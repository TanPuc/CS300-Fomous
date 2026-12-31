import { action, localDateTime, signIn, systemFixture, type SystemFixture } from "../../support/system";

describe("Club management browser workflows", () => {
  let fixture: SystemFixture;
  const clubPath = () => `/organizer/clubs/${fixture.club.id}`;

  beforeEach(() => {
    systemFixture().then((value) => { fixture = value; });
  });

  it("saves a club profile and shows the updated information on the public page", () => {
    const description = `Member-led campus workshops ${fixture.key}`;
    signIn(fixture.organizer);
    cy.visit(clubPath());
    action("Club Profile").click();
    cy.location("search").should("include", "tab=profile");
    cy.get("#prof-desc").clear().type(description);
    cy.get("#prof-website").clear().type("https://example.test/workshops");
    cy.get("#prof-email").clear().type("robotics@example.test");
    action("Save Club Profile").click();
    cy.contains('[role="status"]', "Saved club profile changes.").should("be.visible");
    cy.contains("a", "View Public Page").click();
    cy.contains("main", description).should("be.visible");
    cy.get('a[href="https://example.test/workshops"]').should("be.visible");
  });

  it("adds, edits and removes a student through the roster dialogs", () => {
    signIn(fixture.organizer);
    cy.visit(clubPath());
    action(/Add Student/).click();
    cy.get("#add-student-search").type(fixture.student.email);
    cy.contains("dialog button", fixture.student.name).click();
    cy.get("#add-student-title-input").type("Logistics");
    cy.get("#add-student-notes").type("Campus induction");
    action("Add to Roster").click();
    cy.contains('[role="status"]', `Added ${fixture.student.name}`).should("be.visible");
    cy.get("#roster-search").type(fixture.student.name);
    cy.contains("tr:visible", fixture.student.name).within(() => {
      cy.contains("Logistics").should("be.visible");
      action("Edit Title").click();
    });
    cy.get("#edit-member-role-title").clear().type("Coordinator");
    action("Save Changes").click();
    cy.contains("tr:visible", fixture.student.name).within(() => {
      cy.contains("Coordinator").should("be.visible");
      action(/^Remove$/).click();
    });
    cy.contains("dialog h2", `Remove ${fixture.student.name}?`).should("be.visible");
    action("Remove Member").click();
    cy.contains('[role="status"]', `Removed ${fixture.student.name}`).should("be.visible");
    cy.contains("tr:visible", fixture.student.name).should("not.exist");
  });

  it("handles concurrent roster additions and removals without duplicating a membership", () => {
    const members = `/api/organizer/clubs/${fixture.club.id}/members`;
    signIn(fixture.organizer);
    cy.visit(clubPath());
    action(/Add Student/).click();
    cy.get("#add-student-search").type(fixture.student.email);
    cy.contains("dialog button", fixture.student.name).click();
    cy.request("POST", members, { userId: fixture.student.id }).its("body.data.membershipId").then((id) => {
      action("Add to Roster").click();
      cy.contains("dialog", "This student is already in the club member roster.").should("be.visible");
      cy.get("dialog").within(() => action(/^Cancel$/).click());
      cy.reload();
      const row = () => cy.contains("tr:visible", fixture.student.name);
      row().within(() => action("Edit Title").click());
      cy.get("#edit-member-role-title").type("Coordinator");
      cy.request("DELETE", `${members}/${id}`).its("body.ok").should("equal", true);
      cy.get("dialog").within(() => action("Save Changes").click());
      cy.contains("dialog", "Member record not found.").should("be.visible");
      cy.get("#edit-member-role-title").should("have.value", "Coordinator");
      cy.get("dialog").within(() => action(/^Cancel$/).click());
      row().within(() => action(/^Remove$/).click());
      action("Remove Member").click();
      cy.contains("dialog", "Member record not found.").should("be.visible");
      cy.reload();
      cy.contains("tr:visible", fixture.student.name).should("not.exist");
    });
  });

  it("rejects an insecure club website and saves the corrected profile", () => {
    const name = `Robotics Workshop Society ${fixture.key}`;
    signIn(fixture.organizer);
    cy.visit(`${clubPath()}?tab=profile`);
    cy.get("#prof-name").clear().type(name);
    cy.get("#prof-website").clear().type("http://example.test/workshops");
    cy.intercept("PATCH", `/api/organizer/clubs/${fixture.club.id}`).as("saveProfile");
    action("Save Club Profile").click();
    cy.wait("@saveProfile").its("response.statusCode").should("equal", 400);
    cy.contains('[role="alert"]', "Please fix the highlighted club fields.").should("be.visible");
    cy.get("#prof-name").should("have.value", name);
    cy.get("#prof-website").clear().type("https://example.test/workshops");
    action("Save Club Profile").click();
    cy.wait("@saveProfile").its("response.body.data").should("include", { name, websiteUrl: "https://example.test/workshops" });
    cy.contains('[role="status"]', "Saved club profile changes.").within(() => action("Dismiss").click());
    action("Members Roster").click();
    cy.location("search").should("equal", "");
  });

  it("filters the roster and downloads matching members as CSV", () => {
    const members = `/api/organizer/clubs/${fixture.club.id}/members`;
    signIn(fixture.organizer);
    cy.request("POST", members, { userId: fixture.student.id, memberTitle: "Outreach Lead" });
    cy.visit(clubPath());
    action("Organizers").click();
    cy.contains("tr:visible", fixture.organizer.name).should("be.visible");
    cy.contains("tr:visible", fixture.student.name).should("not.exist");
    action(/^All$/).click();
    cy.get("#roster-search").type("Outreach Lead");
    cy.contains("tr:visible", fixture.student.name).should("be.visible");
    cy.contains("tr:visible", fixture.organizer.name).should("not.exist");
    cy.contains("a", "Export CSV").invoke("attr", "href").then((href) => {
      expect(href).to.contain("format=csv");
      cy.request(href!).then(({ headers, body }) => {
        expect(headers["content-type"]).to.include("text/csv");
        expect(body).to.include(fixture.student.email).and.to.include("Outreach Lead");
        expect(body).not.to.include(fixture.organizer.email);
      });
    });
    cy.get("#roster-search").clear().type("No matching roster entry");
    cy.contains("No members match your filter").should("be.visible");
  });

  it("reports an invalid logo and saves a replacement through the club profile", () => {
    signIn(fixture.organizer);
    cy.visit(`${clubPath()}?tab=profile`);
    cy.intercept("POST", "/api/media/upload").as("uploadLogo");
    const upload = () => cy.get("#prof-logo").siblings('input[type="file"]');
    upload().selectFile({ contents: Cypress.Buffer.from("corrupt"), fileName: "invalid.png", mimeType: "image/png" }, { force: true });
    cy.wait("@uploadLogo").its("response.body.error.code").should("equal", "INVALID_IMAGE");
    cy.contains("This image could not be processed.").should("be.visible");
    cy.document().then((document) => {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 128;
      const drawing = canvas.getContext("2d")!;
      drawing.fillStyle = "#005baa";
      drawing.fillRect(0, 0, 128, 128);
      const contents = Cypress.Buffer.from(canvas.toDataURL("image/png").split(",")[1], "base64");
      upload().selectFile({ contents, fileName: "club-logo.png", mimeType: "image/png" }, { force: true });
    });
    cy.wait("@uploadLogo").then(({ response }) => {
      expect(response?.statusCode, JSON.stringify(response?.body)).to.equal(201);
      const url = response?.body.data.url as string;
      cy.get("#prof-logo").should("have.value", url);
      action("Save Club Profile").click();
      cy.contains("Saved club profile changes.").should("be.visible");
      cy.reload();
      cy.get("#prof-logo").should("have.value", url);
      cy.request(url).its("headers.content-type").should("include", "image/");
    });
  });

  it("sends a member announcement through SMTP and records the delivery in history", () => {
    const subject = `Club workshop update ${fixture.key}`;
    signIn(fixture.organizer);
    cy.request("POST", `/api/organizer/clubs/${fixture.club.id}/members`, { userId: fixture.student.id });
    cy.visit(clubPath());
    action("Notify Club").click();
    cy.location("search").should("include", "tab=notifications");
    cy.get("#notif-subject").type(subject);
    cy.get("#notif-message").type("Bring a laptop to the workshop.");
    cy.intercept("POST", `/api/organizer/clubs/${fixture.club.id}/notifications`).as("sendAnnouncement");
    action("Send Notification (2)").should("be.enabled").click();
    cy.wait("@sendAnnouncement").its("response.body.emailDelivery").should("include", {
      recipientCount: 2, sentCount: 2, failedCount: 0,
    });
    cy.contains('[role="status"]', "Notification dispatched to 2 recipient(s)").should("be.visible");
    cy.contains("tr:visible", subject).should("be.visible");
  });

  it("records a rejected SMTP recipient without losing the other deliveries", () => {
    const subject = `Mixed recipient update ${fixture.key}`;
    const clubApi = `/api/organizer/clubs/${fixture.club.id}`;
    signIn(fixture.organizer);
    cy.request("POST", `${clubApi}/members`, { userId: fixture.student.id });
    cy.request("POST", `${clubApi}/members`, { userId: fixture.otherStudent.id });
    cy.request("POST", `${clubApi}/notifications`, {
      subject, message: "The venue for this fixture announcement has changed.", audiences: ["members"],
    }).its("body.emailDelivery").should("include", { recipientCount: 3, sentCount: 2, failedCount: 1 });
    for (const [email, status] of [[fixture.otherStudent.email, "failed"], [fixture.student.email, "sent"]]) {
      cy.task<Array<{ subject: string; status: string; templateType: string }>>("listSystemEmailDeliveries", email)
        .should((rows) => {
          const delivery = rows.find((row) => row.templateType === "club_announcement" && row.subject.includes(subject));
          expect(delivery?.status).to.equal(status);
        });
    }
  });

  it("uses event registrants as the only announcement audience and excludes followers", () => {
    const clubApi = `/api/organizer/clubs/${fixture.club.id}`;
    const subject = `Workshop reminder ${fixture.key}`;
    signIn(fixture.student);
    cy.request("POST", "/api/events/register", { eventId: fixture.upcoming.id });
    signIn(fixture.otherStudent);
    cy.request("POST", "/api/subscriptions/clubs", { clubId: fixture.club.id, notifyEmail: true });
    signIn(fixture.organizer);
    cy.visit(`${clubPath()}?tab=notifications`);
    cy.contains("label", /^Event Registrants$/).find("input").should("be.disabled");
    cy.get("#notif-event").select(fixture.upcoming.id);
    cy.get("#notif-subject").should("have.value", `Update: ${fixture.upcoming.title}`).clear().type(subject);
    cy.contains("label", /^Club Members$/).find("input").uncheck();
    cy.contains("label", /^Club Followers$/).find("input").uncheck();
    cy.contains("label", /^Event Registrants$/).find("input").check();
    cy.get("#notif-message").type("Bring your student ID and attend at the scheduled time.");
    cy.intercept("POST", `${clubApi}/notifications`).as("sendToRegistrants");
    action("Send Notification (1)").should("be.enabled").click();
    cy.wait("@sendToRegistrants").should(({ request, response }) => {
      expect(request.body).to.include({ eventId: fixture.upcoming.id, subject });
      expect(request.body.audiences).to.deep.equal(["registrants"]);
      expect(response?.body.emailDelivery).to.include({ sentCount: 1, failedCount: 0 });
    });
    cy.contains("tr", subject).should("contain.text", fixture.upcoming.title);
    signIn(fixture.student);
    cy.request("/api/notifications").its("body.data").should((items) => {
      expect(items.some((entry: { title: string }) => entry.title.includes(subject))).to.equal(true);
    });
    signIn(fixture.otherStudent);
    cy.request("/api/notifications").its("body.data").should((items) => {
      expect(items.some((entry: { title: string }) => entry.title.includes(subject))).to.equal(false);
    });
  });

  it("creates and edits a club from the admin directory", () => {
    const name = `Lab Volunteers ${fixture.key}`;
    signIn(fixture.admin);
    cy.visit("/admin?tab=clubs");
    action("+ Create Club").click();
    cy.get("#club-name").type(name);
    cy.get("#club-slug").should("have.value", `lab-volunteers-${fixture.key}`);
    cy.get("#club-description").type("Campus volunteers and mentoring.");
    cy.get("#club-org-search").type(fixture.otherOrganizer.email);
    cy.contains("dialog", fixture.otherOrganizer.name).within(() => action(/^Assign$/).click());
    cy.get(`button[aria-label="Remove ${fixture.otherOrganizer.name} as organizer"]`).should("be.visible");
    cy.get("dialog").within(() => action(/^Create Club$/).click());
    cy.contains(`Created club "${name}"`).should("be.visible");

    cy.get("#admin-club-search").type(name);
    cy.contains("tr:visible", name).within(() => action("Edit & Organizers").click());
    cy.get("#club-website").type("https://example.test/volunteer");
    action("Save Changes").click();
    cy.contains(`Updated club "${name}"`).should("be.visible");
    cy.visit(`/clubs/lab-volunteers-${fixture.key}`);
    cy.get('a[href="https://example.test/volunteer"]').should("be.visible");
  });

  it("promotes an existing member to organizer only when the admin enables promotion", () => {
    signIn(fixture.organizer);
    cy.request("POST", `/api/organizer/clubs/${fixture.club.id}/members`, { userId: fixture.student.id });
    signIn(fixture.admin);
    cy.visit("/admin?tab=clubs");
    cy.get("#admin-club-search").type(fixture.club.name);
    cy.contains("tr:visible", fixture.club.name).within(() => action("Edit & Organizers").click());
    cy.get("dialog").within(() => {
      const promote = () => cy.contains("label", /Promote selected students/).find("input");
      promote().uncheck();
      cy.get("#club-org-search").type(fixture.student.email);
      action(/^Assign$/).click();
      cy.contains("This user currently has the Student role.").should("be.visible");
      promote().check();
      action(/^Assign$/).click();
      const remove = () => cy.get(`button[aria-label="Remove ${fixture.student.name} as organizer"]`);
      remove().should("be.visible").click();
      remove().should("not.exist");
      action("Close").click();
    });
    cy.request(`/api/admin/club-audit-logs?search=${encodeURIComponent(fixture.student.email)}`).its("body.items").should((entries) => {
      expect(entries.map((entry: { action: string }) => entry.action)).to.include.members(["organizer_assigned", "organizer_removed"]);
    });
  });

  it("requires a reason to suspend a club and restores its visibility on reactivation", () => {
    signIn(fixture.admin);
    cy.visit("/admin?tab=clubs");
    cy.get("#admin-club-search").type(fixture.club.name);
    cy.contains("tr:visible", fixture.club.name).within(() => action(/^Suspend$/).click());
    action("Suspend Club").should("be.disabled");
    cy.get("#club-moderation-reason").type("Verification has expired.");
    action("Suspend Club").click();
    cy.contains("tr:visible", fixture.club.name).within(() => {
      cy.contains("Suspended").should("be.visible");
      action(/^Reactivate$/).click();
    });
    action("Reactivate Club").click();
    cy.contains("tr:visible", fixture.club.name).within(() => cy.contains("Verified").should("be.visible"));
    cy.visit(`/clubs/${fixture.club.slug}`);
    cy.contains("h1", fixture.club.name).should("be.visible");
  });

  it("proposes a club from My Clubs and keeps it private until admin approval", () => {
    const name = `Engineering Society ${fixture.key}`;
    const slug = `engineering-society-${fixture.key}`;
    signIn(fixture.organizer);
    cy.visit("/organizer");
    action("My Clubs").click();
    cy.location("search").should("include", "section=clubs");
    cy.contains("article:visible", fixture.club.name).within(() => {
      cy.contains("a", "Manage Roster").should("have.attr", "href", `${clubPath()}?tab=members`);
    });
    action("+ Propose Club").click();
    cy.get("#prop-club-name").type(name);
    cy.get("#prop-club-slug").should("have.value", slug);
    cy.get("#prop-club-email").type("engineering@example.test");
    cy.get("#prop-club-desc").type("Hands-on engineering workshops.");
    action("Submit for Approval").click();
    cy.contains('[role="status"]', `Submitted "${name}"`).should("be.visible");
    cy.contains("article:visible", name).should("contain.text", "Pending");
    cy.request({ url: `/api/clubs/${slug}`, failOnStatusCode: false }).its("status").should("equal", 404);
    cy.contains("article:visible", name).contains("a", "Notify Club").click();
    cy.contains('[role="status"]', "Pending verification:").should("be.visible");
    cy.contains("Pending clubs cannot send notifications until verified by an administrator.").should("be.visible");
    cy.contains("a", "+ Create Event").click();
    cy.get("#event-club option").contains(name).invoke("val").then((clubId) => {
      cy.get("#event-club").select(String(clubId));
    });
    cy.contains("This club is currently pending approval.").should("be.visible");
    cy.get("#event-title").type(`Pending club workshop ${fixture.key}`);
    cy.get("#event-description").type("Hands-on session for the new club.");
    cy.get("#event-location-name").type("Lab A");
    cy.get("#event-start").type(localDateTime(fixture.startAt));
    cy.get("#event-end").type(localDateTime(fixture.endAt));
    action(fixture.tag.name).click();
    action(/^Publish$/).click();
    action("Confirm & publish").click();
    cy.contains("Only verified clubs can publish events.").should("be.visible");
    cy.intercept("POST", "/api/organizer/events").as("savePendingDraft");
    action("Save as draft").click();
    cy.wait("@savePendingDraft").its("response.body.data.publicationStatus").should("equal", "draft");

    cy.location("pathname").should("match", /^\/organizer\/events\/[\da-f-]+$/);
    cy.visit("/account-suspended");
    signIn(fixture.admin);
    cy.visit("/admin?tab=clubs");
    cy.get("#admin-club-search").type(name);
    cy.contains("tr:visible", name).within(() => action(/^Approve$/).click());
    action("Approve & Verify").click();
    cy.contains("tr:visible", name).should("contain.text", "Verified");
    cy.visit(`/clubs/${slug}`);
    cy.contains("h1", name).should("be.visible");
  });

  it("rejects a pending proposal and shows the organizer the recorded reason", () => {
    const name = `Proposed robotics society ${fixture.key}`;
    const slug = `proposed-robotics-${fixture.key}`;
    const reason = "The proposal duplicates an existing campus club.";
    signIn(fixture.organizer);
    cy.request("POST", "/api/organizer/clubs", {
      name, slug, description: "Robotics workshops and student-led campus projects.",
      contactEmail: fixture.organizer.email,
    }).its("body.data").then(({ id }) => {
      signIn(fixture.admin);
      cy.visit("/admin?tab=clubs");
      cy.get("#admin-club-search").type(name);
      cy.contains("tr:visible", name).within(() => action(/^Reject$/).click());
      action("Reject Proposal").should("be.disabled");
      cy.get("#club-moderation-reason").type(reason);
      cy.intercept("PATCH", `/api/admin/clubs/${id}`).as("rejectProposal");
      action("Reject Proposal").click();
      cy.wait("@rejectProposal").then(({ response }) => {
        expect(response?.statusCode).to.equal(200);
        expect(response?.body.data).to.equal(null);
        expect(response?.body.emailDelivery.sentCount).to.equal(1);
      });
      cy.contains("tr:visible", name).should("not.exist");
    });
    // Leave the admin workspace before changing the session used by its background requests.
    cy.visit("/account-suspended");
    signIn(fixture.organizer);
    cy.request("/api/notifications").its("body.data").should((items: Array<{ type: string; title: string; body: string }>) => {
      const notice = items.find((entry) => entry.type === "club_rejected" && entry.title.includes(name));
      expect(notice?.body, "organizer's rejection notification").to.be.a("string").and.include(reason);
    });
    cy.request({ url: `/api/clubs/${slug}`, failOnStatusCode: false }).its("status").should("equal", 404);
  });

  it("filters My Events and deletes a draft from the dashboard confirmation", () => {
    signIn(fixture.organizer);
    cy.visit("/organizer");
    cy.get("#org-event-search").type(fixture.key);
    action(/^Drafts$/).click();
    cy.contains("tr:visible", fixture.upcoming.title).should("not.exist");
    cy.contains("tr:visible", fixture.draft.title).within(() => action(/^Delete$/).click());
    cy.contains("dialog h2", "Delete this event?").should("be.visible");
    cy.get("dialog").within(() => action(/^Delete event$/).click());
    cy.contains('[role="status"]', `Deleted "${fixture.draft.title}"`).should("be.visible");
    cy.contains("tr:visible", fixture.draft.title).should("not.exist");
  });

  it("publishes and cancels an event through My Events and records the reason", () => {
    signIn(fixture.organizer);
    const query = new URLSearchParams({ clubId: fixture.club.id, search: fixture.draft.title });
    cy.visit(`/organizer?${query}`);
    const row = () => cy.contains("tr:visible", fixture.draft.title);
    row().within(() => action(/^Publish$/).click());
    action("Confirm & publish").click();
    cy.contains('[role="status"]', `Published "${fixture.draft.title}" to the student feed.`).should("be.visible");
    cy.request(`/api/events/${fixture.draft.slug}`).its("body.data.title").should("equal", fixture.draft.title);

    row().within(() => action(/^Cancel$/).click());
    cy.get("#cancel-event-reason").type("Workshop venue is unavailable.");
    cy.get("dialog").within(() => action(/^Cancel event$/).click());
    cy.contains('[role="status"]', `Cancelled "${fixture.draft.title}".`).should("be.visible");
    row().should("contain.text", "Cancelled");
    cy.request(`/api/organizer/events/${fixture.draft.id}`).its("body.data.publicationStatus").should("equal", "cancelled");
    signIn(fixture.admin);
    cy.request(`/api/admin/event-audit-logs?search=${encodeURIComponent(fixture.draft.title)}&action=cancelled`)
      .its("body.items.0.reason").should("equal", "Workshop venue is unavailable.");
  });
});
