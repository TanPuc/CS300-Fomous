import { action, eventPath, signIn, systemFixture, type SystemFixture } from "../../support/system";

describe("Public event discovery and media", () => {
  let fixture: SystemFixture;
  const card = () => cy.contains("main article:visible", fixture.upcoming.title);
  const search = () => cy.get('input[type="search"]:visible');

  beforeEach(() => {
    systemFixture().then((data) => { fixture = data; });
  });

  it("UC01-UI05 renders the category fallback for a missing card banner", () => {
    cy.visit(`/events?q=${encodeURIComponent(fixture.key)}`);
    card().should("contain.text", fixture.tag.name).find("img").should("not.exist");
    card().should("contain.text", fixture.club.name).and("contain.text", fixture.upcoming.venue);
  });

  it("UC03-UI01/02 searches matching titles, clubs, and venues", () => {
    cy.visit("/events");
    for (const keyword of [fixture.upcoming.title, fixture.club.name, fixture.upcoming.venue]) {
      cy.intercept({ method: "GET", pathname: "/api/events", query: { keyword } }).as("searchEvents");
      search().clear().type(keyword);
      cy.wait("@searchEvents").its("response.statusCode").should("equal", 200);
      card().should("be.visible");
      cy.get("main article:visible").each(($card) => {
        expect($card.text()).to.include(fixture.key);
      });
    }
  });

  it("UC01-UI04 / UC03-UI03/04/06 handles an unmatched punctuation query and clears it", () => {
    const keyword = `No match ${fixture.key} (A & B?)`;
    cy.intercept({ method: "GET", pathname: "/api/events", query: { keyword } }).as("noMatch");
    cy.visit("/events");
    search().type(keyword);
    cy.wait("@noMatch").its("response.statusCode").should("equal", 200);
    cy.contains("h2", "No events found").should("be.visible");
    cy.get("main article:visible").should("not.exist");
    action(/^Clear filters$/).last().click();
    search().should("have.value", "");
    cy.get("main article:visible").should("not.have.length", 0);
  });

  it("UC04-UI01/03 applies a calendar tag, shows a removable pill and clears it", () => {
    const date = new Date(Date.parse(fixture.startAt) + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
    cy.visit(`/events?view=calendar&scale=day&date=${date}`);
    cy.get("details summary").contains("Filter by tags").click();
    cy.contains("details label", fixture.tag.name).click();
    cy.get("details summary").click();
    cy.get(`button[aria-label="Remove ${fixture.tag.slug}"]`).should("be.visible");
    cy.get('[aria-label="day calendar"] button[data-event]').should(($buttons) => {
      const slugs = new Set($buttons.toArray().map((button) => button.dataset.event));
      expect([...slugs]).to.deep.equal([fixture.upcoming.slug]);
    });
    cy.get(`button[aria-label="Remove ${fixture.tag.slug}"]`).click();
    cy.location("search").should("not.include", "tag=");
  });

  it("UC06-UI01/02 provides event details and a Google Calendar template link", () => {
    cy.visit(eventPath(fixture.upcoming));
    cy.contains("h1", fixture.upcoming.title).should("be.visible");
    cy.contains("h2", "About this event").should("be.visible");
    cy.contains("main", fixture.upcoming.venue).should("be.visible");
    cy.contains("h2", "Hosted by").should("be.visible");
    cy.contains("a", "Add to Google Calendar").should(($link) => {
      const url = new URL($link.prop("href"));
      expect(url.origin).to.equal("https://calendar.google.com");
      expect(url.searchParams.get("text")).to.equal(fixture.upcoming.title);
      expect(url.searchParams.get("location")).to.include(fixture.upcoming.venue);
      expect(url.searchParams.get("dates")).to.match(/^\d{8}T\d{6}Z\/\d{8}T\d{6}Z$/);
    });
  });

  it("UC06-UI04 shows the event-not-found view with a link back to the feed", () => {
    cy.visit(`/events/unknown-${fixture.key}`, { failOnStatusCode: false });
    cy.contains("h1", "Event not found").should("be.visible");
    cy.contains("a", "Browse all events").should("have.attr", "href", "/events");
  });

  it("UC06-UI03 / SX04-01 opens the organizer club and hides its draft", () => {
    cy.visit(eventPath(fixture.upcoming));
    cy.contains("a", "View club profile").click();
    cy.location("pathname").should("equal", `/clubs/${fixture.club.slug}`);
    cy.contains("h1", fixture.club.name).should("be.visible");
    cy.contains("main", fixture.upcoming.title).should("be.visible");
    cy.contains("main", fixture.draft.title).should("not.exist");
  });

  it("SX04-02 keeps an unknown club out of the public directory", () => {
    cy.visit(`/clubs/unknown-${fixture.key}`, { failOnStatusCode: false });
    cy.contains("h1", "Club not found").should("be.visible");
  });

  it("UC07-UI01/02/03/04 browses the album, cycles photos, and closes the viewer", () => {
    const png = Cypress.Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l9sAAAAASUVORK5CYII=",
      "base64",
    );
    cy.intercept("GET", "https://media.example.test/photo-*.png", {
      body: png,
      headers: { "content-type": "image/png" },
    });
    cy.visit(eventPath(fixture.archived));
    cy.contains("h2", "Resources & materials").should("be.visible");
    cy.contains("Campus slides").should("be.visible");
    cy.contains("Campus recap notes").should("be.visible");
    cy.get('img[alt="Campus photo one"]').should("be.visible");
    action(/^Open gallery$/).click();
    const gallery = () => cy.get('dialog[open][aria-label="Event gallery"]');
    gallery().find('img[alt="Campus photo one"]').should("be.visible");
    gallery().contains("button", /^Next$/).click();
    gallery().find('img[alt="Campus photo two"]').should("be.visible");
    cy.press(Cypress.Keyboard.Keys.LEFT);
    gallery().find('img[alt="Campus photo one"]').should("be.visible");
    cy.press(Cypress.Keyboard.Keys.ESC);
    gallery().should("not.exist");
    action(/^Open gallery$/).click();
    gallery().contains("button", /^Close$/).click();
    gallery().should("not.exist");
    cy.contains("h1", fixture.archived.title).should("be.visible");
  });

  it("UC07-UI05/06 leaves event details usable with no photos or a failed image", () => {
    cy.visit(eventPath(fixture.upcoming));
    action(/^Open gallery$/).should("not.exist");
    cy.intercept("GET", "https://media.example.test/photo-*.png", { statusCode: 404, delay: 500 });
    cy.visit(eventPath(fixture.archived));
    cy.get('button[title="Campus photo one"]').should("contain.text", "Campus photo one");
    cy.get('img[alt="Campus photo one"]').should("not.exist");
    cy.contains("h1", fixture.archived.title).should("be.visible");
  });

  it("UC08-UI01/02/03/05 renders independent HTTPS resources with safe tab attributes", () => {
    cy.visit(eventPath(fixture.archived));
    const links = [
      ["https://media.example.test/slides.pdf", /Open/],
      ["https://notes.example.test/recap", /Read/],
    ] as const;
    for (const [href, label] of links) {
      cy.get(`a[href="${href}"]`).should(($link) => {
        expect($link.text()).to.match(label);
        expect($link.attr("target")).to.equal("_blank");
        expect($link.attr("rel")?.split(/\s+/)).to.include.members(["noopener", "noreferrer"]);
      });
    }
    cy.location("pathname").should("equal", eventPath(fixture.archived));
  });

  it("UC09-UI05 / SX03-03 omits the Google export for an unscheduled event", () => {
    signIn(fixture.student);
    cy.visit(eventPath(fixture.unscheduled));
    cy.contains("h1", fixture.unscheduled.title).should("be.visible");
    cy.contains("a", "Add to Google Calendar").should("not.exist");
  });
});
