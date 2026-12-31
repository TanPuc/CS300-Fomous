import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DatabaseUnAccessibleError, PlatformUnAvailableError } from "@/server/error";
import { GET as list, OPTIONS as listOptions } from "./route";
import { GET as details, OPTIONS as detailsOptions } from "./[id]/route";
import { GET as calendar } from "./calendar/route";

const service = vi.hoisted(() => ({
  listPublicEvents: vi.fn(), getPublicEventByIdOrSlug: vi.fn(), getCalendarWindow: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/server/event/eventService", () => ({ EventService: service }));

const request = (suffix = "", method = "GET") =>
  new NextRequest(`http://example.test/api/events${suffix}`, { method });
const params = (id: string) => ({ params: Promise.resolve({ id }) });
const event = { id: "event-1", slug: "robotics-workshop", title: "Robotics Workshop" };

beforeEach(() => vi.resetAllMocks());
afterEach(() => vi.restoreAllMocks());

describe("public event routes", () => {
  it("lists filtered events and provides an OPTIONS response for public clients", async () => {
    const page = { data: [event], meta: { total: 1 } };
    service.listPublicEvents.mockResolvedValue(page);
    const listed = await list(request("?q=robotics&status=happening&tag=engineering&tags=all,Engineering,workshop&drl=true&limit=2"));
    expect(await listed.json()).toEqual(page);
    expect(service.listPublicEvents).toHaveBeenCalledWith(expect.objectContaining({
      keyword: "robotics", lifecycle: "happening_now", tags: ["engineering", "workshop"], drlOnly: true, limit: 2,
    }));
    expect((await listOptions(request("", "OPTIONS"))).status).toBe(204);
    expect((await detailsOptions(request("/event-1", "OPTIONS"))).status).toBe(204);
  });

  it("rejects an invalid filter before contacting the event service", async () => {
    const response = await list(request("?page=-1"));
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: { code: "INVALID_QUERY" } });
    expect(service.listPublicEvents).not.toHaveBeenCalled();
  });

  it.each([
    [new PlatformUnAvailableError(), 503, "PLATFORM_UNAVAILABLE"],
    [new DatabaseUnAccessibleError(), 500, "DATABASE_UNAVAILABLE"],
    [new Error("lookup failed"), 500, "INTERNAL_SERVER_ERROR"],
  ] as const)("returns a stable response for %s", async (error, status, code) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    service.listPublicEvents.mockRejectedValue(error);
    const response = await list(request());
    expect(response.status).toBe(status);
    expect(await response.json()).toMatchObject({ error: { code } });
  });

  it("looks up an event by its trimmed slug and distinguishes a missing identifier from an unknown event", async () => {
    service.getPublicEventByIdOrSlug.mockResolvedValueOnce(event).mockResolvedValueOnce(null);
    expect((await details(request(), params("  "))).status).toBe(400);
    const found = await details(request(), params(" robotics-workshop "));
    expect(await found.json()).toEqual({ data: event });
    expect(service.getPublicEventByIdOrSlug).toHaveBeenCalledWith(event.slug);
    expect((await details(request(), params("unknown"))).status).toBe(404);
  });

  it.each([
    [new DatabaseUnAccessibleError(), "DATABASE_UNAVAILABLE"],
    [new Error("lookup failed"), "INTERNAL_SERVER_ERROR"],
  ] as const)("distinguishes detail lookup failures with %s", async (error, code) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    service.getPublicEventByIdOrSlug.mockRejectedValue(error);
    const response = await details(request(), params(event.id));
    expect(response.status).toBe(500);
    expect(await response.json()).toMatchObject({ error: { code } });
  });

  it("uses the local-day calendar window and handles invalid parameters and database errors", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    service.getCalendarWindow.mockResolvedValueOnce([event]).mockRejectedValueOnce(new Error("Calendar unavailable"));
    expect((await calendar(request("/calendar?date=2026-06-23&view=year"))).status).toBe(400);
    expect(service.getCalendarWindow).not.toHaveBeenCalled();
    const response = await calendar(request("/calendar?date=2026-06-23&view=day"));
    expect(await response.json()).toEqual({ data: [event] });
    expect(service.getCalendarWindow).toHaveBeenCalledWith(
      new Date("2026-06-22T17:00:00Z"), new Date("2026-06-23T17:00:00Z"),
    );
    expect((await calendar(request("/calendar?date=2026-06-23"))).status).toBe(500);
  });
});
