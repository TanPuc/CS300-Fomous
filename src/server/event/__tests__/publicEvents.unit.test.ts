import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Event } from "@/database/schema";
import { EventService } from "../eventService";
import { parseEventFilters } from "../eventFilterQuery";

const mocks = vi.hoisted(() => ({
  findClubById: vi.fn(), findEventById: vi.fn(), findEventBySlug: vi.fn(), listClubs: vi.fn(),
  listCalendarEvents: vi.fn(), listEventResources: vi.fn(), listEvents: vi.fn(), listOverlappingEvents: vi.fn(),
  listTags: vi.fn(), listTagsByEventIds: vi.fn(), loadClubs: vi.fn(),
}));
vi.mock("@/database", async () => ({
  ...(await import("@/database/schema")),
  getEventLifecycleStatus: (await import("@/database/repositories/events")).getEventLifecycleStatus,
  ...mocks,
}));
vi.mock("@/server/db", () => ({ db: { select: () => ({ from: () => ({ where: mocks.loadClubs }) }) } }));

const id = "aaa00000-0000-0000-0000-000000000001";
const clubId = "bbb00000-0000-0000-0000-000000000001";
const date = new Date("2099-01-02T08:00:00Z");
const tag = { id: "workshop", slug: "workshop", name: "Workshop", color: null };
const event = {
  id, slug: "campus-workshop", title: "Campus workshop", startAt: date, endAt: new Date("2099-01-02T09:00:00Z"),
  description: "Bring your laptop", publicationStatus: "published", clubId, meetingUrl: "https://example.test/meet",
  locationName: "Lab A", createdAt: date, updatedAt: date, publishedAt: date, cancelledAt: null,
} as Event;
const page = (items: object[]) => ({ items, total: items.length, page: 1, limit: 20, totalPages: 1 });
const club = { id: clubId, name: "Robotics Club", slug: "robotics", status: "verified", logoUrl: null };

beforeEach(() => {
  vi.resetAllMocks();
  mocks.listTagsByEventIds.mockResolvedValue(new Map([[id, [tag]]]));
  mocks.loadClubs.mockResolvedValue([club]);
});

describe("parseEventFilters", () => {
  it("normalizes aliases, preserves explicit dates, and caps the page size", () => {
    const result = parseEventFilters(new URLSearchParams({
      keyword: " robots ", status: " Past ", tag: "WORKSHOP, all", tags: "workshop,DRL", clubId, drl: "1",
      dateWindow: "week", sort: "TITLE", page: "2", limit: "250", startsAfter: "2027-01-01T00:00:00Z", startsBefore: "2027-02-01T00:00:00Z",
    }));
    expect(result).toEqual({
      keyword: "robots", lifecycle: "archived", tags: ["workshop", "drl"], club: clubId, drlOnly: true,
      dateWindow: "week", startsAfter: new Date("2027-01-01T00:00:00Z"), startsBefore: new Date("2027-02-01T00:00:00Z"), sort: "title", page: 2, limit: 100,
    });
  });

  it.each([
    ["lifecycle=unsupported", "Unsupported lifecycle"], ["dateWindow=yesterday", "Unsupported dateWindow"],
    ["sort=bad", "Unsupported sort"], ["page=0", "positive integer"], ["limit=2.5", "positive integer"],
    ["startsBefore=invalid", "valid ISO-8601"], ["startsAfter=2027-02-01&startsBefore=2027-01-01", "earlier than"],
  ])("rejects invalid query %s", (query, message) => {
    expect(() => parseEventFilters(new URLSearchParams(query))).toThrow(message);
  });
});

describe("EventService", () => {
  it("lists public events with scoped tags, a computed weekly window, and normalized summaries", async () => {
    mocks.listEvents.mockResolvedValue(page([event]));
    const filters = parseEventFilters(new URLSearchParams(`club=${clubId}&tag=${id},workshop,drl&sort=latest&dateWindow=week&drlOnly=1`));
    const result = await EventService.listPublicEvents(filters);
    const [query] = mocks.listEvents.mock.lastCall!;
    expect(query).toMatchObject({ clubId, sortOrder: "desc", verifiedClubsOnly: true, publicationStatus: "published",
      tagIds: [id], tagSlugs: ["workshop", "drl"], includeDeleted: false });
    expect(query.startsBefore.getTime() - query.startsAfter.getTime()).toBe(7 * 86_400_000);
    expect(result).toMatchObject({ data: [{ id, club: { name: "Robotics Club" }, format: "Hybrid", lifecycle: "upcoming", category: "Workshop", startAt: date.toISOString() }], meta: { total: 1 } });
  });

  it("loads visible event details and falls back to related events from the same verified club", async () => {
    const related = { ...event, id: "related", slug: "related", meetingUrl: null };
    mocks.findEventBySlug.mockResolvedValue(event);
    mocks.findClubById.mockResolvedValue(club);
    mocks.listEvents.mockResolvedValueOnce(page([])).mockResolvedValueOnce(page([related]));
    mocks.listEventResources.mockResolvedValue(page([{ id: "slides", resourceType: "slides", title: "Slides", url: "https://example.test/slides", description: null, sortOrder: 0 }]));
    await expect(EventService.getPublicEventByIdOrSlug(event.slug)).resolves.toMatchObject({
      id, resources: [{ id: "slides", title: "Slides" }], relatedEvents: [{ id: "related", format: "Offline" }], publishedAt: date.toISOString(),
    });
    expect(mocks.listEvents).toHaveBeenNthCalledWith(1, expect.objectContaining({ tagSlugs: [tag.slug], excludeId: id }));
    expect(mocks.listEvents).toHaveBeenNthCalledWith(2, expect.objectContaining({ clubId, excludeId: id }));
  });

  it("never exposes drafts or events belonging to suspended clubs", async () => {
    mocks.findEventById.mockResolvedValueOnce({ ...event, publicationStatus: "draft" }).mockResolvedValueOnce(event);
    mocks.findClubById.mockResolvedValue({ ...club, status: "suspended" });
    await expect(EventService.getPublicEventByIdOrSlug(id)).resolves.toBeNull();
    await expect(EventService.getPublicEventByIdOrSlug(id)).resolves.toBeNull();
    expect(mocks.listEventResources).not.toHaveBeenCalled();
  });

  it("drops unscheduled calendar rows and preserves authoritative overlap markers", async () => {
    mocks.listCalendarEvents.mockResolvedValue([{ event, overlaps: true }, { event: { ...event, id: "no-date", startAt: null }, overlaps: false }]);
    await expect(EventService.getCalendarWindow(date, date)).resolves.toMatchObject([{ id, overlaps: true }]);
    mocks.listOverlappingEvents.mockResolvedValue([event]);
    expect(await EventService.findConflictingEvents({ startAt: date, endAt: date, excludeEventId: id })).toHaveLength(1);
    expect(mocks.listOverlappingEvents).toHaveBeenCalledWith(expect.objectContaining({ excludeEventId: id, publicationStatus: "published", verifiedClubsOnly: true }));
  });

  it("limits public filter options to active tags and verified clubs and propagates database failures", async () => {
    mocks.listTags.mockResolvedValue(page([tag]));
    mocks.listClubs.mockResolvedValue(page([club]));
    await expect(EventService.getFilterOptions()).resolves.toMatchObject({ tags: [tag], clubs: [{ id: clubId }] });
    expect(mocks.listTags).toHaveBeenCalledWith(expect.objectContaining({ isActive: true }));
    expect(mocks.listClubs).toHaveBeenCalledWith(expect.objectContaining({ status: "verified" }));
    mocks.listEvents.mockRejectedValue(new Error("Connection unavailable"));
    await expect(EventService.listPublicEvents(parseEventFilters(new URLSearchParams()))).rejects.toThrow("Connection unavailable");
  });
});
