import {
  visitGrid,
  cards,
  cardByTitle,
  resultCount,
  filterSelect,
} from "../../support/event-grid";

describe("Event Grid feed", () => {
  it("renders the default upcoming event grid, card metadata, and view switcher", () => {
    visitGrid();
    cy.get("h1").should("have.text", "Discover events");
    cy.get('nav[aria-label="Main navigation"] [aria-current="page"]').should(
      "have.text",
      "Feed",
    );
    cy.get('[aria-label="Event view"] [aria-current="page"]').should(
      "have.text",
      "Grid",
    );
    cy.get('[role="tab"][aria-selected="true"]').should("contain", "Upcoming");
    resultCount().should("have.text", "6 events");
    cards().should("have.length", 6);

    cardByTitle("Volunteer Day Campus Briefing").within(() => {
      cy.contains("Upcoming").should("be.visible");
      cy.contains("Offline").should("be.visible");
      cy.contains("DRL").should("be.visible");
      cy.contains("button", "Register").should("not.be.disabled").click();
    });
    cy.contains("h2", "Sign in to register").should("be.visible");
    cy.get("body").type("{esc}");
    cy.contains("h2", "Sign in to register").should("not.exist");

    cardByTitle("Community Open Mic & Exam Study Jam").within(() => {
      cy.contains("button", "Register").should("not.be.disabled");
    });

    filterSelect("Filter by status").select("all");
    resultCount().should("have.text", "10 events");
    cy.contains(
      "main article",
      "Spring Tech Festival Planning (Internal Draft)",
    ).should("not.exist");
    cy.contains("main article", "Outdoor Rooftop Stargazing Night").should(
      "not.exist",
    );

    cy.get('[aria-label="Event view"]').contains("a", "Calendar").click();
    cy.location("pathname").should("eq", "/calendar");
    cy.get('nav[aria-label="Event view"]').contains("a", "Grid").click();
    cy.location("pathname").should("eq", "/events");
  });
});
