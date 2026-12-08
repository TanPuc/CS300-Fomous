import {
  visitGrid,
  cards,
  resultCount,
  filterSelect,
  sortSelect,
} from "../../support/event-grid";

describe("Event Grid sorting and pagination", () => {
  it("sorts upcoming events and paginates multi-page results", () => {
    visitGrid();
    resultCount().should("have.text", "6 events");
    cy.get('nav[aria-label="Event pages"]').should("not.exist");

    cards()
      .first()
      .find("h2")
      .should("have.text", "Volunteer Day Campus Briefing");
    cards()
      .last()
      .find("h2")
      .should("have.text", "Community Open Mic & Exam Study Jam");

    sortSelect().select("latest");
    cards()
      .first()
      .find("h2")
      .should("have.text", "Community Open Mic & Exam Study Jam");
    cards()
      .last()
      .find("h2")
      .should("have.text", "Volunteer Day Campus Briefing");

    sortSelect().select("title");
    cards()
      .first()
      .find("h2")
      .should("have.text", "Community Open Mic & Exam Study Jam");
    cards()
      .last()
      .find("h2")
      .should("have.text", "Volunteer Day Campus Briefing");

    filterSelect("Filter by status").select("all");
    resultCount().should("have.text", "10 events");
    cards().should("have.length", 6);

    cy.get('nav[aria-label="Event pages"]').within(() => {
      cy.get('[aria-current="page"]').should("have.text", "1");
      cy.get('[aria-label="Previous page"]').should("be.disabled");
      cy.get('[aria-label="Next page"]').should("not.be.disabled").click();
    });

    cards().should("have.length", 4);
    cy.get('nav[aria-label="Event pages"]').within(() => {
      cy.get('[aria-current="page"]').should("have.text", "2");
      cy.get('[aria-label="Next page"]').should("be.disabled");
      cy.get('[aria-label="Previous page"]').should("not.be.disabled").click();
    });

    cards().should("have.length", 6);
    cy.get('nav[aria-label="Event pages"] [aria-current="page"]').should(
      "have.text",
      "1",
    );

    cy.get('nav[aria-label="Event pages"] [aria-label="Next page"]').click();
    cy.get('nav[aria-label="Event pages"] [aria-current="page"]').should(
      "have.text",
      "2",
    );

    sortSelect().select("soonest");
    cy.get('nav[aria-label="Event pages"] [aria-current="page"]').should(
      "have.text",
      "1",
    );
  });
});
