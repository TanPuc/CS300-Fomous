import { action, eventPath, signIn, systemFixture, type SystemFixture } from "../../support/system";

describe("Admin tag taxonomy management (UC13)", () => {
  let fixture: SystemFixture;

  beforeEach(() => {
    systemFixture().then((data) => {
      fixture = data;
    });
  });

  it("UC13-UI01 creates a custom taxonomy tag with live preview and exposes it in discovery", () => {
    const tagName = `Competition ${fixture.key}`;
    signIn(fixture.admin);
    cy.visit("/admin?tab=tags");
    cy.contains("h2", "Add tag").should("be.visible");
    cy.get("#tag-create-name").type(tagName);
    cy.get("#tag-create-color").clear().type("#DC2626");
    cy.get("#tag-create-description").type("Hackathons and student competitions.");
    cy.get('[data-testid="tag-live-preview"]').should("contain.text", tagName);
    cy.intercept("POST", "/api/admin/tags").as("createTag");
    action(/^Save tag$/).click();
    cy.wait("@createTag").its("response.statusCode").should("equal", 201);
    cy.contains('[role="status"]', "Tag taxonomy saved successfully.").should("be.visible");
    cy.contains("tr", tagName).should("be.visible");
    cy.reload();
    cy.contains("tr", tagName).should("be.visible");
    cy.request("/api/events/filters").its("body.data.tags").should((items) => {
      expect(items.some((item: { name: string }) => item.name === tagName)).to.equal(true);
    });
  });

  it("UC13-UI02 prevents creating a duplicate taxonomy tag name case-insensitively", () => {
    signIn(fixture.admin);
    cy.visit("/admin?tab=tags");
    cy.get("#tag-create-name").type(fixture.tag.name.toLowerCase());
    cy.intercept("POST", "/api/admin/tags").as("dupTag");
    action(/^Save tag$/).click();
    cy.wait("@dupTag").its("response.statusCode").should("equal", 409);
    cy.contains('[role="alert"]', /already exists/i).should("be.visible");
  });

  it("UC13-UI03 renames an editable tag and propagates the new name across events", () => {
    const renamed = `Renamed Tag ${fixture.key}`;
    signIn(fixture.admin);
    cy.visit("/admin?tab=tags");
    cy.get(`button[aria-label="Rename ${fixture.tag.name}"]:visible`).click();
    cy.get('dialog[open]').within(() => {
      cy.get("#rename-tag-name").clear().type(renamed);
      cy.intercept("PATCH", `/api/admin/tags/${fixture.tag.id}`).as("renameTag");
      action(/^Rename$/).click();
    });
    cy.wait("@renameTag").its("response.statusCode").should("equal", 200);
    cy.contains('[role="status"]', "Tag taxonomy saved successfully.").should("be.visible");
    cy.contains("tr", renamed).should("be.visible");
    cy.clearCookie("__session");
    cy.visit(eventPath(fixture.upcoming));
    cy.contains("main", renamed).should("be.visible");
  });

  it("UC13-UI04 warns with usage counts and deactivates an in-use tag from active discovery", () => {
    signIn(fixture.student);
    cy.request("POST", "/api/subscriptions/tags", { tagId: fixture.tag.id, notifyEmail: true });

    signIn(fixture.admin);
    cy.visit("/admin?tab=tags");
    cy.get(`button[aria-label="Delete ${fixture.tag.name}"]:visible`).click();
    cy.get('dialog[open]').within(() => {
      cy.contains(new RegExp(`Delete .${fixture.tag.name}.\\?`)).should("be.visible");
      cy.contains("1 student subscription").should("be.visible");
      cy.intercept("DELETE", `/api/admin/tags/${fixture.tag.id}`).as("deleteTag");
      action(/^Deactivate tag$/).click();
    });
    cy.wait("@deleteTag").its("response.body.data.action").should("equal", "deactivated");
    cy.contains("tr", fixture.tag.name).should("contain.text", "Inactive");
    cy.request("/api/events/filters").its("body.data.tags").should((items) => {
      expect(items.some((item: { id: string }) => item.id === fixture.tag.id)).to.equal(false);
    });
  });

  it("UC13-UI05 protects the fixed system tag DRL from renaming, recoloring, editing, and deletion", () => {
    signIn(fixture.admin);
    cy.visit("/admin?tab=tags");
    cy.get('tr[data-tag-slug="drl"]').within(() => {
      cy.contains("System tag").should("be.visible");
      cy.contains("Fixed amber").should("be.visible");
      cy.contains("Cannot be renamed or deleted.").should("be.visible");
      cy.contains("button", /Rename|Delete|Edit/i).should("not.exist");
    });
    cy.request("/api/admin/tags").its("body.data").then((items: Array<{ id: string; slug: string }>) => {
      const drl = items.find((item) => item.slug === "drl");
      expect(drl, "DRL system tag").to.be.an("object");
      cy.request({
        method: "PATCH",
        url: `/api/admin/tags/${drl!.id}`,
        body: { name: "Renamed DRL" },
        failOnStatusCode: false,
      }).its("status").should("equal", 403);
      cy.request({
        method: "PATCH",
        url: `/api/admin/tags/${drl!.id}`,
        body: { description: "Attempted change" },
        failOnStatusCode: false,
      }).its("status").should("equal", 403);
      cy.request({
        method: "DELETE",
        url: `/api/admin/tags/${drl!.id}`,
        failOnStatusCode: false,
      }).its("status").should("equal", 403);
    });
  });

  it("UC13-UI06 reactivates a deactivated tag into discovery and denies non-admin access", () => {
    signIn(fixture.student);
    cy.request({ url: "/api/admin/tags", failOnStatusCode: false }).its("status").should("equal", 403);
    signIn(fixture.organizer);
    cy.request({ method: "POST", url: "/api/admin/tags", body: { name: "Denied" }, failOnStatusCode: false })
      .its("status").should("equal", 403);

    signIn(fixture.admin);
    cy.request("DELETE", `/api/admin/tags/${fixture.tag.id}`).its("body.data.action").should("equal", "deactivated");
    cy.visit("/admin?tab=tags");
    cy.contains("tr", fixture.tag.name).should("contain.text", "Inactive");
    cy.get(`button[aria-label="Activate ${fixture.tag.name}"]:visible`).click();
    cy.contains('[role="status"]', `Tag "${fixture.tag.name}" reactivated.`).should("be.visible");
    cy.contains("tr", fixture.tag.name).should("contain.text", "Active");
    cy.request("/api/events/filters").its("body.data.tags").should((items) => {
      expect(items.some((item: { id: string }) => item.id === fixture.tag.id)).to.equal(true);
    });
  });
});
