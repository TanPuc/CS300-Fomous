import { action, localDateTime, signIn, systemFixture, type SystemFixture } from "../../support/system";

const feedApi = "/api/admin/feed";

describe("Admin feed review and operations", () => {
  let fixture: SystemFixture;
  const pending = () => fixture.feed.find((item) => item.status === "pending")!;
  const review = (id: string) => `/admin/feed-review/${id}`;
  const itemApi = (id: string) => `${feedApi}/items/${id}`;

  beforeEach(() => {
    systemFixture({ feed: true }).then((data) => { fixture = data; });
  });

  it("SX10-01 filters the queue by source and status and opens the original source", () => {
    signIn(fixture.admin);
    cy.visit("/admin?tab=feed-review");
    cy.get("#feed-queue-search").type(fixture.key);
    cy.get("#feed-queue-site").select("hcmus_main");
    action(/^Disapproved \(/).click();
    cy.contains(fixture.feed.find((item) => item.status === "rejected")!.title).should("be.visible");
    cy.contains(pending().title).should("not.exist");
    cy.get("#feed-queue-site").select("fbb");
    action(/^Pending \(/).click();
    cy.contains(pending().title).should("be.visible");
    cy.get(`a[href^="${review(pending().id)}"]:visible`).first().click();
    cy.location("pathname").should("equal", review(pending().id));
    cy.contains("Original source text for the review fixture").should("be.visible");
  });

  it("SX10-02 saves workbench edits without publishing the extracted event", () => {
    signIn(fixture.admin);
    const item = pending();
    const title = `Edited fixture ${fixture.key}`;
    cy.visit(review(item.id));
    action(/^Edit Fields$/).click();
    cy.get("#feed-edit-title").clear().type(title);
    cy.get("#feed-edit-loc-name").clear().type("Updated review hall");
    cy.intercept("PATCH", itemApi(item.id)).as("saveEdits");
    action(/^Save Edits$/).click();
    cy.wait("@saveEdits").its("response.body.data").should("include", {
      title, locationName: "Updated review hall", reviewStatus: "pending", publishedEventId: null,
    });
    cy.reload();
    action(/^Edit Fields$/).click();
    cy.get("#feed-edit-title").should("have.value", title);
  });

  it("checks feed preview validation and persists corrected attendance details", () => {
    signIn(fixture.admin);
    const item = pending();
    cy.visit(review(item.id));
    action(/^Edit Fields$/).click();
    cy.get("#feed-edit-start").clear().type(localDateTime(fixture.startAt));
    action("+3h").click();
    cy.get("#feed-edit-end").should("have.value", localDateTime(new Date(Date.parse(fixture.startAt) + 3 * 3_600_000).toISOString()));
    action("End of day").click();
    cy.get("#feed-edit-end").should("have.value", `${localDateTime(fixture.startAt).slice(0, 10)}T23:59`);
    cy.get("#feed-edit-deadline").clear().type(localDateTime(new Date(Date.parse(fixture.startAt) - 3_600_000).toISOString()));
    cy.get("#feed-edit-capacity").clear().type("42");
    cy.get("#feed-edit-loc-addr").clear().type("Campus North");
    cy.get("#feed-edit-meet-url").clear().type("http://example.test/workshop");
    cy.get("#feed-edit-meet-url").parent().should("contain.text", "https://");
    cy.get("#feed-edit-meet-url").clear().type("https://example.test/workshop");
    action(/Select Mục/).click();
    cy.get('[aria-label="Filter ĐRL subcategories"]').type("3.1");
    cy.contains(/^3\.1$/).click();
    cy.get("#feed-edit-drl-points").should("not.have.value", "");
    action("Clear ĐRL").click();
    cy.get("#feed-edit-drl-points").should("not.exist");
    action(/^Save Edits$/).click();
    cy.contains("Edits saved to staging.").should("be.visible");
    cy.request(itemApi(item.id)).its("body.data").should("include", {
      capacity: 42, locationAddress: "Campus North", meetingUrl: "https://example.test/workshop", reviewStatus: "pending",
    });
  });

  it("preserves unsaved workbench edits after a failed save or cancelled navigation", () => {
    signIn(fixture.admin);
    const item = pending();
    const endpoint = itemApi(item.id);
    const title = `Recovered review edit ${fixture.key}`;
    cy.visit(review(item.id));
    action(/^Edit Fields$/).click();
    cy.get("#feed-edit-title").clear().type(title);
    cy.intercept({ method: "PATCH", url: endpoint, times: 1 }, {
      statusCode: 503, body: { error: { message: "Staging save temporarily unavailable" } },
    }).as("failedSave");
    action(/^Save Edits$/).click();
    cy.wait("@failedSave");
    cy.contains('[role="alert"]', "Staging save temporarily unavailable").should("be.visible");
    cy.get("#feed-edit-title").should("have.value", title);
    const confirm = cy.stub().returns(false);
    cy.on("window:confirm", confirm);
    cy.contains("a", "Back to Feed Review").click();
    cy.location("pathname").should("equal", review(item.id));
    cy.wrap(confirm).should("have.been.calledOnce");
    cy.get("#feed-edit-title").should("have.value", title);
    action("Compact Preview").click();
    cy.contains("Generated slug:").should("be.visible");
    action(/^Save Edits$/).click();
    cy.contains("Edits saved to staging.").should("be.visible");
    cy.request(endpoint).its("body.data.title").should("equal", title);
    cy.contains("a", "Back to Feed Review").click();
    cy.location("pathname").should("equal", "/admin");
  });

  it("SX10-03 approves a pending extraction and publishes exactly one public event", () => {
    signIn(fixture.admin);
    const item = pending();
    cy.visit(review(item.id));
    cy.intercept("POST", `${itemApi(item.id)}/approve`).as("approve");
    action(/^Approve & Publish$/).click();
    cy.wait("@approve").then(({ response }) => {
      expect(response?.statusCode).to.equal(200);
      expect(response?.body.data.reviewStatus).to.equal("approved");
      expect(response?.body.data.publishedEventId).to.equal(response?.body.eventId);
      cy.request({ method: "POST", url: `${itemApi(item.id)}/approve`, body: { mode: "publish" }, failOnStatusCode: false })
        .its("status").should("equal", 409);
      cy.clearCookie("__session");
      cy.visit(`/events/${response?.body.eventSlug}`);
      cy.contains("h1", item.title).should("be.visible");
    });
  });

  it("repairs an incomplete extraction and approves only a private draft", () => {
    signIn(fixture.admin);
    const item = pending();
    cy.request("PATCH", itemApi(item.id), { endAt: null }).its("status").should("equal", 200);
    cy.visit("/admin?tab=feed-review");
    cy.get("#feed-queue-search").type(fixture.key);
    action(/^Needs Attention/).click();
    cy.contains("tr:visible", item.title).within(() => cy.contains("a", /^Review$/).click());
    action("Fix in Edit Fields").click();
    action("+2h").click();
    cy.get("#feed-edit-end").invoke("val").should("not.equal", "");
    cy.get("#feed-edit-club").select(1);
    cy.intercept("POST", `${itemApi(item.id)}/approve`).as("approveDraft");
    action(/^Approve as Draft$/).click();
    cy.wait("@approveDraft").then(({ response }) => {
      expect(response?.statusCode).to.equal(200);
      expect(response?.body.data).to.include({ reviewStatus: "approved", publishedEventStatus: "draft" });
      const slug = response?.body.eventSlug;
      cy.clearCookie("__session");
      cy.request({ url: `/api/events/${slug}`, failOnStatusCode: false }).its("status").should("equal", 404);
    });
  });

  it("maps extracted keywords to the active taxonomy and reuses original source metadata", () => {
    systemFixture({ feed: true, feedSourceFields: true, tagNamePrefix: "AA Fixture Tag" }).then((sourceFixture) => {
      const item = sourceFixture.feed.find((entry) => entry.status === "pending")!;
      signIn(sourceFixture.admin);
      cy.request(itemApi(item.id)).its("body.data").should((detail) => {
        expect(detail.suggestedTagIds).to.deep.equal([sourceFixture.tag.id]);
        expect(detail.extractedTags).to.include("unmapped-keyword");
      });
      cy.visit(review(item.id));
      action("Promote to Event").click();
      cy.get("#feed-edit-title").should("have.value", item.title);
      action("Raw HTML").click();
      cy.contains("code", "<p>Original source text for the review fixture</p>").should("be.visible");
      action("Zoom").click();
      cy.get('dialog[open][aria-label="Poster full-resolution preview"]').within(() => action("Set as Event Banner").click());
      action("→ Use as Reg URL").click();
      cy.get("#feed-edit-banner").should("have.value", "https://example.test/poster.png");
      cy.intercept("PATCH", itemApi(item.id)).as("mapSourceFields");
      action(/^Save Edits$/).click();
      cy.wait("@mapSourceFields").its("response.body.data").should("include", {
        isEvent: true, title: item.title, registrationUrl: "https://example.test/signup",
        bannerUrl: "https://example.test/poster.png", reviewStatus: "pending",
      });
      cy.request(itemApi(item.id)).its("body.data.tagIds").should("deep.equal", [sourceFixture.tag.id]);
    });
  });

  it("SX10-04 disapproves with a review note and restores without publishing", () => {
    signIn(fixture.admin);
    const item = pending();
    const reason = "Synthetic duplicate announcement";
    cy.visit(review(item.id));
    action(/^Disapprove$/).click();
    cy.get("#feed-reject-reason").type(reason);
    cy.intercept("POST", `${itemApi(item.id)}/reject`).as("reject");
    action(/^Confirm Disapprove$/).click();
    cy.wait("@reject").its("response.body.data").should("include", {
      reviewStatus: "rejected", reviewNote: reason, publishedEventId: null,
    });
    cy.visit(`${review(item.id)}?status=rejected`);
    cy.intercept("POST", `${itemApi(item.id)}/restore`).as("restore");
    action(/^Restore to Pending$/).click();
    cy.wait("@restore").its("response.body.data").should("include", {
      reviewStatus: "pending", publishedEventId: null,
    });
  });

  it("SX10-05 shows the matching published event as a possible duplicate", () => {
    signIn(fixture.admin);
    const item = pending();
    cy.request("PATCH", itemApi(item.id), { title: fixture.upcoming.title });
    cy.visit(review(item.id));
    cy.contains(/potential duplicate|possible duplicate/i).should("be.visible");
    cy.get(`a[href="/organizer/events/${fixture.upcoming.id}"]`).should("contain.text", fixture.upcoming.title);
    cy.request(itemApi(item.id)).its("body.data").should("include", { publishedEventId: null });
  });

  it("SX11-01 reads the failed run, its recorded error and checkpoint settings", () => {
    signIn(fixture.admin);
    cy.request(`${feedApi}/runs?sourceSite=fbb`).its("body.data").should((items) => {
      const failed = items.find((item: { id: string }) => item.id === fixture.feedRunId);
      expect(failed).to.include({ status: "failed", errorMessage: fixture.feedError });
    });
    cy.request(`${feedApi}/errors?sourceSite=fbb`).its("body.data").should((items) => {
      expect(items.some((item: { runId: string; error: string }) =>
        item.runId === fixture.feedRunId && item.error === fixture.feedError)).to.equal(true);
    });
    cy.request(`${feedApi}/checkpoints`).its("body.data").should("be.an", "array");
  });

  it("SX11-02 creates, changes and deletes a checkpoint and rejects duplicate times", () => {
    signIn(fixture.admin);
    const url = `${feedApi}/checkpoints`;
    cy.request("POST", url, { fetchTime: "14:42" }).its("body.data.id").then((id) => {
      cy.request("PATCH", `${url}/${id}`, { fetchTime: "14:43", isActive: false })
        .its("body.data.isActive").should("equal", false);
      cy.request({ method: "POST", url, body: { fetchTime: "14:43" }, failOnStatusCode: false })
        .its("status").should("be.oneOf", [400, 409]);
      cy.request("DELETE", `${url}/${id}`).its("body.deleted").should("equal", true);
      cy.request(url).its("body.data").should((checkpoints) => {
        expect(checkpoints.some((checkpoint: { id: string }) => checkpoint.id === id)).to.equal(false);
      });
    });
  });

  it("rejects invalid pipeline commands and prevents updates to a deleted checkpoint", () => {
    signIn(fixture.admin);
    const runs = `${feedApi}/runs`;
    const checkpoints = `${feedApi}/checkpoints`;
    for (const [body, field] of [
      [{ site: "unknown", mode: "retrieve" }, "site"],
      [{ site: "fbb", mode: "unsupported" }, "mode"],
    ] as const) {
      cy.request({ method: "POST", url: runs, body, failOnStatusCode: false }).then((response) => {
        expect(response.status).to.equal(400);
        expect(response.body.error.fieldErrors[field]).to.be.a("string");
      });
    }
    cy.request({ method: "POST", url: checkpoints, body: { fetchTime: "25:99" }, failOnStatusCode: false })
      .its("body.error.fieldErrors.fetchTime").should("include", "24-hour");
    cy.request("POST", checkpoints, { fetchTime: "03:56" }).its("body.data.id").then((id) => {
      const url = `${checkpoints}/${id}`;
      cy.request({ method: "PATCH", url, body: { fetchTime: "invalid" }, failOnStatusCode: false })
        .its("body.error.fieldErrors.fetchTime").should("include", "24-hour");
      cy.request("DELETE", url).its("body.deleted").should("equal", true);
      cy.request({ method: "PATCH", url, body: { isActive: true }, failOnStatusCode: false }).its("status").should("equal", 404);
      cy.request({ method: "DELETE", url, failOnStatusCode: false }).its("status").should("equal", 404);
    });
  });

  it("shows failed run details and lets administrators pause and resume a daily checkpoint", () => {
    signIn(fixture.admin);
    cy.visit("/admin?tab=feed-review");
    action(/^Fetch Errors/).click();
    cy.contains("td", fixture.feedError).should("be.visible");
    action(/^Runs & Schedule/).click();
    cy.contains("td", fixture.feedError).should("be.visible");

    const fetchTime = "16:53";
    cy.intercept("POST", `${feedApi}/checkpoints`).as("addCheckpoint");
    cy.get("#new-checkpoint-time").type(fetchTime);
    action(/^Add Checkpoint$/).click();
    cy.wait("@addCheckpoint").its("response.statusCode").should("equal", 201);
    const checkpoint = () => cy.contains("strong", new RegExp(`^${fetchTime}`)).parent();
    checkpoint().should("contain.text", "Active").within(() => action(/^Pause$/).click());
    checkpoint().should("contain.text", "Paused").within(() => action(/^Resume$/).click());
    checkpoint().should("contain.text", "Active").within(() => action(/^Remove$/).click());
    cy.contains(`Removed checkpoint ${fetchTime}`).should("be.visible");
    cy.contains("strong", new RegExp(`^${fetchTime}`)).should("not.exist");
  });

  it("starts a retrieval process from the admin queue and shows its successful completion", () => {
    signIn(fixture.admin);
    cy.intercept("POST", `${feedApi}/runs`).as("launchRun");
    cy.visit("/admin?tab=feed-review");
    cy.get("#feed-run-site").select("fbb");
    cy.get("#feed-run-mode").select("retrieve");
    cy.get("#feed-run-limit").clear().type("2");
    action(/^Run$/).click();
    cy.wait("@launchRun").should(({ request, response }) => {
      expect(request.body).to.deep.equal({ site: "fbb", mode: "retrieve", limit: 2 });
      expect(response?.statusCode).to.equal(202);
      expect(response?.body.data).to.include({ sourceSite: "fbb", runType: "retrieve" });
    });
    cy.contains('Started retrieve extraction run for "fbb".').should("be.visible");
    cy.contains("span", /Last run \(fbb · retrieve\): succeeded/, { timeout: 15000 }).should("be.visible");
  });
});

it("SX11-03 rejects a concurrent feed run request for an active source", () => {
  systemFixture({ activeRun: true }).then((fixture) => {
    signIn(fixture.admin);
    cy.request({ method: "POST", url: "/api/admin/feed/runs", body: { site: "fbb", mode: "retrieve" }, failOnStatusCode: false })
      .its("status").should("equal", 409);
    cy.request("POST", `${feedApi}/runs/${fixture.feedRunId}/cancel`).its("status").should("equal", 200);
  });
});

it("SX11-04 cancels an active feed run record with administrator reason", () => {
  systemFixture({ activeRun: true }).then((fixture) => {
    signIn(fixture.admin);
    cy.intercept("POST", `/api/admin/feed/runs/${fixture.feedRunId}/cancel`).as("stopRun");
    cy.visit("/admin?tab=feed-review");
    action(/^Pipeline Running/).should("be.disabled");
    action(/^Stop Run$/).click();
    cy.wait("@stopRun").its("response.body.data")
      .should("include", { status: "failed", errorMessage: "Cancelled by administrator." });
    cy.contains("Stopped the active feed run.").should("be.visible");
    cy.request(`${feedApi}/runs?sourceSite=fbb`).its("body.data").should((runs) => {
      expect(runs.find((run: { id: string }) => run.id === fixture.feedRunId))
        .to.include({ status: "failed", errorMessage: "Cancelled by administrator." });
    });
  });
});
