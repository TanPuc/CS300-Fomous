// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { club, draft, tag } from "../../../tests/unit/event-fixtures";
import EventGrid from "../events/EventGrid";

vi.mock("next/navigation", () => ({
  usePathname: () => "/events",
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(window.location.search),
}));

const fetchApi = vi.fn<(url: string, options?: RequestInit) => Promise<Response>>();
const published = { ...draft, publicationStatus: "published" };
const filters = () => Response.json({ data: { tags: [tag], clubs: [club] } });
const results = (page = 1) => Response.json({ data: [published], meta: { page, total: 24, totalPages: 3, limit: 8 } });
const button = (name: string) => screen.getByRole("button", { name });
const feedQuery = () => {
  const url = fetchApi.mock.calls.findLast(([path]) => path.startsWith("/api/events?"))?.[0] ?? "/api/events";
  return Object.fromEntries(new URL(url, window.location.origin).searchParams);
};

beforeEach(() => {
  window.history.replaceState(null, "", "/events");
  fetchApi.mockReset().mockImplementation(async (url) => {
    if (url.endsWith("/filters")) return filters();
    const page = Number(new URL(url, window.location.origin).searchParams.get("page") ?? 1);
    return results(page);
  });
  vi.stubGlobal("fetch", fetchApi);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("EventGrid", () => {
  it("resets pagination when filters or sort order change, and clears all filters", async () => {
    render(<EventGrid />);
    const pages = () => within(screen.getByRole("navigation", { name: "Event pages" }));
    await screen.findByRole("navigation", { name: "Event pages" });
    const setSelect = (name: string, value: string) => fireEvent.change(screen.getByLabelText(name), { target: { value } });
    fireEvent.click(pages().getByRole("button", { name: "Next page" }));
    await waitFor(() => expect(pages().getByRole("button", { name: "2" }).getAttribute("aria-current")).toBe("page"));
    fireEvent.click(pages().getByRole("button", { name: "3" }));
    await waitFor(() => expect(pages().getByRole("button", { name: "3" }).getAttribute("aria-current")).toBe("page"));
    fireEvent.click(button("Previous page"));
    await waitFor(() => expect(feedQuery().page).toBe("2"));
    setSelect("Filter by tag", tag.slug);
    setSelect("Filter by club", club.slug);
    setSelect("Filter by date range", "week");
    setSelect("Sort events", "title");
    fireEvent.click(screen.getByRole("switch", { name: "DRL only" }));
    fireEvent.click(button("Past"));
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "  robotics  " } });
    await waitFor(() => expect(feedQuery()).toEqual({
      keyword: "robotics", lifecycle: "archived", tag: tag.slug, club: club.slug,
      dateWindow: "week", drlOnly: "true", sort: "title", limit: "8",
    }));
    fireEvent.click(button("Clear filters"));
    await waitFor(() => expect(feedQuery()).toEqual({ lifecycle: "upcoming", sort: "soonest", limit: "8" }));
  });

  it("keeps search and tags when switching views and reacts to browser history", async () => {
    fetchApi.mockImplementation(async (url) => url.endsWith("/filters") ? filters() : Response.json({ data: [], meta: { total: 0, totalPages: 0 } }));
    render(<EventGrid initialTag={tag.slug} initialSearch="robotics" />);
    expect(await screen.findByText("No events found")).toBeTruthy();
    fireEvent.click(screen.getByRole("switch", { name: "DRL only" }));
    fireEvent.click(button("Calendar"));
    const params = () => new URLSearchParams(window.location.search);
    expect(params().get("view")).toBe("calendar");
    expect(params().get("scale")).toBe("month");
    expect(params().get("q")).toBe("robotics");
    expect(params().getAll("tag")).toEqual([tag.slug, "drl"]);
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "" } });
    expect(params().has("q")).toBe(false);
    fireEvent.click(button("Grid"));
    expect(params().has("view")).toBe(false);
    expect(params().has("scale")).toBe(false);
    expect(screen.getByRole("switch", { name: "DRL only" }).getAttribute("aria-checked")).toBe("true");
    act(() => {
      window.history.replaceState(null, "", "/events?view=calendar");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    expect(button("Calendar").getAttribute("aria-pressed")).toBe("true");
  });

  it("retries the feed after a failed request", async () => {
    let attempts = 0;
    fetchApi.mockImplementation(async (url) => {
      if (url.endsWith("/filters")) return filters();
      return attempts++ === 0 ? new Response(null, { status: 503 }) : results();
    });
    render(<EventGrid />);
    expect(screen.getByLabelText("Loading events")).toBeTruthy();
    expect((await screen.findByRole("alert")).textContent).toContain("Request failed with status 503");
    fireEvent.click(button("Try again"));
    expect(await screen.findByRole("link", { name: /Robotics workshop/i })).toBeTruthy();
  });
});
