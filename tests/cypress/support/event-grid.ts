before(() => {
  cy.task("ensureEventGridFixtures");
});

export const visitGrid = (query = "") =>
  cy.visit(query ? `/events?${query}` : "/events");

export const cards = () => cy.get("main:visible article:visible");

export const cardByTitle = (title: string) =>
  cy.contains("main:visible article:visible", title);

export function expectResultCount(total: number) {
  cards().should("have.length", Math.min(total, 8));
  if (total > 8) {
    cy.get('nav[aria-label="Event pages"] button[aria-current="page"]')
      .should("have.text", "1");
  } else {
    cy.get('nav[aria-label="Event pages"]').should("not.exist");
  }
}

export const tab = (name: string) => cy.contains('[role="tab"]', name);

export const filterSelect = (label: string) =>
  cy.contains("section[aria-label='Filter events'] label", label).find("select");

export const drlSwitch = () =>
  cy.get('section[aria-label="Filter events"] button[role="switch"]');

export const sortSelect = () => cy.get('select[aria-label="Sort events"]');

export const searchInput = () => cy.get('input[type="search"]');
