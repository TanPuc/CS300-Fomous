import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  getPublicClubProfile, getUserSubscriptionSummary, listClubDirectory, listTagDirectory, safeHttpUrl,
} from "../subscriptionService";

const mocks = vi.hoisted(() => ({
  select: vi.fn(), countFollowersByTagIds: vi.fn(), countMembersByClubIds: vi.fn(), countSubscribersByClubIds: vi.fn(),
  findClubById: vi.fn(), findClubBySlug: vi.fn(), listClubCategories: vi.fn(), listTags: vi.fn(),
  listUserClubSubscriptions: vi.fn(), listUserTagSubscriptions: vi.fn(), listPublicEvents: vi.fn(),
}));
vi.mock("@/database", async () => ({
  ...(await import("@/database/schema")), ...(await import("@/database/repositories/types")), ...mocks,
}));
vi.mock("@/server/db", () => ({ db: { select: mocks.select } }));
vi.mock("@/server/event/eventService", () => ({
  EventService: { listPublicEvents: mocks.listPublicEvents },
  isUuid: (value: string) => /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(value),
}));

const date = new Date("2026-12-28T00:00:00Z");
const club = { id: "aab00000-0000-0000-0000-000000000001", name: "Robotics Club", slug: "robotics", status: "verified",
  category: "Academic", description: "Campus workshops", logoUrl: "/relative.png", websiteUrl: "https://example.test", feedSource: null, verifiedAt: date };
const tag = { id: "tag-1", slug: "workshop", name: "Workshop", description: null, color: null };
const clubSub = { clubId: club.id, notifyEmail: false, subscribedAt: date };
const tagSub = { tagId: tag.id, notifyEmail: true, subscribedAt: date };

function query(rows: object[]) {
  const result = Promise.resolve(rows);
  return Object.assign(result, { from: () => result, where: () => result, innerJoin: () => result, groupBy: () => result,
    orderBy: () => result, limit: () => result, offset: () => result });
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.select.mockImplementation(() => query([]));
  mocks.listClubCategories.mockResolvedValue(["Academic"]);
  mocks.listUserClubSubscriptions.mockResolvedValue([clubSub]);
  mocks.listUserTagSubscriptions.mockResolvedValue([tagSub]);
  mocks.countSubscribersByClubIds.mockResolvedValue(new Map([[club.id, 5]]));
  mocks.countMembersByClubIds.mockResolvedValue(new Map([[club.id, 10]]));
  mocks.countFollowersByTagIds.mockResolvedValue(new Map([[tag.id, 3]]));
});

describe("public subscription directory", () => {
  it("short-circuits a guest requesting followed clubs", async () => {
    await expect(listClubDirectory({ subscribedOnly: true })).resolves.toMatchObject({ data: [], meta: { total: 0, categories: ["Academic"] } });
    expect(mocks.select).not.toHaveBeenCalled();
    expect(mocks.listUserClubSubscriptions).not.toHaveBeenCalled();
  });

  it("returns directory counts, sanitized profile URLs, and the viewer's email preference", async () => {
    mocks.select.mockReturnValueOnce(query([club])).mockReturnValueOnce(query([{ value: 1 }]))
      .mockReturnValueOnce(query([{ clubId: club.id, upcoming: 3, total: 4 }]));
    await expect(listClubDirectory({ search: " robotics ", category: " Academic ", subscribedOnly: true, viewerUserId: "viewer" })).resolves.toMatchObject({
      data: [{ id: club.id, subscriberCount: 5, memberCount: 10, upcomingEventCount: 3, totalEventCount: 4, logoUrl: null,
        websiteUrl: "https://example.test/", verifiedAt: date.toISOString(), isSubscribed: true, notifyEmail: false }],
      meta: { total: 1, categories: ["Academic"] },
    });
    expect(mocks.countMembersByClubIds).toHaveBeenCalledWith([club.id]);
  });

  it("uses event list totals for a verified club when aggregate rows are absent", async () => {
    mocks.findClubBySlug.mockResolvedValue(club);
    mocks.findClubById.mockResolvedValue({ ...club, status: "suspended" });
    mocks.listPublicEvents.mockResolvedValueOnce({ data: [{ id: "upcoming" }], meta: { total: 2 } });
    mocks.listPublicEvents.mockResolvedValueOnce({ data: [], meta: { total: 0 } });
    mocks.listPublicEvents.mockResolvedValueOnce({ data: [{ id: "past" }], meta: { total: 5 } });
    await expect(getPublicClubProfile(club.slug, "viewer")).resolves.toMatchObject({
      club: { totalEventCount: 7, upcomingEventCount: 2, pastEventCount: 5, happeningNowEventCount: 0, notifyEmail: false },
      upcomingEvents: [{ id: "upcoming" }], pastEvents: [{ id: "past" }], happeningNowEvents: [],
    });
    await expect(getPublicClubProfile(club.id)).resolves.toBeNull();
    expect(mocks.listPublicEvents).toHaveBeenCalledTimes(3);
  });

  it("aggregates followed tags and serializes subscription timestamps", async () => {
    mocks.listTags.mockResolvedValue({ items: [tag] });
    mocks.select.mockReturnValueOnce(query([{ tagId: tag.id, value: 2 }]));
    await expect(listTagDirectory({ search: " workshop ", viewerUserId: "viewer" })).resolves.toEqual([{
      ...tag, eventCount: 2, followerCount: 3, isFollowed: true, notifyEmail: true,
    }]);
    expect(mocks.listTags).toHaveBeenCalledWith(expect.objectContaining({ isActive: true, search: "workshop" }));
    await expect(getUserSubscriptionSummary("viewer")).resolves.toEqual({ clubCount: 1, tagCount: 1, state: {
      clubs: [{ ...clubSub, subscribedAt: date.toISOString() }], tags: [{ ...tagSub, subscribedAt: date.toISOString() }],
    } });
  });

  it("translates a repository failure for the public API", async () => {
    mocks.listTags.mockRejectedValue(new Error("Database offline"));
    await expect(listTagDirectory()).rejects.toThrow("Database offline");
    expect(safeHttpUrl("mailto:club@example.test")).toBeNull();
    expect(safeHttpUrl("not a URL")).toBeNull();
  });
});
