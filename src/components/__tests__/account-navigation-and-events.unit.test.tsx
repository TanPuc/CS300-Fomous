// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PROFILE_AVATAR_UPDATED } from "@/lib/profile";
import type { MyEventItem } from "@/types/my-events";
import { MyEventsView } from "../events/MyEventsView";
import TopNavbar from "../shared/TopNavbar";
import "../../../tests/unit/dialog";

vi.mock("next/navigation", () => ({
  usePathname: () => "/profile",
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

const fetchApi = vi.fn<(url: string, options?: RequestInit) => Promise<Response>>();
const button = (name: string) => screen.getByRole("button", { name });
const item: MyEventItem = {
  id: "event-1", slug: "robotics-workshop", title: "Robotics workshop", dateDisplay: "Sat 14 Nov",
  timeDisplay: "08:00–11:00", location: "Lab A", statusBadge: "Upcoming", categoryTag: "Workshop",
  isDrl: true, organizerName: "Robotics Club", syncState: "NOT_SYNCED", canSync: true,
};

beforeEach(() => {
  fetchApi.mockReset().mockImplementation(async () => Response.json({ data: [] }));
  vi.stubGlobal("fetch", fetchApi);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("TopNavbar", () => {
  it("retries a failed account summary and refreshes the avatar cache after a profile save", async () => {
    let attempts = 0;
    fetchApi.mockImplementation(async (url) => {
      if (url !== "/api/profile/me") return Response.json({ data: [] });
      if (attempts++ === 0) return new Response(null, { status: 503 });
      return Response.json({ data: { fullName: "Alex Student", role: "student", email: "alex@example.test" } });
    });
    render(<TopNavbar role="student" />);
    const options = button("Account options");
    await act(async () => { fireEvent.click(options); });
    expect(options.getAttribute("aria-expanded")).toBe("true");
    fireEvent.pointerDown(document.body);
    expect(options.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(options);
    expect(await screen.findByText("Alex Student")).toBeTruthy();
    expect(attempts).toBe(2);
    const avatar = screen.getByRole("link", { name: "Profile and account settings" });
    fireEvent.error(avatar.querySelector("img")!);
    expect(avatar.textContent).toContain("AS");
    act(() => {
      window.dispatchEvent(new Event(PROFILE_AVATAR_UPDATED));
    });
    expect(avatar.querySelector("img")?.getAttribute("src")).toContain("v=1");
    fireEvent.keyDown(options, { key: "Escape" });
    expect(options.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(options);
    await waitFor(() => expect(attempts).toBe(3));
  });

  it("keeps controlled search in the current view and uses feed navigation for standalone search", () => {
    const onSearchChange = vi.fn();
    const { rerender } = render(<TopNavbar role="guest" searchValue="research" onSearchChange={onSearchChange} />);
    const search = () => screen.getByRole("searchbox", { name: "Search events, clubs, and tags" });
    expect((search() as HTMLInputElement).value).toBe("research");
    fireEvent.change(search(), { target: { value: "robotics" } });
    expect(onSearchChange).toHaveBeenCalledWith("robotics");
    expect(fireEvent.submit(screen.getByRole("search"))).toBe(false);
    rerender(<TopNavbar role="guest" />);
    fireEvent.change(search(), { target: { value: "workshop" } });
    expect((search() as HTMLInputElement).value).toBe("workshop");
    expect(screen.getByRole("search").getAttribute("action")).toBe("/events");
    expect(screen.queryByRole("button", { name: "Account options" })).toBeNull();
  });
});

describe("MyEventsView", () => {
  it("retries calendar sync without removing the registration", async () => {
    fetchApi.mockRejectedValueOnce(new Error("Provider unavailable"));
    fetchApi.mockResolvedValueOnce(Response.json({ syncStatus: "SYNCED" }));
    render(<MyEventsView initialRegistered={[item]} initialPast={[]} hasGoogleCalendarLinked />);
    fireEvent.click(button("Add to Google Calendar"));
    fireEvent.click(await screen.findByRole("button", { name: "Retry sync" }));
    expect(await screen.findByText("Synced to Google Calendar")).toBeTruthy();
    expect(fetchApi).toHaveBeenCalledTimes(2);
    expect(JSON.parse(String(fetchApi.mock.lastCall?.[1]?.body))).toEqual({
      eventId: item.id, syncCalendar: true, reminder: "1_hour",
    });
    fireEvent.click(button("Past"));
    expect(screen.getByText("No past events")).toBeTruthy();
    fireEvent.click(button("Registered"));
    expect(screen.getByText("Synced to Google Calendar")).toBeTruthy();
  });

  it("keeps an item when cancellation fails and removes it on retry", async () => {
    fetchApi.mockResolvedValueOnce(new Response(null, { status: 503 }));
    fetchApi.mockResolvedValueOnce(new Response(null, { status: 204 }));
    render(<MyEventsView initialRegistered={[{ ...item, syncState: "SYNCED" }]} initialPast={[]} hasGoogleCalendarLinked />);
    fireEvent.click(button("Unregister"));
    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getByText(/Google Calendar event may remain/)).toBeTruthy();
    fireEvent.click(dialog.getByRole("button", { name: "Unregister" }));
    expect(await dialog.findByText(/couldn’t confirm the cancellation/)).toBeTruthy();
    fireEvent.click(dialog.getByRole("button", { name: "Unregister" }));
    expect(await screen.findByRole("heading", { name: "No current registrations" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Browse events" }).getAttribute("href")).toBe("/events");
    expect(fetchApi).toHaveBeenLastCalledWith("/api/events/register?eventId=event-1", { method: "DELETE" });
  });
});
