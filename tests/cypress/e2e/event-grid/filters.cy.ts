import {
  visitGrid,
  cards,
  cardByTitle,
  expectResultCount,
  filterSelect,
  drlSwitch,
  searchInput,
} from "../../support/event-grid";

describe("Event Grid filters and search", () => {
  it("filters by tag, club, DRL toggle, date range, and keyword search", () => {
    visitGrid();
    expectResultCount(6);

    filterSelect("Filter by tag").select("workshop");
    expectResultCount(3);

    filterSelect("Filter by club").select("design-club");
    expectResultCount(1);
    cardByTitle("UX Design Jam: Accessibility Sprint").should("be.visible");

    cy.contains("section[aria-label='Filter events'] button", "Clear filters")
      .click();
    expectResultCount(6);

    drlSwitch().click();
    drlSwitch().should("have.attr", "aria-checked", "true");
    expectResultCount(3);

    cy.contains("section[aria-label='Filter events'] button", "Clear filters")
      .click();
    filterSelect("Filter by date range").select("week");
    expectResultCount(2);

    filterSelect("Filter by date range").select("month");
    expectResultCount(5);

    cy.contains("section[aria-label='Filter events'] button", "Clear filters")
      .click();
    searchInput().type("Robotics");
    expectResultCount(1);
    cardByTitle("Robotics Club Open Lab: Autonomous Rover Demo").should(
      "be.visible",
    );

    searchInput().clear().type("nonexistent-xyz");
    cy.contains("h2", "No events found").should("be.visible");
    cy.get("main section button").contains("Clear filters").click();
    expectResultCount(6);
    cards().should("have.length", 6);
  });

  it("initializes club filter from query parameters", () => {
    visitGrid("club=design-club");
    filterSelect("Filter by club").should("have.value", "design-club");
    expectResultCount(2);
  });

  it("UC01-UI06 intersects DRL and club filters, then restores the feed", () => {
    visitGrid();
    drlSwitch().click();
    filterSelect("Filter by club").select("volunteer-club");
    expectResultCount(1, ["volunteer-day-campus-briefing"]);
    cy.contains("section[aria-label='Filter events'] button", "Clear filters").click();
    expectResultCount(6);
  });
});
