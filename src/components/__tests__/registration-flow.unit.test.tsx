// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ComponentProps } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RegistrationFlowModal } from "../registration/RegistrationFlowModal";
import "../../../tests/unit/dialog";

const { push } = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
  usePathname: () => "/events/robotics-workshop",
}));

const fetchApi = vi.fn();
const event = {
  id: "event-1", slug: "robotics-workshop", title: "Robotics workshop",
  dateDisplay: "Sat 14 Nov", timeDisplay: "08:00–11:00",
  startIso: "2099-11-14T01:00:00Z", endIso: "2099-11-14T04:00:00Z",
  location: "Lab A", tags: [{ label: "Workshop" }],
};

const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
function openRegistration(overrides: Partial<ComponentProps<typeof RegistrationFlowModal>> = {}) {
  const callbacks = { onRegistered: vi.fn(), onUnregistered: vi.fn(), onClose: vi.fn() };
  render(<RegistrationFlowModal isOpen event={event} isAuthenticated hasGoogleCalendarLinked {...callbacks} {...overrides} />);
  return callbacks;
}

beforeEach(() => {
  fetchApi.mockReset();
  push.mockClear();
  vi.stubGlobal("fetch", fetchApi);
  window.history.replaceState(null, "", "/events/robotics-workshop");
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("RegistrationFlowModal", () => {
  it("preserves the event destination for both sign-in and sign-up", () => {
    openRegistration({ isAuthenticated: false });
    click("Sign in");
    click("Register an account");
    expect(push.mock.calls).toEqual([
      ["/auth/login?returnTo=%2Fevents%2Frobotics-workshop"],
      ["/auth/login?screen_hint=signup&returnTo=%2Fevents%2Frobotics-workshop"],
    ]);
    expect(fetchApi).not.toHaveBeenCalled();
  });

  it("lets a user back out of calendar consent and register without sync", async () => {
    fetchApi.mockResolvedValue(Response.json({ registered: true }));
    const callbacks = openRegistration({ hasGoogleCalendarLinked: false });
    click("Register & sync to Google Calendar");
    expect(screen.getByRole("heading", { name: "Connect Google Calendar" })).toBeTruthy();
    click("Not now");
    click("Register without sync");
    expect(await screen.findByRole("link", { name: "View My Events" })).toBeTruthy();
    expect(callbacks.onRegistered).toHaveBeenCalledOnce();
    expect(JSON.parse(fetchApi.mock.calls[0][1].body)).toEqual({ eventId: event.id, syncCalendar: false });
  });

  it("shows the provider link after saving the selected reminder", async () => {
    const calendarEventUrl = "https://calendar.google.com/calendar/event?eid=fixture";
    fetchApi.mockResolvedValue(Response.json({ registered: true, syncStatus: "SYNCED", calendarEventUrl }));
    openRegistration();
    click("Register & add to Google Calendar");
    fireEvent.click(screen.getByRole("radio", { name: /both/i }));
    click("Add to calendar");
    expect((await screen.findByRole("link", { name: "Open in Google Calendar" })).getAttribute("href")).toBe(calendarEventUrl);
    expect(JSON.parse(fetchApi.mock.calls[0][1].body)).toEqual({
      eventId: event.id, syncCalendar: true, reminder: "both",
    });
  });

  it("keeps the registration if sync fails, and lets the user retry successfully", async () => {
    fetchApi.mockResolvedValueOnce(Response.json({ registered: true, syncStatus: "FAILED" }));
    fetchApi.mockResolvedValueOnce(Response.json({ registered: true, syncStatus: "SYNCED" }));
    const callbacks = openRegistration();
    click("Register & add to Google Calendar");
    click("Add to calendar");
    expect(await screen.findByRole("heading", { name: "Calendar sync failed" })).toBeTruthy();
    expect(callbacks.onRegistered).toHaveBeenCalledOnce();
    click("Retry sync");
    expect((await screen.findByRole("link", { name: "Open in Google Calendar" })).getAttribute("href")).toBe("https://calendar.google.com");
  });

  it("shows an ended-event API error without marking the user registered", async () => {
    fetchApi.mockResolvedValue(Response.json({ code: "EVENT_ENDED", error: "Event has already ended." }, { status: 409 }));
    const callbacks = openRegistration();
    click("Register without sync");
    expect((await screen.findByRole("alert")).textContent).toContain("Event has already ended.");
    expect(callbacks.onRegistered).not.toHaveBeenCalled();
  });

  it("restores registration after a failed OAuth return and allows cancellation after retrying", async () => {
    window.history.replaceState(null, "", "/events/robotics-workshop?calendarError=denied&eventId=event-1&keep=yes");
    fetchApi.mockResolvedValueOnce(Response.json({ registered: true }));
    fetchApi.mockResolvedValueOnce(Response.json({ error: "Unavailable" }, { status: 503 }));
    fetchApi.mockResolvedValueOnce(Response.json({}));
    const callbacks = openRegistration({ initialStep: "CONNECT_FAILED", autoRegisterOnReturn: true });
    expect(await screen.findByRole("heading", { name: "Google Calendar connection failed" })).toBeTruthy();
    expect(window.location.search).toBe("?keep=yes");
    expect(callbacks.onRegistered).toHaveBeenCalledOnce();
    click("Cancel registration");
    expect((await screen.findByRole("alert")).textContent).toContain("couldn’t confirm the cancellation");
    expect(callbacks.onClose).not.toHaveBeenCalled();
    click("Cancel registration");
    await vi.waitFor(() => expect(callbacks.onUnregistered).toHaveBeenCalledOnce());
    expect(callbacks.onClose).toHaveBeenCalledOnce();
    expect(fetchApi).toHaveBeenLastCalledWith("/api/events/register?eventId=event-1", { method: "DELETE" });
  });
});
