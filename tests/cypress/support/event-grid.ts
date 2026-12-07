before(() => {
  cy.task("ensureEventGridFixtures");
});

export const visitGrid = (query = "") =>
  cy.visit(query ? `/events?${query}` : "/events");

export const cards = () => cy.get("main article");

export const cardByTitle = (title: string) =>
  cy.contains("main article", title);

export const resultCount = () =>
  cy.get('[role="tablist"] [aria-live="polite"]');

export const tab = (name: string) => cy.contains('[role="tab"]', name);

export const filterSelect = (label: string) =>
  cy.contains("section[aria-label='Filter events'] label", label).find("select");

export const drlSwitch = () =>
  cy.get('section[aria-label="Filter events"] button[role="switch"]');

export const sortSelect = () => cy.get('select[aria-label="Sort events"]');

export const searchInput = () => cy.get('input[type="search"]');
