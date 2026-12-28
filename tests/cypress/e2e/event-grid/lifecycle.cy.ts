import {
  visitGrid,
  cards,
  cardByTitle,
  expectResultCount,
  tab,
} from "../../support/event-grid";

describe("Event Grid lifecycle tabs", () => {
  it("switches between Upcoming, Happening Now, Past, and All statuses", () => {
    visitGrid();
    expectResultCount(6);

    tab("Happening Now").click();
    tab("Happening Now").should("have.attr", "aria-pressed", "true");
    expectResultCount(2);
    cards().should("have.length", 2);

    cardByTitle("Intro to Git & GitHub Workshop").within(() => {
      cy.contains("button", "Registration closed").should("be.disabled");
    });
    cardByTitle("Tech Career Q&A Drop-in Session").within(() => {
      cy.contains("button", "Register").should("not.be.disabled");
    });

    tab("Past").click();
    tab("Past").should("have.attr", "aria-pressed", "true");
    expectResultCount(2);
    cardByTitle("Data Day: Student Research Talks").within(() => {
      cy.contains("button", "Event ended").should("be.disabled");
    });
    cardByTitle("Alumni Talk: Navigating Software & Data Careers").within(() => {
      cy.contains("button", "Event ended").should("be.disabled");
    });

    tab("All").click();
    expectResultCount(10);
    cy.get('[aria-label="Event time period"] button[aria-pressed="true"]').should("have.text", "All");
  });
});
