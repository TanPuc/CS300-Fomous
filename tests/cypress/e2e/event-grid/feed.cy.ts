import {
  visitGrid,
  cards,
  cardByTitle,
  expectResultCount,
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
    cy.get('[aria-label="Event view"] [aria-pressed="true"]').should(
      "have.text",
      "Grid",
    );
    cy.get('[role="tab"][aria-selected="true"]').should("contain", "Upcoming");
    expectResultCount(6);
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
    expectResultCount(10, [
      "intro-to-git-github-workshop",
      "tech-career-qa-drop-in",
      "volunteer-day-campus-briefing",
      "hcmus-interdisciplinary-ai-civic-tech-hackathon-kickoff-2026",
      "club-recruitment-round-2-portfolio",
      "ux-design-jam-accessibility-sprint",
      "robotics-open-lab-autonomous-rover",
      "community-open-mic-study-jam",
      "data-day-student-research-talks",
      "alumni-talk-software-data-careers",
    ]);
    cy.contains(
      "main article",
      "Spring Tech Festival Planning (Internal Draft)",
    ).should("not.exist");
    cy.contains("main article", "Outdoor Rooftop Stargazing Night").should(
      "not.exist",
    );

    cy.get('[aria-label="Event view"]').contains("button", "Calendar").click();
    cy.location("search").should("include", "view=calendar");
    cy.get('[role="region"][aria-label="month calendar"]').should("exist");
    cy.get('[aria-label="Event view"]').contains("button", "Grid").click();
    cy.location("pathname").should("eq", "/events");
    cy.location("search").should("not.include", "view=calendar");
  });
});
