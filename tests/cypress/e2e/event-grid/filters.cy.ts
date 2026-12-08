import {
  visitGrid,
  cards,
  cardByTitle,
  resultCount,
  filterSelect,
  drlSwitch,
  searchInput,
} from "../../support/event-grid";

describe("Event Grid filters and search", () => {
  it("filters by tag, club, DRL toggle, date range, and keyword search", () => {
    visitGrid();
    resultCount().should("have.text", "6 events");

    filterSelect("Filter by tag").select("workshop");
    resultCount().should("have.text", "3 events");

    filterSelect("Filter by club").select("design-club");
    resultCount().should("have.text", "1 event");
    cardByTitle("UX Design Jam: Accessibility Sprint").should("be.visible");

    cy.contains("section[aria-label='Filter events'] button", "Clear filters")
      .click();
    resultCount().should("have.text", "6 events");

    drlSwitch().click();
    drlSwitch().should("have.attr", "aria-checked", "true");
    resultCount().should("have.text", "3 events");

    cy.contains("section[aria-label='Filter events'] button", "Clear filters")
      .click();
    filterSelect("Filter by date range").select("week");
    resultCount().should("have.text", "2 events");

    filterSelect("Filter by date range").select("month");
    resultCount().should("have.text", "5 events");

    cy.contains("section[aria-label='Filter events'] button", "Clear filters")
      .click();
    searchInput().type("Robotics");
    resultCount().should("have.text", "1 event");
    cardByTitle("Robotics Club Open Lab: Autonomous Rover Demo").should(
      "be.visible",
    );

    searchInput().clear().type("nonexistent-xyz");
    cy.contains("h2", "No events found").should("be.visible");
    cy.get("main section button").contains("Clear filters").click();
    resultCount().should("have.text", "6 events");
    cards().should("have.length", 6);
  });

  it("initializes club filter from query parameters", () => {
    visitGrid("club=design-club");
    filterSelect("Filter by club").should("have.value", "design-club");
    resultCount().should("have.text", "2 events");
  });
});
