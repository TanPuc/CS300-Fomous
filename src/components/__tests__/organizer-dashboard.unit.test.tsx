// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import OrganizerDashboard from "../organizer/OrganizerDashboard";
import { club, draft } from "../../../tests/unit/event-fixtures";
import "../../../tests/unit/dialog";

vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(window.location.search) }));

const fetchApi = vi.fn<(url: string, options?: RequestInit) => Promise<Response>>();
const button = (name: string) => screen.getByRole("button", { name });
const listing = (data: object[]) => Response.json({ data, clubs: [club], meta: { total: data.length, totalPages: 1 } });
const path = `/api/organizer/events/${draft.id}`;

beforeEach(() => {
  fetchApi.mockReset();
  vi.stubGlobal("fetch", fetchApi);
  window.history.replaceState(null, "", "/organizer");
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("OrganizerDashboard", () => {
  it("retries a failed filtered listing and builds the correct event management links", async () => {
    window.history.replaceState(null, "", `/organizer?status=draft&clubId=${club.id}&lifecycle=upcoming&search=robotics&page=2`);
    fetchApi.mockResolvedValueOnce(Response.json({ error: { message: "Failed to load your events" } }, { status: 503 }));
    fetchApi.mockResolvedValueOnce(listing([draft]));
    render(<OrganizerDashboard />);
    expect(await screen.findByText("Failed to load your events")).toBeTruthy();
    fireEvent.click(button("Retry"));
    const row = within(await screen.findByRole("row", { name: /Robotics workshop/ }));
    expect(row.getByRole("link", { name: "Manage" }).getAttribute("href")).toBe(`/organizer/events/${draft.id}`);
    expect(row.getByRole("link", { name: "Edit" }).getAttribute("href")).toBe(`/organizer/events/${draft.id}?view=edit`);
    expect(fetchApi).toHaveBeenLastCalledWith(`/api/organizer/events?search=robotics&clubId=${club.id}&status=draft&lifecycle=upcoming&page=2`, expect.objectContaining({ cache: "no-store" }));
    fireEvent.change(screen.getByLabelText(/Search/), { target: { value: " updated " } });
    await waitFor(() => expect(new URLSearchParams(window.location.search).get("search")).toBe("updated"));
    expect(new URLSearchParams(window.location.search).has("page")).toBe(false);
  });

  it("publishes, cancels, and deletes an event, refreshing the row after each confirmed action", async () => {
    let current = draft;
    let deleted = false;
    fetchApi.mockImplementation(async (url, options) => {
      if (url.endsWith("/publish")) current = { ...current, publicationStatus: "published" };
      if (url.endsWith("/cancel")) current = { ...current, publicationStatus: "cancelled" };
      if (options?.method === "DELETE") deleted = true;
      return url.includes("?") ? listing(deleted ? [] : [current]) : Response.json({ data: current });
    });
    render(<OrganizerDashboard />);
    const row = async () => within(await screen.findByRole("row", { name: /Robotics workshop/ }));
    fireEvent.click((await row()).getByRole("button", { name: "Publish" }));
    fireEvent.click(button("Confirm & publish"));
    expect(await screen.findByText(/Published.*student feed/)).toBeTruthy();
    expect(fetchApi).toHaveBeenCalledWith(`${path}/publish`, expect.objectContaining({
      method: "POST", body: JSON.stringify({ expectedUpdatedAt: draft.updatedAt }),
    }));
    fireEvent.click(await (await row()).findByRole("button", { name: "Cancel" }));
    fireEvent.change(document.getElementById("cancel-event-reason")!, { target: { value: "Venue closed" } });
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Cancel event" }));
    expect(await screen.findByText('Cancelled "Robotics workshop".')).toBeTruthy();
    expect(fetchApi).toHaveBeenCalledWith(`${path}/cancel`, expect.objectContaining({
      method: "POST", body: JSON.stringify({ reason: "Venue closed" }),
    }));
    fireEvent.click((await row()).getByRole("button", { name: "Delete" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Delete event" }));
    expect(await screen.findByText('Deleted "Robotics workshop".')).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole("row", { name: /Robotics workshop/ })).toBeNull());
  });
});
