import { action, eventPath, signIn, systemFixture, type SystemFixture } from "../../support/system";

const galleryPhoto = {
  fixture: "gallery-photo.png,null",
  headers: { "content-type": "image/png" },
};

describe("Public event discovery and media", () => {
  let fixture: SystemFixture;
  const card = () => cy.contains("main article:visible", fixture.upcoming.title);
  const search = () => cy.get('input[type="search"]:visible');

  beforeEach(() => {
    systemFixture().then((data) => { fixture = data; });
  });

  it("loads the signed-in profile menu and opens My Events from the feed", () => {
    cy.request({ url: "/api/profile/me", failOnStatusCode: false }).its("status").should("equal", 401);
    signIn(fixture.student);
    cy.intercept("GET", "/api/profile/me").as("profileSummary");
    cy.visit("/events");
    const menu = () => cy.get('button[aria-label="Account options"]:visible');
    menu().click();
    cy.wait("@profileSummary").then(({ response }) => {
      expect(response?.headers["cache-control"]).to.include("private").and.to.include("no-store");
      expect(response?.body.data).to.include({
        id: fixture.student.id, fullName: fixture.student.name, email: fixture.student.email, role: "student",
      });
    });
    cy.contains(fixture.student.email).should("be.visible");
    cy.press(Cypress.Keyboard.Keys.ESC);
    menu().should("have.attr", "aria-expanded", "false");
    menu().should("be.focused");
    menu().click();
    cy.contains("a", /^My Events$/).click();
    cy.location("pathname").should("equal", "/profile");
    cy.location("search").should("include", "tab=my-events");
  });

  it("UC01-UI05 renders the category fallback for a missing card banner", () => {
    cy.visit(`/events?q=${encodeURIComponent(fixture.key)}`);
    card().should("contain.text", fixture.tag.name).find("img").should("not.exist");
    card().should("contain.text", fixture.club.name).and("contain.text", fixture.upcoming.venue);
  });

  it("UC03-UI01 searches matching event titles", () => {
    cy.visit("/events");
    const keyword = fixture.upcoming.title;
    cy.intercept({ method: "GET", pathname: "/api/events", query: { keyword } }).as("searchTitle");
    search().clear().type(keyword);
    cy.wait("@searchTitle").its("response.statusCode").should("equal", 200);
    card().should("be.visible");
    cy.get("main article:visible").each(($card) => {
      expect($card.text()).to.include(fixture.key);
    });
  });

  it("UC03-UI02 searches matching organizing clubs and venues", () => {
    cy.visit("/events");
    for (const keyword of [fixture.club.name, fixture.upcoming.venue]) {
      cy.intercept({ method: "GET", pathname: "/api/events", query: { keyword } }).as("searchEvents");
      search().clear().type(keyword);
      cy.wait("@searchEvents").its("response.statusCode").should("equal", 200);
      card().should("be.visible");
      cy.get("main article:visible").each(($card) => {
        expect($card.text()).to.include(fixture.key);
      });
    }
  });

  it("UC03-UI06 sanitizes SQL-like and script search input without crashing", () => {
    const payload = `' OR '1'='1; <script>window.__xss=1</script>`;
    cy.intercept({ method: "GET", pathname: "/api/events", query: { keyword: payload } }).as("xssSearch");
    cy.visit("/events");
    search().type(payload);
    cy.wait("@xssSearch").its("response.statusCode").should("equal", 200);
    cy.window().its("__xss").should("be.undefined");
    cy.contains("h2", "No events found").should("be.visible");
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

  it("UC04-UI06 preserves selected tag and DRL filters when switching from Grid to Calendar", () => {
    cy.task("tagSystemEventDrl", fixture.upcoming.id);
    cy.visit(`/events?tag=${encodeURIComponent(fixture.tag.slug)}`);
    cy.get('[role="switch"]').contains("DRL only").click();
    cy.get('[aria-label="Event view"]').contains("button", "Calendar").click();
    cy.location("search").should("include", "view=calendar")
      .and("include", `tag=${fixture.tag.slug}`)
      .and("include", "tag=drl");
    cy.get(`button[aria-label="Remove ${fixture.tag.slug}"]`).should("be.visible");
    cy.get('button[aria-label="Remove drl"]').should("be.visible");
  });

  it("UC05-UI05 displays a schedule conflict alert on Event Details for an overlapping registered event", () => {
    cy.task<{ id: string; slug: string; title: string }>("createOverlappingSystemEvent", {
      clubId: fixture.club.id,
      createdBy: fixture.organizer.id,
      tagSlug: fixture.tag.slug,
      key: fixture.key,
      startAt: new Date(Date.parse(fixture.startAt) + 30 * 60_000).toISOString(),
      endAt: new Date(Date.parse(fixture.endAt) + 30 * 60_000).toISOString(),
    }).then((other) => {
      signIn(fixture.student);
      cy.request("POST", "/api/events/register", { eventId: other.id, syncCalendar: false });
      cy.visit(eventPath(fixture.upcoming));
      cy.get('aside [role="alert"]').should("be.visible")
        .and("contain.text", "Schedule conflict")
        .and("contain.text", other.title);
    });
  });

  it("UC05-UI03 validates overlap API boundaries for intersecting, disjoint, unscheduled, and invalid ranges", () => {
    cy.task<{ id: string; slug: string; title: string }>("createOverlappingSystemEvent", {
      clubId: fixture.club.id,
      createdBy: fixture.organizer.id,
      tagSlug: fixture.tag.slug,
      key: fixture.key,
      startAt: new Date(Date.parse(fixture.startAt) + 30 * 60_000).toISOString(),
      endAt: new Date(Date.parse(fixture.endAt) + 30 * 60_000).toISOString(),
    }).then((other) => {
      cy.request(`/api/events/conflicts?eventId=${fixture.upcoming.id}`).its("body.data").should((items) => {
        expect(items.some((item: { id: string }) => item.id === other.id)).to.equal(true);
      });
      const disjointStart = new Date(Date.parse(fixture.endAt) + 30 * 86_400_000).toISOString();
      const disjointEnd = new Date(Date.parse(fixture.endAt) + 30 * 86_400_000 + 3_600_000).toISOString();
      cy.request(`/api/events/conflicts?startAt=${encodeURIComponent(disjointStart)}&endAt=${encodeURIComponent(disjointEnd)}`)
        .its("body.data").should("be.empty");
      cy.request(`/api/events/conflicts?eventId=${fixture.unscheduled.id}`).its("body.data").should("be.empty");
      cy.request({
        url: `/api/events/conflicts?startAt=${encodeURIComponent(fixture.endAt)}&endAt=${encodeURIComponent(fixture.startAt)}`,
        failOnStatusCode: false,
      }).its("status").should("equal", 400);
    });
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

  it("UC07-UI01 renders recap, slides, and gallery thumbnails on an archived event", () => {
    cy.intercept("GET", "https://media.example.test/photo-*.png", galleryPhoto);
    cy.visit(eventPath(fixture.archived));
    cy.contains("h2", "Resources & materials").should("be.visible");
    cy.contains("Campus slides").should("be.visible");
    cy.contains("Campus recap notes").should("be.visible");
    cy.get('img[alt="Campus photo one"]').should("be.visible");
    cy.get('img[alt="Campus photo two"]').should("be.visible");
  });

  it("UC07-UI02 opens a high-resolution photo in the lightbox viewer", () => {
    cy.intercept("GET", "https://media.example.test/photo-*.png", galleryPhoto);
    cy.visit(eventPath(fixture.archived));
    cy.get('button[title="Campus photo one"]').click();
    cy.get('dialog[open][aria-label="Event gallery"]').within(() => {
      cy.get('img[alt="Campus photo one"]').should("be.visible");
      cy.contains("button", /^Close$/).should("be.visible");
    });
  });

  it("UC07-UI03 cycles gallery photos with Next/Previous buttons and arrow keys", () => {
    cy.intercept("GET", "https://media.example.test/photo-*.png", galleryPhoto);
    cy.visit(eventPath(fixture.archived));
    action(/^Open gallery$/).click();
    const gallery = () => cy.get('dialog[open][aria-label="Event gallery"]');
    gallery().contains("button", /^Next$/).click();
    gallery().find('img[alt="Campus photo two"]').should("be.visible");
    cy.press(Cypress.Keyboard.Keys.RIGHT);
    gallery().find('img[alt="Campus photo one"]').should("be.visible");
    cy.press(Cypress.Keyboard.Keys.LEFT);
    gallery().find('img[alt="Campus photo two"]').should("be.visible");
  });

  it("UC07-UI04 closes the lightbox via Escape and Close while keeping details open", () => {
    cy.intercept("GET", "https://media.example.test/photo-*.png", galleryPhoto);
    cy.visit(eventPath(fixture.archived));
    action(/^Open gallery$/).click();
    const gallery = () => cy.get('dialog[open][aria-label="Event gallery"]');
    gallery().should("be.visible");
    cy.press(Cypress.Keyboard.Keys.ESC);
    gallery().should("not.exist");
    action(/^Open gallery$/).click();
    gallery().contains("button", /^Close$/).click();
    gallery().should("not.exist");
    cy.contains("h1", fixture.archived.title).should("be.visible");
  });

  it("UC07-UI05 hides gallery controls when an event has no photos", () => {
    cy.visit(eventPath(fixture.upcoming));
    action(/^Open gallery$/).should("not.exist");
    cy.contains("h1", fixture.upcoming.title).should("be.visible");
  });

  it("UC07-UI06 shows a fallback with Retry when a gallery photo fails and recovers", () => {
    let fail = true;
    cy.intercept("GET", /^https:\/\/media\.example\.test\/photo-one\.png(\?.*)?$/, (req) => {
      if (fail) {
        req.reply({ statusCode: 404 });
      } else {
        req.reply(galleryPhoto);
      }
    });
    cy.intercept("GET", /^https:\/\/media\.example\.test\/photo-two\.png(\?.*)?$/, galleryPhoto);
    cy.visit(eventPath(fixture.archived));
    cy.contains("h2", "Resources & materials").scrollIntoView().should("be.visible");
    cy.get('button[aria-label="Retry loading Campus photo one"]').should("be.visible");
    cy.then(() => { fail = false; });
    cy.get('button[aria-label="Retry loading Campus photo one"]').click();
    cy.get<HTMLImageElement>('img[alt="Campus photo one"]')
      .should("be.visible")
      .then(($image) => $image[0].decode());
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
