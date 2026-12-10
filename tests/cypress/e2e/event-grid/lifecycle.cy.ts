import {
  visitGrid,
  cards,
  cardByTitle,
  resultCount,
  tab,
  filterSelect,
} from "../../support/event-grid";

describe("Event Grid lifecycle tabs", () => {
  it("switches between Upcoming, Happening Now, Past, and All statuses", () => {
    visitGrid();
    resultCount().should("have.text", "6 events");

    tab("Happening Now").click();
    tab("Happening Now").should("have.attr", "aria-selected", "true");
    filterSelect("Filter by status").should("have.value", "happening_now");
    resultCount().should("have.text", "2 events");
    cards().should("have.length", 2);

    cardByTitle("Intro to Git & GitHub Workshop").within(() => {
      cy.contains("button", "Registration closed").should("be.disabled");
    });
    cardByTitle("Tech Career Q&A Drop-in Session").within(() => {
      cy.contains("button", "Register").should("not.be.disabled");
    });

    tab("Past").click();
    tab("Past").should("have.attr", "aria-selected", "true");
    filterSelect("Filter by status").should("have.value", "archived");
    resultCount().should("have.text", "2 events");
    cardByTitle("Data Day: Student Research Talks").within(() => {
      cy.contains("button", "Event ended").should("be.disabled");
    });
    cardByTitle("Alumni Talk: Navigating Software & Data Careers").within(() => {
      cy.contains("button", "Event ended").should("be.disabled");
    });

    filterSelect("Filter by status").select("all");
    resultCount().should("have.text", "10 events");
    cy.get('[role="tab"][aria-selected="true"]').should("not.exist");
  });
});
