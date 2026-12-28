import { action, eventPath, localDateTime, managerPath, signIn, systemFixture, type SystemFixture } from "../../support/system";

describe("Organizer event management and administrator moderation", () => {
  let fixture: SystemFixture;
  const organizerEvents = "/api/organizer/events";
  const eventApi = (event: SystemFixture["upcoming"]) => `${organizerEvents}/${event.id}`;

  beforeEach(() => {
    systemFixture().then((data) => { fixture = data; });
  });

  function createForm(title: string) {
    signIn(fixture.organizer);
    cy.visit("/organizer/events/new");
    cy.get("#event-club").should("have.value", fixture.club.id);
    cy.get("#event-title").type(title);
  }

  function eventFields(event: SystemFixture["upcoming"]) {
    return {
      title: event.title,
      description: "Synthetic campus event for system testing.",
      clubId: fixture.club.id,
      startAt: fixture.startAt,
      endAt: fixture.endAt,
      locationName: event.venue,
      tagIds: [fixture.tag.id],
    };
  }

  it("UC14-UI01 previews and saves a scheduled draft without publishing it", () => {
    const title = `Complete system draft ${fixture.key}`;
    createForm(title);
    cy.get("#event-description").type("Synthetic announcement for the system test.");
    cy.get("#event-start").type(localDateTime(fixture.startAt));
    cy.get("#event-end").type(localDateTime(fixture.endAt));
    cy.get("#event-deadline").type(localDateTime(new Date(Date.parse(fixture.startAt) - 3_600_000).toISOString()));
    cy.get("#event-location-name").type("System Hall");
    cy.get("#event-capacity").type("80");
    action(fixture.tag.name).click();
    cy.contains("label", "This event gives ĐRL").click();
    action(/Select Mục/).click();
    cy.get('[aria-label="Filter ĐRL subcategories"]').type("3.1");
    cy.contains(/^3\.1$/).click();
    cy.get("#event-drl-points").invoke("val").should((value) => expect(Number(value)).to.be.greaterThan(0));
    cy.intercept("POST", "/api/media/upload").as("uploadBanner");
    cy.get('input[type="file"]').first().selectFile({
      contents: Cypress.Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAKAAAAAyCAIAAABUA0cyAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAA+0lEQVR4nO2VAQ3AIADDUDcV1zxNV/E0400qgKwUTp5K7h3h4CeQKNhLEAv2EsQnOv/7EfyDiztQMD9TZrHg4g4UzM+UWSy4uAMF8zNlFgsu7kDB/EyZxYKLO1AwP1NmseDiDhTMz5RZLLi4AwXzM2UWCy7uQMH8TJnFgos7UDA/U2ax4OIOFMzPlFksuLgDBfMzZRYLLu5AwfxMmcWCiztQMD9TZrHg4g4UzM+UWSy4uAMF8zNlFgsu7kDB/EyZxYKLO1AwP1NmseDiDhTMz5RZLLi4AwXzM2UWCy7uQMH8TJnFgos7UDA/U2ax4OIOFMzPlFksuLiDT3kB+a7ulU3nv78AAAAASUVORK5CYII=",
        "base64",
      ),
      fileName: "system-banner.png",
      mimeType: "image/png",
    }, { force: true });
    cy.wait("@uploadBanner").its("response.body.data.url").should("include", "/api/media/");
    cy.get('[aria-label="Live card preview"]').should("contain.text", title)
      .and("contain.text", "System Hall");
    cy.intercept("POST", organizerEvents).as("saveDraft");
    action(/^Save as draft$/i).click();
    cy.wait("@saveDraft").then(({ response }) => {
      expect(response?.statusCode).to.equal(201);
      expect(response?.body.data).to.include({ title, publicationStatus: "draft", clubId: fixture.club.id });
      expect(response?.body.data.drlPoints).to.be.greaterThan(0);
      cy.visit(`/events/${response?.body.data.slug}`, { failOnStatusCode: false });
      cy.contains("h1", "Event not found").should("be.visible");
    });
  });

  it("UC14-UI02 saves a draft with only a title in its assigned club", () => {
    const title = `Title-only draft ${fixture.key}`;
    createForm(title);
    cy.intercept("POST", organizerEvents).as("saveMinimal");
    action(/^Save as draft$/i).click();
    cy.wait("@saveMinimal").its("response.body.data").should("include", {
      title, publicationStatus: "draft", clubId: fixture.club.id,
    });
  });

  it("UC14-UI03 rejects a reversed schedule, late deadline and malformed URL", () => {
    const valid = {
      title: `Validation fixture ${fixture.key}`,
      clubId: fixture.club.id,
      mode: "draft",
      startAt: fixture.startAt,
      endAt: fixture.endAt,
    };
    signIn(fixture.organizer);
    for (const [invalidFields, field] of [
      [{ endAt: new Date(Date.parse(fixture.startAt) - 60_000).toISOString() }, "endAt"],
      [{ registrationDeadline: fixture.endAt }, "registrationDeadline"],
      [{ meetingUrl: "not a URL" }, "meetingUrl"],
    ] as const) {
      cy.request({ method: "POST", url: organizerEvents, body: { ...valid, ...invalidFields }, failOnStatusCode: false })
        .then(({ status, body }) => {
          expect(status).to.equal(400);
          expect(body.error.fieldErrors).to.have.property(field);
        });
    }
  });

  it("UC14-UI04 rejects unsupported and oversized banner files", () => {
    createForm(`Banner validation ${fixture.key}`);
    const input = () => cy.get('input[type="file"]').first();
    input().selectFile({ contents: Cypress.Buffer.from("fixture"), fileName: "unsupported.pdf", mimeType: "application/pdf" }, { force: true });
    cy.contains(/unsupported|only.*(?:JPEG|JPG|PNG)|JPEG.*PNG/i).should("be.visible");
    input().selectFile({ contents: Cypress.Buffer.alloc(5 * 1024 * 1024 + 1), fileName: "oversized.png", mimeType: "image/png" }, { force: true });
    cy.contains("Image file is too large. Maximum allowed size is 5 MiB.").should("be.visible");
  });

  it("UC14-UI05 discards a dirty create form only after confirmation", () => {
    const title = `Discarded system draft ${fixture.key}`;
    createForm(title);
    action(/^Cancel$/).click();
    cy.contains("h2", "Discard unsaved changes?").should("be.visible");
    action("Discard changes").click();
    cy.location("pathname").should("equal", "/organizer");
    cy.request(`${organizerEvents}?search=${encodeURIComponent(title)}`).its("body.data").should("be.empty");
  });

  it("UC15-UI01/05 persists a draft edit and discards a later edit", () => {
    const savedDescription = "A saved update to the organizer draft.";
    signIn(fixture.organizer);
    cy.visit(managerPath(fixture.draft));
    action(/^Edit$/).click();
    cy.get("#event-description").clear().type(savedDescription);
    cy.intercept("PATCH", eventApi(fixture.draft)).as("saveEdit");
    action(/^Save as draft$/i).click();
    cy.wait("@saveEdit").its("response.body.data.description").should("equal", savedDescription);
    action(/^Edit$/).click();
    cy.get("#event-description").clear().type("This change is discarded.");
    action(/^Cancel$/).click();
    action("Discard changes").click();
    cy.request(eventApi(fixture.draft)).its("body.data.description").should("equal", savedDescription);
  });

  it("UC15-UI02 updates the lifecycle when a published event becomes current", () => {
    signIn(fixture.organizer);
    const now = Date.now();
    cy.request("PATCH", eventApi(fixture.upcoming), {
      ...eventFields(fixture.upcoming),
      startAt: new Date(now - 5 * 60_000).toISOString(),
      endAt: new Date(now + 30 * 60_000).toISOString(),
    }).its("body.data.lifecycle").should("equal", "happening_now");
    cy.visit(eventPath(fixture.upcoming));
    cy.contains("main", /Happening Now/i).should("be.visible");
  });

  it("UC15-UI04 rejects a stale update from a second organizer of the same club", () => {
    signIn(fixture.admin);
    cy.request("POST", `/api/admin/clubs/${fixture.club.id}/organizers`, { userId: fixture.otherOrganizer.id });
    signIn(fixture.organizer);
    cy.request(eventApi(fixture.draft)).its("body.data.updatedAt").then((expectedUpdatedAt) => {
      cy.request("PATCH", eventApi(fixture.draft), { ...eventFields(fixture.draft), description: "First draft edit", expectedUpdatedAt });
      signIn(fixture.otherOrganizer);
      cy.request({ method: "PATCH", url: eventApi(fixture.draft), failOnStatusCode: false,
        body: { ...eventFields(fixture.draft), description: "Stale second edit", expectedUpdatedAt } })
        .its("status").should("equal", 409);
      cy.request(eventApi(fixture.draft)).its("body.data.description").should("equal", "First draft edit");
    });
  });

  it("UC16-UI01/02 preserves a declined cancellation and notifies on confirmation", () => {
    signIn(fixture.student);
    cy.request("POST", "/api/events/register", { eventId: fixture.upcoming.id, syncCalendar: false });
    signIn(fixture.organizer);
    cy.visit(managerPath(fixture.upcoming));
    action(/^Cancel event$/).click();
    action(/^Keep event$/).click();
    cy.request(eventApi(fixture.upcoming)).its("body.data.publicationStatus").should("equal", "published");
    action(/^Cancel event$/).click();
    cy.get('dialog[open]').within(() => {
      cy.contains("hidden from the active student feed and calendar").should("be.visible");
      cy.get("#cancel-event-reason").type("Synthetic organizer cancellation");
      action(/^Cancel event$/).click();
    });
    cy.contains("Cancellation note: Synthetic organizer cancellation").should("be.visible");
    cy.request(`/api/events?keyword=${encodeURIComponent(fixture.upcoming.title)}`).its("body.data").should("be.empty");
    signIn(fixture.student);
    cy.request("/api/notifications").its("body.data").should((items) => {
      expect(items.some((item: { eventId: string; type: string }) =>
        item.eventId === fixture.upcoming.id && item.type === "event_cancelled")).to.equal(true);
    });
  });

  it("UC16-UI03/05 requires an admin reason and denies an unrelated organizer", () => {
    signIn(fixture.otherOrganizer);
    cy.request({ method: "DELETE", url: eventApi(fixture.upcoming), failOnStatusCode: false })
      .its("status").should("be.oneOf", [403, 404]);
    signIn(fixture.admin);
    const url = `/api/admin/events/${fixture.upcoming.id}`;
    cy.request({ method: "DELETE", url, body: {}, failOnStatusCode: false }).its("status").should("equal", 400);
    cy.request("DELETE", url, { reason: "Fixture moderation decision" }).its("status").should("equal", 200);
    cy.visit(eventPath(fixture.upcoming), { failOnStatusCode: false });
    cy.contains("h1", "Event not found").should("be.visible");
  });

  it("UC16-UI04 / SX09-02 records the admin moderation reason and alerts the organizer", () => {
    const reason = "Synthetic event moderation reason";
    signIn(fixture.admin);
    cy.request("PATCH", `/api/admin/events/${fixture.upcoming.id}`, { action: "cancel", reason })
      .its("body.data.publicationStatus").should("equal", "cancelled");
    cy.request(`/api/admin/event-audit-logs?eventId=${fixture.upcoming.id}`).its("body.items")
      .should((logs) => expect(logs.some((item: { reason: string }) => item.reason === reason)).to.equal(true));
    signIn(fixture.organizer);
    cy.request("/api/notifications").its("body.data")
      .should((items) => expect(items.some((item: { body: string }) => item.body.includes(reason))).to.equal(true));
  });

  it("SX07-01/02 publishes a valid draft and rejects an incomplete draft", () => {
    signIn(fixture.organizer);
    cy.request("POST", organizerEvents, {
      title: "Incomplete system draft", clubId: fixture.club.id, mode: "draft",
      startAt: fixture.startAt, endAt: fixture.endAt,
    })
      .its("body.data.id").then((id) => {
        cy.request({ method: "POST", url: `${organizerEvents}/${id}/publish`, failOnStatusCode: false })
          .its("status").should("equal", 400);
      });
    cy.visit(managerPath(fixture.draft));
    action(/^Publish$/).click();
    cy.intercept("POST", `${eventApi(fixture.draft)}/publish`).as("publishDraft");
    action(/^Confirm & publish$/).click();
    cy.wait("@publishDraft").its("response.statusCode").should("equal", 200);
    cy.request(eventApi(fixture.draft)).its("body.data.publicationStatus").should("equal", "published");
    cy.clearCookie("__session");
    cy.visit(eventPath(fixture.draft));
    cy.contains("h1", fixture.draft.title).should("be.visible");
  });

  it("SX07-03 limits the organizer's registrant list to its event", () => {
    signIn(fixture.student);
    cy.request("POST", "/api/events/register", { eventId: fixture.upcoming.id });
    signIn(fixture.otherStudent);
    cy.request("POST", "/api/events/register", { eventId: fixture.unscheduled.id });
    signIn(fixture.organizer);
    cy.request(`${eventApi(fixture.upcoming)}/registrants`).its("body.data").should((items) => {
      expect(items).to.have.length(1);
      expect(JSON.stringify(items)).to.include(fixture.student.email).and.not.include(fixture.otherStudent.email);
    });
  });

  it("UC08-UI04 / SX07-04/05 validates, adds, deduplicates and removes a resource", () => {
    signIn(fixture.organizer);
    const url = `${eventApi(fixture.archived)}/resources`;
    const resource = { resourceType: "link", title: "Supplemental resource", url: "https://media.example.test/reading" };
    cy.request({ method: "POST", url, body: { ...resource, url: "not a URL" }, failOnStatusCode: false })
      .its("status").should("equal", 400);
    cy.request("POST", url, resource).its("body.data.id").then((id) => {
      cy.request({ method: "POST", url, body: resource, failOnStatusCode: false }).its("status").should("be.oneOf", [400, 409]);
      cy.request(url).its("body.data").should((items) => {
        expect(items.filter((item: { url: string }) => item.url === resource.url)).to.have.length(1);
      });
      cy.request("DELETE", `${url}/${id}`).its("body.data.deleted").should("equal", true);
      cy.request(url).its("body.data").should((items) => {
        expect(items.some((item: { id: string }) => item.id === id)).to.equal(false);
      });
    });
  });
});
