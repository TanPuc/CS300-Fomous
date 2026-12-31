// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CalendarEvent } from "@/lib/events/calendar";
import EventCalendar from "../calendar/EventCalendar";
import { draft, tag } from "../../../tests/unit/event-fixtures";
import "../../../tests/unit/dialog";

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(window.location.search),
  useRouter: () => ({ refresh: vi.fn() }),
}));
vi.mock("../shared/TopNavbar", () => ({ default: () => null }));
vi.mock("../shared/SiteFooter", () => ({ default: () => null }));

const primary: CalendarEvent = {
  ...draft, startAt: "2099-01-02T02:00:00Z", endAt: "2099-01-02T03:00:00Z", publicationStatus: "published", overlaps: true,
};
const other: CalendarEvent = { ...primary, id: "other", slug: "campus-concert", title: "Campus concert", locationName: "Auditorium", tags: [], overlaps: false };
const fetchApi = vi.fn<(url: string, options?: RequestInit) => Promise<Response>>();
const button = (name: string | RegExp) => screen.getByRole("button", { name });

beforeEach(() => {
  window.history.replaceState(null, "", "/events?view=calendar&scale=day&date=2099-01-02");
  fetchApi.mockReset();
  vi.stubGlobal("fetch", fetchApi);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("EventCalendar", () => {
  it("retries the requested day, shows overlap markers, and navigates to the next week", async () => {
    let attempts = 0;
    fetchApi.mockImplementation(async (url) => {
      if (url.endsWith("/filters")) return Response.json({ data: { tags: [tag], clubs: [] } });
      return attempts++ === 0 ? new Response(null, { status: 503 }) : Response.json({ data: [primary, other] });
    });
    render(<EventCalendar embedded />);
    expect(await screen.findByText(/Unable to load the event calendar/)).toBeTruthy();
    fireEvent.click(button("Retry"));
    expect(await screen.findByRole("button", { name: /Robotics workshop/ })).toBeTruthy();
    expect(screen.getByLabelText("Overlaps another event")).toBeTruthy();
    fireEvent.click(button("week"));
    await waitFor(() => expect(screen.getByRole("region", { name: "week calendar" })).toBeTruthy());
    expect(new URLSearchParams(window.location.search).get("scale")).toBe("week");
    fireEvent.click(button("Next week"));
    expect(new URLSearchParams(window.location.search).get("date")).toBe("2099-01-09");
    await waitFor(() => expect(fetchApi).toHaveBeenCalledWith(expect.stringContaining("date=2099-01-09&view=week"), expect.anything()));
  });

  it("intersects taxonomy filters and preserves only a registered event after clearing a tag", async () => {
    fetchApi.mockImplementation(async (url) => {
      if (url.endsWith("/filters")) return Response.json({ data: { tags: [tag], clubs: [] } });
      if (url === "/api/subscriptions") return Response.json({ data: { tags: [], clubs: [] } });
      return Response.json({ data: [primary, other] });
    });
    render(<EventCalendar embedded isAuthenticated initialRegisteredEventIds={[other.id]} />);
    expect(await screen.findByRole("button", { name: /Campus concert/ })).toBeTruthy();
    fireEvent.click(screen.getByText("Filter by tags"));
    fireEvent.click(screen.getByLabelText("Workshop"));
    expect(screen.queryByRole("button", { name: /Campus concert/ })).toBeNull();
    expect(button(/Robotics workshop/)).toBeTruthy();
    fireEvent.click(screen.getByRole("switch", { name: "My registered events only" }));
    expect(screen.getByText("No events match all selected tags.")).toBeTruthy();
    fireEvent.click(button("Remove workshop"));
    expect(button(/Campus concert/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Robotics workshop/ })).toBeNull();
  });

  it("keeps a registration after cancellation fails and removes it on retry", async () => {
    let cancellations = 0;
    fetchApi.mockImplementation(async (url, options) => {
      if (url.endsWith("/filters")) return Response.json({ data: { tags: [tag], clubs: [] } });
      if (url === "/api/subscriptions") return Response.json({ data: { tags: [], clubs: [] } });
      if (options?.method === "DELETE") return new Response(null, { status: cancellations++ ? 204 : 503 });
      return Response.json({ data: [primary] });
    });
    render(<EventCalendar embedded isAuthenticated initialRegisteredEventIds={[primary.id]} />);
    fireEvent.click(await screen.findByRole("button", { name: /Robotics workshop/ }));
    const preview = within(screen.getByRole("dialog", { name: primary.title }));
    fireEvent.click(preview.getByRole("button", { name: "Unregister" }));
    expect(await screen.findByText(/confirm the cancellation/)).toBeTruthy();
    fireEvent.click(preview.getByRole("button", { name: "Unregister" }));
    expect(await preview.findByRole("button", { name: "Register" })).toBeTruthy();
    expect(fetchApi).toHaveBeenCalledWith(`/api/events/register?eventId=${primary.id}`, { method: "DELETE" });
    fireEvent.click(preview.getByRole("button", { name: "Close preview" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
