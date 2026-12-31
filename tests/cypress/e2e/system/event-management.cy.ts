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

  it("keeps a draft while cancelling navigation to another section, then discards it", () => {
    const title = `Draft before navigation ${fixture.key}`;
    createForm(title);
    const eventFeed = () => cy.get('a[aria-label="Fomous event feed"]:visible').first();
    eventFeed().click();
    cy.contains("dialog", "Discard unsaved changes?").should("be.visible").within(() => {
      action("Keep editing").click();
    });
    cy.get("#event-title").should("have.value", title);
    cy.location("pathname").should("equal", "/organizer/events/new");
    eventFeed().click();
    action("Discard changes").click();
    cy.location("pathname").should("equal", "/events");
    cy.request(`${organizerEvents}?search=${encodeURIComponent(title)}`).its("body.data").should("be.empty");
  });

  it("shows the server rejection for a corrupt banner and still saves without the asset", () => {
    const title = `Draft with rejected banner ${fixture.key}`;
    createForm(title);
    cy.intercept("POST", "/api/media/upload").as("badBanner");
    cy.get('input[aria-label="Upload event banner image"]').selectFile({
      contents: Cypress.Buffer.from("not a PNG image"),
      fileName: "corrupt.png",
      mimeType: "image/png",
    }, { force: true });
    cy.wait("@badBanner").its("response.body.error.code").should("equal", "INVALID_IMAGE");
    cy.contains("This image could not be processed.").should("be.visible");
    cy.get('[aria-label="Live card preview"] img').should("not.exist");
    cy.intercept("POST", organizerEvents).as("saveWithoutBanner");
    action(/^Save as draft$/i).click();
    cy.wait("@saveWithoutBanner").its("response.body.data").should("include", { title, bannerUrl: null });
  });

  it("keeps an organizer draft editable after temporary banner upload and save failures", () => {
    const title = `Recovered draft ${fixture.key}`;
    createForm(title);
    const dropzone = () => cy.contains('[role="button"]', "Upload banner");
    cy.intercept({ method: "POST", url: "/api/media/upload", times: 1 }, {
      statusCode: 503, body: { error: { message: "Banner upload temporarily unavailable" } },
    }).as("bannerInterrupted");
    dropzone().selectFile({
      contents: Cypress.Buffer.from("PNG upload fixture"),
      fileName: "interrupted.png", mimeType: "image/png",
    }, { action: "drag-drop" });
    cy.wait("@bannerInterrupted").its("response.statusCode").should("equal", 503);
    cy.contains("Banner upload temporarily unavailable").should("be.visible");
    dropzone().should("be.visible");
    cy.intercept({ method: "POST", url: organizerEvents, times: 1 }, {
      statusCode: 503, body: { error: { message: "Draft saving temporarily unavailable" } },
    }).as("saveInterrupted");
    action(/^Save as draft$/).click();
    cy.wait("@saveInterrupted").its("response.statusCode").should("equal", 503);
    cy.contains("Draft saving temporarily unavailable").should("be.visible");
    cy.get("#event-title").should("have.value", title);
    cy.intercept("POST", organizerEvents).as("saveRecovered");
    action(/^Save as draft$/).click();
    cy.wait("@saveRecovered").its("response.body.data").should("include", {
      title, publicationStatus: "draft", bannerUrl: null,
    });
  });

  it("recovers a staged PDF upload and attaches the file when saving the draft", () => {
    const title = `Draft with staged slides ${fixture.key}`;
    createForm(title);
    cy.get("#staged-res-type").select("slides");
    const upload = () => cy.get('section[aria-labelledby="sec-resources"] input[type="file"]');
    cy.intercept("POST", "/api/media/upload").as("stageResource");
    upload().selectFile({
      contents: Cypress.Buffer.from("invalid PDF"), fileName: "invalid.pdf", mimeType: "application/pdf",
    }, { force: true });
    cy.wait("@stageResource").its("response.body.error.code").should("equal", "INVALID_PDF");
    cy.contains("The uploaded file is not a valid PDF document.").should("be.visible");
    upload().selectFile({
      contents: Cypress.Buffer.from("%PDF-1.7\n%%EOF\n"), fileName: "Workshop slides.pdf", mimeType: "application/pdf",
    }, { force: true });
    cy.wait("@stageResource").its("response.body.data.url").then((url) => {
      cy.get("#staged-res-title").should("have.value", "Workshop slides");
      action("Add resource").click();
      cy.intercept("POST", organizerEvents).as("saveWithSlides");
      action(/^Save as draft$/).click();
      cy.wait("@saveWithSlides").its("response.body.data").should((event) => {
        expect(event.publicationStatus).to.equal("draft");
        expect(event.resources[0]).to.include({ title: "Workshop slides", url, resourceType: "slides" });
      });
      cy.request(url).its("headers.content-type").should("include", "application/pdf");
    });
  });

  it("publishes an online event with staged resources and leaves removed resources out", () => {
    const title = `Online robotics workshop ${fixture.key}`;
    createForm(title);
    cy.get("#event-description").type("A hands-on workshop for campus robotics students.");
    cy.get('[aria-label="Event format"]').within(() => action(/^Online$/).click());
    cy.get("#event-start").type(localDateTime(fixture.startAt));
    cy.get("#event-end").type(localDateTime(fixture.endAt));
    cy.get("#event-meeting-url").type("http://example.test/workshop");
    cy.contains("Meeting link must start with https://").should("be.visible");
    cy.get("#event-meeting-url").clear().type("https://example.test/workshop");
    cy.get("#event-registration-url").type("https://example.test/sign-up");
    action(fixture.tag.name).click();
    cy.get("#staged-res-type").select("link");
    cy.get("#staged-res-title").type("Temporary resource");
    cy.get("#staged-res-url").type("http://example.test/insecure");
    action("Add resource").click();
    cy.contains("Enter a valid https:// URL or upload a file.").should("be.visible");
    cy.get("#staged-res-url").clear().type("https://example.test/temporary");
    action("Add resource").click();
    cy.get('[aria-labelledby="sec-resources"]').within(() => action(/^Remove$/).click());
    cy.get("#staged-res-title").type("Workshop notes");
    cy.get("#staged-res-url").type("https://example.test/notes");
    action("Add resource").click();
    action(/^Publish$/).click();
    cy.contains("dialog", "Online · Meeting link").should("be.visible");
    cy.intercept("POST", organizerEvents).as("publishOnline");
    action("Confirm & publish").click();
    cy.wait("@publishOnline").then(({ response }) => {
      expect(response?.statusCode).to.equal(201);
      expect(response?.body.data).to.include({ title, publicationStatus: "published", format: "Online" });
      cy.visit(eventPath(response?.body.data));
      cy.contains("h1", title).should("be.visible");
      cy.contains("Workshop notes").should("be.visible");
      cy.get('a[href="https://example.test/notes"]').should("be.visible");
      cy.contains("Temporary resource").should("not.exist");
    });
  });

  it("publishes a hybrid event after correcting the deadline, capacity, and registration link", () => {
    const title = `Hybrid outreach workshop ${fixture.key}`;
    createForm(title);
    action(/^Hybrid$/).click();
    cy.get("#event-description").type("A local workshop with an online attendance option.");
    cy.get("#event-start").type(localDateTime(fixture.startAt));
    cy.get("#event-end").type(localDateTime(fixture.endAt));
    cy.get("#event-location-name").type("Campus Hub");
    cy.get("#event-location-address").type("Campus North");
    cy.get("#event-meeting-url").type("https://example.test/workshop");
    cy.get("#event-registration-url").type("http://example.test/registration");
    cy.get("#event-deadline").type(localDateTime(fixture.endAt));
    cy.get("#event-capacity").type("0");
    action(fixture.tag.name).click();
    action(/^Publish$/).click();
    cy.contains("Please fix the highlighted fields before continuing.").should("be.visible");
    cy.contains("Deadline must be before the event starts.").should("be.visible");
    cy.contains("Registration link must start with https://").should("be.visible");
    cy.get("#event-registration-url").clear().type("https://example.test/registration");
    cy.get("#event-deadline").clear().type(localDateTime(new Date(Date.parse(fixture.startAt) - 3_600_000).toISOString()));
    cy.get("#event-capacity").clear().type("30");
    action(/^Publish$/).click();
    cy.intercept("POST", organizerEvents).as("publishHybrid");
    action("Confirm & publish").click();
    cy.wait("@publishHybrid").then(({ response }) => {
      expect(response?.statusCode).to.equal(201);
      expect(response?.body.data).to.include({ format: "Hybrid", capacity: 30, locationAddress: "Campus North" });
      cy.visit(eventPath(response?.body.data));
      cy.contains("h1", title).should("be.visible");
      cy.contains("aside", "Campus North").should("be.visible");
      cy.contains("a", "Join meeting link").should("have.attr", "href", "https://example.test/workshop");
    });
  });

  it("reloads a concurrent edit, reapplies one field and preserves the other organizer's change", () => {
    const latestTitle = `Colleague draft ${fixture.key}`;
    const localDescription = "Preserve these private edits after reloading the latest draft.";
    signIn(fixture.organizer);
    cy.visit(managerPath(fixture.draft));
    action(/^Edit$/).click();
    cy.get("#event-description").clear().type(localDescription);
    cy.request("PATCH", eventApi(fixture.draft), { ...eventFields(fixture.draft), title: latestTitle, mode: "draft" });
    action(/^Save as draft$/i).click();
    action("Reload latest version").click();
    cy.get("#event-title").should("have.value", latestTitle);
    cy.contains('[aria-label="Your unsaved edits comparison"]', `Yours: ${localDescription}`).should("be.visible");
    cy.contains('[aria-label="Your unsaved edits comparison"] span', `Yours: ${localDescription}`)
      .parent().within(() => action("Apply mine").click());
    cy.intercept("PATCH", eventApi(fixture.draft)).as("resave");
    action(/^Save as draft$/i).click();
    cy.wait("@resave").its("response.statusCode").should("equal", 200);
    cy.request(eventApi(fixture.draft)).its("body.data").should("include", { title: latestTitle, description: localDescription });
  });

  it("cancels an event from admin moderation and verifies the recorded reason in the audit tab", () => {
    // The filter only shows the first page of clubs in alphabetical order.
    systemFixture({ clubNamePrefix: "AA Moderation Club" }).then(({ admin, club, upcoming, key }) => {
      const reason = `Verification issue ${key}`;
      signIn(admin);
      cy.visit("/admin?tab=events");
      cy.get("#admin-event-club").select(club.id);
      cy.get("#admin-event-lifecycle").select("upcoming");
      action(/^Published$/).click();
      cy.contains("tr:visible", upcoming.title).within(() => action(/^Cancel$/i).click());
      cy.get("dialog").within(() => action(/^Cancel event$/i).should("be.disabled"));
      cy.get("#cancel-event-reason").type(reason);
      cy.get("dialog").within(() => action(/^Cancel event$/i).click());
      cy.contains('[role="status"]', `Cancelled "${upcoming.title}"`).should("be.visible");
      cy.visit("/admin?tab=audit-log&auditKind=events&action=cancelled");
      cy.get("#admin-audit-search").type(upcoming.title);
      cy.contains("tr:visible", upcoming.title).should("contain.text", reason);
    });
  });

  it("recovers the admin moderation list and permanently removes a duplicate draft", () => {
    const reason = "Duplicate private announcement.";
    signIn(fixture.admin);
    cy.intercept({ method: "GET", pathname: "/api/admin/events", times: 1 }, {
      statusCode: 503, body: { error: { message: "Moderation list unavailable" } },
    }).as("failedModeration");
    cy.visit("/admin?tab=events");
    cy.wait("@failedModeration");
    cy.contains("Moderation list unavailable").should("be.visible");
    action(/^Retry$/).click();
    cy.get("#admin-event-search").type(fixture.draft.title);
    action(/^Drafts$/).click();
    cy.contains("tr:visible", fixture.draft.title).within(() => action(/^Delete$/).click());
    action(/^Delete event$/).should("be.disabled");
    cy.get("#delete-event-reason").type(reason);
    cy.intercept("DELETE", `/api/admin/events/${fixture.draft.id}`).as("moderateDelete");
    action(/^Delete event$/).click();
    cy.wait("@moderateDelete").then(({ response }) => {
      expect(response?.body.data.mode).to.equal("hard_deleted");
      expect(response?.body.emailDelivery.sentCount).to.equal(1);
    });
    cy.contains('[role="status"]', `Removed "${fixture.draft.title}"`).should("be.visible");
    cy.contains("tr:visible", fixture.draft.title).should("not.exist");
    cy.request(`/api/admin/event-audit-logs?search=${encodeURIComponent(fixture.draft.title)}&action=hard_deleted`)
      .its("body.items.0").should("include", { reason, eventId: null });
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
    cy.get("#event-start").type(localDateTime(fixture.endAt));
    cy.get("#event-end").type(localDateTime(fixture.startAt));
    action(/^Publish$/).click();
    cy.contains("End time must be after the start time.").should("be.visible");
    cy.contains("Please fix the highlighted fields before continuing.").should("be.visible");
    action(/^Cancel$/).click();
    cy.contains("h2", "Discard unsaved changes?").should("be.visible");
    action("Keep editing").click();
    cy.get("#event-title").should("have.value", title);
    action(/^Cancel$/).click();
    action("Discard changes").click();
    cy.location("pathname").should("equal", "/organizer");
    cy.request(`${organizerEvents}?search=${encodeURIComponent(title)}`).its("body.data").should("be.empty");
  });

  it("UC15-UI01 persists a draft edit and reflects it in the organizer view", () => {
    const savedDescription = "A saved update to the organizer draft.";
    signIn(fixture.organizer);
    cy.visit(managerPath(fixture.draft));
    action(/^Edit$/).click();
    cy.get("#event-description").clear().type(savedDescription);
    cy.intercept("PATCH", eventApi(fixture.draft)).as("saveEdit");
    action(/^Save as draft$/i).click();
    cy.wait("@saveEdit").its("response.body.data.description").should("equal", savedDescription);
    cy.request(eventApi(fixture.draft)).its("body.data.description").should("equal", savedDescription);
  });

  it("saves edits before publishing and keeps the updated draft version when publication fails", () => {
    const description = "Updated workshop agenda for the public event page.";
    signIn(fixture.organizer);
    cy.visit(managerPath(fixture.draft));
    action(/^Edit$/).click();
    cy.get("#event-description").clear().type(description);
    action("Or paste image URL").click();
    cy.get('[aria-label="Banner image URL"]').type("http://example.test/insecure.png");
    action(/^Publish$/).click();
    cy.contains("Please fix the highlighted fields before continuing.").should("be.visible");
    cy.get('[aria-label="Banner image URL"]').clear();
    action("Hide URL field").click();
    cy.intercept("PATCH", eventApi(fixture.draft)).as("saveBeforePublish");
    cy.intercept("POST", `${eventApi(fixture.draft)}/publish`).as("publishEdited");
    cy.intercept({ method: "POST", url: `${eventApi(fixture.draft)}/publish`, times: 1 }, {
      statusCode: 503, body: { error: { message: "Publication temporarily unavailable" } },
    }).as("failedPublication");
    action(/^Publish$/).click();
    action("Confirm & publish").click();
    cy.wait("@saveBeforePublish").its("response.body.data").should("include", { description, publicationStatus: "draft" });
    cy.wait("@failedPublication");
    cy.contains('[role="alert"]', "Publication temporarily unavailable").should("be.visible");
    cy.get("#event-description").should("have.value", description);
    action(/^Publish$/).click();
    action("Confirm & publish").click();
    cy.wait("@saveBeforePublish").its("response.statusCode").should("equal", 200);
    cy.wait("@publishEdited").its("response.body.data.publicationStatus").should("equal", "published");
    cy.visit(eventPath(fixture.draft));
    cy.contains("main", description).should("be.visible");
  });

  it("locks an archived event schedule and still allows an organizer to update its recap", () => {
    signIn(fixture.organizer);
    const url = eventApi(fixture.archived);
    const description = "Workshop recap and notes are now available to participants.";
    cy.request(url).its("body.data").then((archived) => {
      cy.request({
        method: "PATCH", url, failOnStatusCode: false,
        body: {
          ...eventFields(fixture.archived),
          registrationDeadline: archived.registrationDeadline, expectedUpdatedAt: archived.updatedAt,
        },
      }).then(({ status, body }) => {
        expect(status).to.equal(400);
        expect(body.error.code).to.equal("ARCHIVED_SCHEDULE_LOCKED");
      });
      cy.visit(managerPath(fixture.archived));
      action(/^Edit$/).click();
      cy.get("#event-start").should("be.disabled");
      cy.get("#event-end").should("be.disabled");
      cy.request("PATCH", url, {
        ...eventFields(fixture.archived), description,
        startAt: archived.startAt, endAt: archived.endAt,
        registrationDeadline: archived.registrationDeadline, expectedUpdatedAt: archived.updatedAt,
      }).its("body.data").should("include", {
        description, startAt: archived.startAt, endAt: archived.endAt,
      });
    });
    cy.visit(eventPath(fixture.archived));
    cy.contains("main", description).should("be.visible");
  });

  it("UC15-UI05 discards unsaved edits on cancel without modifying the saved event", () => {
    const originalDescription = "Synthetic campus event for system testing.";
    signIn(fixture.organizer);
    cy.visit(managerPath(fixture.draft));
    action(/^Edit$/).click();
    cy.get("#event-description").clear().type("This change is discarded.");
    action(/^Cancel$/).click();
    action("Discard changes").click();
    cy.request(eventApi(fixture.draft)).its("body.data.description").should("equal", originalDescription);
  });

  it("UC15-UI03 records an update notification when a published event's venue changes", () => {
    signIn(fixture.student);
    cy.request("POST", "/api/events/register", { eventId: fixture.upcoming.id, syncCalendar: false });
    signIn(fixture.organizer);
    const venue = `Moved Hall ${fixture.key}`;
    cy.visit(managerPath(fixture.upcoming));
    action(/^Edit$/).click();
    cy.get("#event-location-name").clear().type(venue);
    cy.intercept("PATCH", eventApi(fixture.upcoming)).as("savePublished");
    action(/^Save changes$/).click();
    cy.wait("@savePublished").its("response.body").should((body) => {
      expect(body.data.locationName).to.equal(venue);
      expect(body.sideEffects.scheduleOrVenueChanged).to.equal(true);
    });
    signIn(fixture.student);
    cy.request("/api/notifications").its("body.data").should((items) => {
      expect(items.some((item: { eventId: string }) => item.eventId === fixture.upcoming.id)).to.equal(true);
    });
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

  it("UC16-UI02 preserves a published event when cancellation is declined", () => {
    signIn(fixture.organizer);
    cy.visit(managerPath(fixture.upcoming));
    action(/^Cancel event$/).click();
    action(/^Keep event$/).click();
    cy.request(eventApi(fixture.upcoming)).its("body.data.publicationStatus").should("equal", "published");
    cy.visit(eventPath(fixture.upcoming));
    cy.contains("h1", fixture.upcoming.title).should("be.visible");
  });

  it("retains the deletion note after a failed request and removes the published event on retry", () => {
    const reason = "The campus venue closed before the event.";
    signIn(fixture.organizer);
    cy.visit(managerPath(fixture.upcoming));
    cy.intercept({ method: "DELETE", url: eventApi(fixture.upcoming), times: 1 }, {
      statusCode: 503, body: { error: { message: "Deletion temporarily unavailable" } },
    }).as("failedDelete");
    action(/^Delete$/).click();
    cy.get("#delete-event-reason").type(reason);
    action(/^Delete event$/).click();
    cy.wait("@failedDelete");
    cy.contains("dialog", "Deletion temporarily unavailable").should("be.visible");
    cy.get("#delete-event-reason").should("have.value", reason);
    action(/^Delete event$/).click();
    cy.location("pathname").should("equal", "/organizer");
    cy.contains('[role="status"]', "Event deleted.").should("be.visible");
    cy.request({ url: `/api/events/${fixture.upcoming.slug}`, failOnStatusCode: false }).its("status").should("equal", 404);
    cy.task("readDeletedEventAudit", { search: fixture.upcoming.title, session: fixture.admin.session }, { log: false })
      .should((response) => {
        expect(response).to.have.property("status", 200);
        expect(response).to.have.nested.property("body.items[0]").that.includes({ reason, eventId: fixture.upcoming.id });
      });
  });

  it("UC16-UI01 cancels an event announcement with confirmation and notifies registrants", () => {
    signIn(fixture.student);
    cy.request("POST", "/api/events/register", { eventId: fixture.upcoming.id, syncCalendar: false });
    signIn(fixture.organizer);
    cy.visit(managerPath(fixture.upcoming));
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

  it("UC16-UI05 denies a student and unrelated organizer from cancelling or deleting an event", () => {
    signIn(fixture.student);
    cy.request({ method: "DELETE", url: eventApi(fixture.upcoming), failOnStatusCode: false })
      .its("status").should("equal", 403);
    signIn(fixture.otherOrganizer);
    cy.request({ method: "DELETE", url: eventApi(fixture.upcoming), failOnStatusCode: false })
      .its("status").should("be.oneOf", [403, 404]);
    cy.request({ method: "POST", url: `${eventApi(fixture.upcoming)}/cancel`, failOnStatusCode: false })
      .its("status").should("be.oneOf", [403, 404]);
  });

  it("UC16-UI03 requires an admin moderation reason before deleting an event", () => {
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
    cy.intercept("PATCH", `/api/admin/events/${fixture.upcoming.id}`).as("adminCancel");
    cy.visit("/admin?tab=events");
    cy.get("#admin-event-search").type(fixture.upcoming.title);
    cy.contains("tr", fixture.upcoming.title).within(() => action(/^Cancel$/).click());
    cy.get("dialog").within(() => {
      action(/^Cancel event$/).should("be.disabled");
      cy.get("textarea").type(reason);
      action(/^Cancel event$/).click();
    });
    cy.wait("@adminCancel").its("response.body.data.publicationStatus").should("equal", "cancelled");
    cy.contains("tr", fixture.upcoming.title).should("contain.text", "Cancelled");
    cy.request(`/api/admin/event-audit-logs?eventId=${fixture.upcoming.id}`).its("body.items")
      .should((logs) => expect(logs.some((item: { reason: string }) => item.reason === reason)).to.equal(true));
    signIn(fixture.organizer);
    cy.request("/api/notifications").its("body.data")
      .should((items) => expect(items.some((item: { body: string }) => item.body.includes(reason))).to.equal(true));
  });

  it("SX07-01 publishes a complete draft to the student feed", () => {
    signIn(fixture.organizer);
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

  it("SX07-02 rejects publishing an incomplete draft", () => {
    signIn(fixture.organizer);
    cy.request("POST", organizerEvents, {
      title: "Incomplete system draft", clubId: fixture.club.id, mode: "draft",
      startAt: fixture.startAt, endAt: fixture.endAt,
    }).its("body.data.id").then((id) => {
      cy.request({ method: "POST", url: `${organizerEvents}/${id}/publish`, failOnStatusCode: false })
        .its("status").should("equal", 400);
    });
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

  it("downloads a filtered event registrant CSV and rejects exports by other organizers", () => {
    for (const student of [fixture.student, fixture.otherStudent]) {
      signIn(student);
      cy.request("POST", "/api/events/register", { eventId: fixture.upcoming.id });
    }
    signIn(fixture.organizer);
    cy.visit(managerPath(fixture.upcoming));
    const section = () => cy.get('[aria-labelledby="registrants-heading"]');
    section().contains(fixture.otherStudent.name).should("be.visible");
    section().find('[aria-label="Search registrants"]').type(fixture.student.email);
    section().contains(fixture.student.name).should("be.visible");
    section().contains(fixture.otherStudent.name).should("not.exist");
    section().contains("a", "Export CSV").invoke("attr", "href").then((href) => {
      expect(href).to.contain("format=csv");
      cy.request(href!).then(({ headers, body }) => {
        expect(headers["content-type"]).to.include("text/csv");
        expect(headers["content-disposition"]).to.include(`registrants-${fixture.upcoming.slug}.csv`);
        expect(body).to.include(fixture.student.email).and.to.include("not_synced");
        expect(body).not.to.include(fixture.otherStudent.email);
      });
      signIn(fixture.otherOrganizer);
      cy.request({ url: href!, failOnStatusCode: false }).its("status").should("equal", 403);
    });
  });

  it("UC08-UI04 blocks malformed, javascript, and non-HTTPS resource URLs", () => {
    signIn(fixture.organizer);
    const url = `${eventApi(fixture.archived)}/resources`;
    for (const badUrl of ["not a URL", "javascript:alert(1)", "http://insecure.example.test/slides.pdf"]) {
      cy.request({
        method: "POST",
        url,
        body: { resourceType: "link", title: "Invalid resource", url: badUrl },
        failOnStatusCode: false,
      }).its("status").should("equal", 400);
    }
  });

  it("SX07-04 adds, edits inline, reloads, and removes an event resource", () => {
    const title = `Reading list ${fixture.key}`;
    const updatedTitle = `Updated reading ${fixture.key}`;
    const resourceUrl = `https://media.example.test/reading-${fixture.key}`;

    signIn(fixture.organizer);
    cy.visit(managerPath(fixture.archived));
    cy.get("#res-type").select("link");
    cy.get("#res-title").type(title);
    cy.get("#res-url").type(resourceUrl);
    cy.intercept("POST", `${eventApi(fixture.archived)}/resources`).as("addRes");
    action(/^Save resource$/).click();
    cy.wait("@addRes").its("response.statusCode").should("equal", 201);
    cy.contains(title).should("be.visible");

    cy.get(`button[aria-label="Edit ${title}"]`).click();
    cy.get("#edit-res-title").clear().type(updatedTitle);
    cy.intercept("PATCH", `${eventApi(fixture.archived)}/resources/*`).as("editRes");
    action(/^Save resource changes$/).click();
    cy.wait("@editRes").its("response.statusCode").should("equal", 200);
    cy.contains("Resource updated.").should("be.visible");
    cy.reload();
    cy.contains(updatedTitle).should("be.visible");

    cy.visit(eventPath(fixture.archived));
    cy.contains("main", updatedTitle).should("be.visible");
    cy.visit(managerPath(fixture.archived));

    cy.contains("div", updatedTitle)
      .parents('[class*="resourceItemRow"]')
      .first()
      .within(() => {
        action(/^Remove$/).click();
      });
    cy.contains("Resource removed.").should("be.visible");
    cy.contains(updatedTitle).should("not.exist");
  });

  it("SX07-05 rejects a duplicate event resource with the same type and URL", () => {
    signIn(fixture.organizer);
    const url = `${eventApi(fixture.archived)}/resources`;
    const resource = { resourceType: "link", title: "Supplemental resource", url: `https://media.example.test/dup-${fixture.key}` };
    cy.request("POST", url, resource).its("body.data.id").then((id) => {
      cy.visit(managerPath(fixture.archived));
      cy.get("#res-type").select("link");
      cy.get("#res-title").type("Duplicate supplemental resource");
      cy.get("#res-url").type(resource.url);
      cy.intercept("POST", url).as("duplicateResource");
      action(/^Save resource$/).click();
      cy.wait("@duplicateResource").its("response.statusCode").should("equal", 400);
      cy.contains("This resource has already been added.").should("be.visible");
      cy.get("#res-title").should("have.value", "Duplicate supplemental resource");
      cy.request(url).its("body.data").should((items) => {
        expect(items.filter((item: { url: string }) => item.url === resource.url)).to.have.length(1);
      });
      cy.request("DELETE", `${url}/${id}`).its("body.data.deleted").should("equal", true);
    });
  });

  it("uploads a PDF from the resource manager and deletes the associated asset when removing the resource", () => {
    signIn(fixture.organizer);
    cy.visit(managerPath(fixture.archived));
    const upload = () => cy.get('section[aria-labelledby="recap-heading"] input[type="file"]');
    cy.intercept("POST", "/api/media/upload").as("uploadResource");
    upload().selectFile({
      contents: Cypress.Buffer.from("invalid PDF"), fileName: "invalid.pdf", mimeType: "application/pdf",
    }, { force: true });
    cy.wait("@uploadResource").its("response.body.error.code").should("equal", "INVALID_PDF");
    cy.contains("The uploaded file is not a valid PDF document.").should("be.visible");
    upload().selectFile({
      contents: Cypress.Buffer.from("%PDF-1.7\n%%EOF\n"), fileName: "Workshop Handout.pdf", mimeType: "application/pdf",
    }, { force: true });
    cy.wait("@uploadResource").its("response.body.data.url").then((assetUrl) => {
      cy.get("#res-title").should("have.value", "Workshop Handout");
      action(/^Save resource$/).click();
      cy.contains("Resource saved.").should("be.visible");
      cy.request(assetUrl).its("headers.content-type").should("include", "application/pdf");
      cy.visit(managerPath(fixture.archived));
      cy.get('button[aria-label="Edit Workshop Handout"]').parents('[class*="resourceItemRow"]').first().within(() => {
        action(/^Remove$/).click();
      });
      cy.contains("Resource removed.").should("be.visible");
      cy.request({ url: assetUrl, failOnStatusCode: false }).its("status").should("equal", 404);
    });
  });
});
