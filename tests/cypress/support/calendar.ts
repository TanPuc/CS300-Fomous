before(() => {
  cy.task("ensureCalendarFixtures");
  cy.request("/events");
});

beforeEach(() => {
  // Just past midnight in Vietnam, still the previous day in UTC.
  cy.clock(Date.parse("2026-12-06T17:15:00Z"), ["Date"]);
});

export const anchor = "2026-12-07";
export const visit = (view = "month", date = anchor) => {
  cy.visit(`/events?view=calendar&scale=${view}&date=${date}`);
  cy.get(`[aria-label="${view} calendar"]`).should("exist");
  cy.contains('[role="status"]', "Loading events").should("not.exist");
};
export function expectCalendarEvents(expectedSlugs: string[]) {
  cy.contains('[role="status"]', "Loading events").should("not.exist");
  cy.contains('[role="alert"]', "Unable to load the event calendar").should("not.exist");
  cy.get('[role="region"][aria-label$=" calendar"]').should(($calendar) => {
    const eventSlugs = new Set(
      $calendar.find("button[data-event]").toArray().map((button) => button.dataset.event),
    );
    expect([...eventSlugs].sort()).to.deep.equal([...expectedSlugs].sort());
  });
}
export const block = (slug: string, day = anchor) =>
  cy.get(`button[data-event="${slug}"][data-day="${day}"]`);
export const preview = () => cy.get('[role="dialog"]');
export const search = () => cy.get('input[type="search"]');

// Chromium dispatches a native touch sequence in the browser viewport. The
// application runs inside Cypress's scaled iframe, so translate its center.
export async function tap(element: HTMLElement) {
  const box = element.getBoundingClientRect();
  let x = box.left + box.width / 2;
  let y = box.top + box.height / 2;
  const frame = Array.from(window.parent.document.querySelectorAll("iframe"))
    .find(iframe => iframe.contentWindow === element.ownerDocument.defaultView);
  if (!frame) throw new Error("Cypress application frame unavailable");
  const rect = frame.getBoundingClientRect();
  x = rect.left + (x * rect.width) / frame.offsetWidth;
  y = rect.top + (y * rect.height) / frame.offsetHeight;
  const dispatch = (type: string, touchPoints: { x: number; y: number }[]) =>
    Cypress.automation("remote:debugger:protocol", {
      command: "Input.dispatchTouchEvent",
      params: { type, touchPoints },
    });
  await dispatch("touchStart", [{ x, y }]);
  await dispatch("touchEnd", []);
}
export function chooseTag(name: string | RegExp) {
  const matcher =
    name === "ĐRL" || name === "DRL" ? /^[ĐD]RL$/ : name;
  cy.get("details").then(($filter) => {
    if (!$filter.prop("open")) cy.wrap($filter).find("summary").click();
  });
  cy.contains("details label", matcher).click();
  cy.get("details summary").click();
}
