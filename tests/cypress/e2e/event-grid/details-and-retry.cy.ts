import {
  visitGrid,
  cards,
  cardByTitle,
  expectResultCount,
  tab,
} from "../../support/event-grid";

describe("Event Grid details navigation and retry", () => {
  it("opens event details, club events, resources, and navigates back", () => {
    visitGrid();
    expectResultCount(6);

    cardByTitle("Volunteer Day Campus Briefing")
      .find('a[href="/events/volunteer-day-campus-briefing"]')
      .click();
    cy.location("pathname").should("eq", "/events/volunteer-day-campus-briefing");
    cy.get("h1#event-title").should("have.text", "Volunteer Day Campus Briefing");
    cy.contains("h2", "About this event").should("be.visible");
    cy.contains("h2", "Điểm Rèn Luyện").should("be.visible");
    cy.get("aside").contains("button", "Register").should("not.be.disabled").click();
    cy.contains("h2", "Sign in to register").should("be.visible");
    cy.get("body").type("{esc}");
    cy.contains("h2", "Sign in to register").should("not.exist");
    cy.contains("a", "External registration form").should(
      "have.attr",
      "href",
      "https://forms.gle/fomous-volunteer-day",
    );
    cy.contains("a", "Add to Google Calendar")
      .should("have.attr", "href")
      .and("include", "https://calendar.google.com/calendar/render");

    cy.contains("section", "Hosted by").within(() => {
      cy.contains("Volunteer Club").should("be.visible");
      cy.contains("a", "View club profile").click();
    });

    cy.location("pathname").should("eq", "/clubs/volunteer-club");
    cy.get("h1#club-title:visible").should("have.text", "Volunteer Club");
    cy.contains("a:visible", "View in feed").click();
    cy.location("pathname").should("eq", "/events");
    cy.location("search").should("include", "club=volunteer-club");
    expectResultCount(2);

    cardByTitle("Volunteer Day Campus Briefing")
      .find('a[href="/events/volunteer-day-campus-briefing"]')
      .click();
    cy.contains("a", "Back to feed").click();
    cy.location("pathname").should("eq", "/events");

    tab("Past").click();
    cardByTitle("Data Day: Student Research Talks")
      .find('a[href="/events/data-day-student-research-talks"]')
      .click();
    cy.location("pathname").should("eq", "/events/data-day-student-research-talks");
    cy.contains("h2", "Resources & materials").should("be.visible");
    cy.contains("Data Day 2026 Summary & Speaker Notes").should("be.visible");
    cy.contains("a", "Read").should("have.attr", "href", "https://research.hcmus.example.edu.vn/recaps/data-day");
    cy.contains("Combined Slide Deck (PDF)").should("be.visible");
    cy.contains("a", "Open").should("have.attr", "href", "https://research.hcmus.example.edu.vn/slides/data-day.pdf");
    cy.contains("button", "Event ended").should("be.disabled");
  });

  it("shows an error alert when loading fails and recovers on Try again", () => {
    let shouldFail = true;
    cy.intercept({ method: "GET", pathname: "/api/events" }, (req) => {
      if (shouldFail) {
        req.reply({
          statusCode: 503,
          body: { error: { message: "Service unavailable" } },
        });
      }
    });

    visitGrid();
    cy.get('[role="alert"]')
      .should("be.visible")
      .and("contain", "Unable to load events");
    cy.then(() => {
      shouldFail = false;
    });
    cy.get('[role="alert"]').contains("button", "Try again").click();

    expectResultCount(6);
    cards().should("have.length", 6);
  });
});
