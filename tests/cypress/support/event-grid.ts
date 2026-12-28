before(() => {
  cy.task("ensureEventGridFixtures");
});

export const visitGrid = (query = "") =>
  cy.visit(query ? `/events?${query}` : "/events");

export const cards = () => cy.get("main:visible article:visible");

export const cardByTitle = (title: string) =>
  cy.contains("main:visible article:visible", title);

export function expectResultCount(total: number, expectedSlugs?: string[]) {
  const pageSize = 8;
  const pageCount = Math.ceil(total / pageSize);
  const pagination = 'nav[aria-label="Event pages"]';
  const seen = new Set<string>();

  for (let page = 1; page <= pageCount; page++) {
    if (page > 1) {
      cy.get(`${pagination} [aria-label="Next page"]`).click();
    }
    if (pageCount > 1) {
      cy.get(`${pagination} [aria-current="page"]`).should("have.text", String(page));
      cy.get(`${pagination} button:not([aria-label])`).should("have.length", pageCount);
    }
    cards().should("have.length", Math.min(pageSize, total - (page - 1) * pageSize))
      .find('a[aria-label^="Open event details:"]')
      .then(($links) => {
        for (const link of $links) {
          const href = link.getAttribute("href") ?? "";
          expect(href).to.match(/^\/events\/[^/]+$/);
          expect(seen.has(href), `duplicate event ${href}`).to.equal(false);
          seen.add(href);
        }
      });
  }

  cy.then(() => {
    expect(seen.size).to.equal(total);
    if (expectedSlugs) {
      expect([...seen].sort()).to.deep.equal(expectedSlugs.map((slug) => `/events/${slug}`).sort());
    }
  });
  if (pageCount > 1) {
    cy.get(`${pagination} [aria-label="Next page"]`).should("be.disabled");
    cy.contains(`${pagination} button`, /^1$/).click();
    cy.get(`${pagination} [aria-current="page"]`).should("have.text", "1");
    cards().should("have.length", pageSize);
  } else {
    cy.get(pagination).should("not.exist");
  }
}

export const tab = (name: string) => cy.contains('[aria-label="Event time period"] button', name);

export const filterSelect = (label: string) =>
  cy.contains("section[aria-label='Filter events'] label", label).find("select");

export const drlSwitch = () =>
  cy.get('section[aria-label="Filter events"] button[role="switch"]');

export const sortSelect = () => cy.get('select[aria-label="Sort events"]');

export const searchInput = () => cy.get('input[type="search"]');
