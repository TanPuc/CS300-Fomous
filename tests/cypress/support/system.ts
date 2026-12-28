import type { createSystemFixture } from "../tasks";

export type SystemFixture = Awaited<ReturnType<typeof createSystemFixture>>;

export function systemFixture(options: Parameters<typeof createSystemFixture>[0] = {}) {
  return cy.task<SystemFixture>("createSystemFixture", options, { log: false });
}

export function signIn(identity: SystemFixture["student"]) {
  return cy.setCookie("__session", identity.session, { log: false });
}

export const eventPath = (event: SystemFixture["upcoming"]) => `/events/${event.slug}`;
export const managerPath = (event: SystemFixture["upcoming"]) => `/organizer/events/${event.id}`;
export const action = (label: string | RegExp) => cy.contains("button:visible", label);

export function localDateTime(value: string) {
  // The event form takes campus-local time (UTC+07:00).
  return new Date(Date.parse(value) + 7 * 60 * 60 * 1000).toISOString().slice(0, 16);
}
