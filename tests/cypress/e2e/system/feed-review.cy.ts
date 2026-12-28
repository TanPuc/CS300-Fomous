import { action, signIn, systemFixture, type SystemFixture } from "../../support/system";

describe("Admin feed review and operations", () => {
  let fixture: SystemFixture;
  const feedApi = "/api/admin/feed";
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
});

it("SX11-03 rejects a concurrent feed run request for an active source", () => {
  systemFixture({ activeRun: true }).then((fixture) => {
    signIn(fixture.admin);
    cy.request({ method: "POST", url: "/api/admin/feed/runs", body: { site: "fbb", mode: "retrieve" }, failOnStatusCode: false })
      .its("status").should("equal", 409);
  });
});

it("SX11-04 cancels an active feed run record with administrator reason", () => {
  systemFixture({ activeRun: true }).then((fixture) => {
    signIn(fixture.admin);
    cy.request("POST", `/api/admin/feed/runs/${fixture.feedRunId}/cancel`).its("body.data")
      .should("include", { status: "failed", errorMessage: "Cancelled by administrator." });
  });
});
