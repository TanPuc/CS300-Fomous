// Global Cypress E2E support hooks.
// Calendar-specific clock freezing and fixtures live in ./calendar.ts.
// Event Grid fixtures live in ./event-grid.ts.

if (Cypress.expose("fomousCoverage")) {
  let activeWindow: (Window & { __coverage__?: object }) | undefined;
  let snapshots: object[] = [];

  const capture = (window: typeof activeWindow) => {
    if (window?.__coverage__) snapshots.push(Cypress._.cloneDeep(window.__coverage__));
  };

  Cypress.on("window:before:load", (window) => {
    activeWindow = window;
    window.addEventListener("pagehide", () => capture(window), { once: true });
  });

  afterEach(() => {
    capture(activeWindow);
    if (snapshots.length) cy.task("collectCoverage", snapshots, { log: false });
    snapshots = [];
    activeWindow = undefined;
  });
}
