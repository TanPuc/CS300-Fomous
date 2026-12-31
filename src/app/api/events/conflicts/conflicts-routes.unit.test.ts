import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "./route";

const service = vi.hoisted(() => ({
  getPublicEventByIdOrSlug: vi.fn(),
  findConflictingEvents: vi.fn(),
}));
vi.mock("@/server/event/eventService", () => ({
  EventService: service,
  isUuid: (value: string) => value === "6bfa812d-9ca0-4bd8-8cb5-55add47c9178",
}));

const id = "6bfa812d-9ca0-4bd8-8cb5-55add47c9178";
const startAt = "2099-01-01T01:00:00Z";
const endAt = "2099-01-01T02:00:00Z";
const get = (params: Record<string, string>) => GET(
  new NextRequest(`https://example.test/api/events/conflicts?${new URLSearchParams(params)}`),
);

beforeEach(() => vi.resetAllMocks());

describe("public event conflicts API", () => {
  it.each([
    [{}, "Provide either startAt & endAt or eventId."],
    [{ startAt }, "Both startAt and endAt must be provided together."],
    [{ startAt: "bad", endAt }, "startAt and endAt must be valid ISO-8601 timestamps."],
    [{ startAt: endAt, endAt: startAt }, "endAt must be strictly after startAt."],
  ] as const)("rejects incomplete or invalid time ranges", async (query, message) => {
    const response = await get(query);
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: { code: "INVALID_QUERY", message } });
    expect(service.findConflictingEvents).not.toHaveBeenCalled();
  });

  it("excludes the reference event from its own conflict results", async () => {
    service.getPublicEventByIdOrSlug.mockResolvedValue({ id, startAt, endAt });
    const rows = [{ id: "workshop", title: "Overlapping workshop" }];
    service.findConflictingEvents.mockResolvedValue(rows);
    expect(await (await get({ eventId: "  reference-event  " })).json()).toEqual({ data: rows, meta: { total: 1 } });
    expect(service.getPublicEventByIdOrSlug).toHaveBeenCalledWith("reference-event");
    expect(service.findConflictingEvents).toHaveBeenCalledWith({
      startAt: new Date(startAt), endAt: new Date(endAt), excludeEventId: id,
    });
  });

  it("accepts an explicit exclusion by UUID or public slug with a provided time range", async () => {
    service.getPublicEventByIdOrSlug.mockResolvedValue({ id });
    service.findConflictingEvents.mockResolvedValue([]);
    expect((await get({ startAt, endAt, excludeEventId: id })).status).toBe(200);
    expect(service.getPublicEventByIdOrSlug).not.toHaveBeenCalled();
    expect((await get({ startAt, endAt, excludeEventId: "excluded-event" })).status).toBe(200);
    expect(service.getPublicEventByIdOrSlug).toHaveBeenCalledWith("excluded-event");
    for (const [request] of service.findConflictingEvents.mock.calls) expect(request.excludeEventId).toBe(id);
  });

  it("returns 404 for an unknown event and an empty list for an event with no dates", async () => {
    service.getPublicEventByIdOrSlug.mockResolvedValueOnce(null).mockResolvedValueOnce({ id, startAt: null, endAt: null });
    expect((await get({ eventId: "missing" })).status).toBe(404);
    expect(await (await get({ eventId: "unscheduled" })).json()).toEqual({ data: [], meta: { total: 0 } });
    expect(service.findConflictingEvents).not.toHaveBeenCalled();
  });
});
