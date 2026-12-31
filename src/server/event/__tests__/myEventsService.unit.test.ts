import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getMyEventsData } from "../myEventsService";

const mocks = vi.hoisted(() => ({ select: vi.fn(), listTags: vi.fn() }));
vi.mock("@/server/db", () => ({ db: { select: mocks.select } }));
vi.mock("@/database/repositories/tags", () => ({ listTagsByEventIds: mocks.listTags }));

const now = new Date("2099-01-02T03:00:00.000Z");
const future = new Date("2099-01-04T03:00:00.000Z");
const past = new Date("2099-01-01T02:00:00.000Z");
const row = {
  eventId: "workshop", slug: "workshop", title: "Campus Workshop", bannerUrl: null, publicationStatus: "published",
  deletedAt: null, drlCategory: null, startAt: future, endAt: new Date("2099-01-04T04:00:00.000Z"),
  locationName: null, locationAddress: null, meetingUrl: "https://example.test/workshop",
  clubName: null, linkSyncStatus: "synced",
};

function returnRows(rows: object[]) {
  const query = {
    from: () => query, innerJoin: () => query, leftJoin: () => query, where: () => query,
    orderBy: async () => rows,
  };
  mocks.select.mockReturnValue(query);
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.setSystemTime(now);
  mocks.listTags.mockResolvedValue(new Map());
});
afterEach(() => vi.useRealTimers());

describe("My Events service", () => {
  it("deduplicates joined rows and preserves current, past and synced events", async () => {
    returnRows([row, row, { ...row, eventId: "past-event", startAt: past, endAt: past, linkSyncStatus: "failed" }]);
    mocks.listTags.mockResolvedValue(new Map([[row.eventId, [{ slug: "drl", name: "ĐRL" }, { slug: "workshop", name: "Workshop" }]]]));
    const data = await getMyEventsData("student");
    expect(data.registered).toMatchObject([{
      id: row.eventId, statusBadge: "Upcoming", isDrl: true, categoryTag: "Workshop",
      location: row.meetingUrl, organizerName: "Organizer", syncState: "SYNCED", canSync: true,
    }]);
    expect(data.past).toMatchObject([{ id: "past-event", statusBadge: "Past", canSync: false, syncState: "FAILED" }]);
    expect(mocks.listTags).toHaveBeenCalledWith([row.eventId, row.eventId, "past-event"]);
  });

  it("retains cancelled, unavailable, and unscheduled registrations with sync disabled", async () => {
    returnRows([
      { ...row, eventId: "cancelled", publicationStatus: "cancelled" },
      { ...row, eventId: "deleted", deletedAt: now },
      { ...row, eventId: "draft", publicationStatus: "draft" },
      { ...row, eventId: "unscheduled", startAt: null, endAt: null, linkSyncStatus: null },
      { ...row, eventId: "current", startAt: past, locationAddress: "Campus North", drlCategory: "3.1" },
    ]);
    const { registered } = await getMyEventsData("student");
    expect(registered).toMatchObject([
      { id: "cancelled", statusBadge: "Cancelled", canSync: false },
      { id: "deleted", statusBadge: "Unavailable", canSync: false },
      { id: "draft", statusBadge: "Unavailable", canSync: false },
      { id: "unscheduled", statusBadge: "Upcoming", canSync: false, syncState: "NOT_SYNCED" },
      { id: "current", statusBadge: "Happening now", location: "Campus North", isDrl: true, canSync: true },
    ]);
  });
});
