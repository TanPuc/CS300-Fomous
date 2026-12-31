import { beforeEach, describe, expect, it, vi } from "vitest";
import * as clubs from "../subscriptions";
import * as tags from "../tag-subscriptions";
import * as registrations from "../event-registrations";
import * as eventTags from "../event-tags";
import * as resources from "../event-resources";

const query = vi.hoisted(() => vi.fn<(sql: string, params: unknown[]) => Promise<{ rows: unknown[][] }>>());
vi.mock("../../client", async () => {
  const { drizzle } = await import("drizzle-orm/pg-proxy");
  return { db: drizzle((sql, params) => query(sql, params)) };
});

const subscribedAt = "2099-01-01T00:00:00.000Z";
const identity = { userId: "user-1", subjectId: "subject-1" };
type Filter = { page: number; limit: number; notifyEmail: boolean };
const followTypes = [
  {
    name: "club", table: "user_club_subscriptions", column: "club_id",
    list: (filter: Filter) => clubs.listSubscriptions({ ...filter, userId: identity.userId, clubId: identity.subjectId }),
    upsert: (notifyEmail?: boolean) => clubs.upsertSubscription({ userId: identity.userId, clubId: identity.subjectId, notifyEmail }),
    update: (value: { notifyEmail?: boolean }) => clubs.updateSubscription(identity.userId, identity.subjectId, value),
    count: clubs.countSubscribersByClubIds, remove: clubs.hardDeleteSubscription, listIds: clubs.listSubscribedClubIds,
  },
  {
    name: "tag", table: "user_tag_subscriptions", column: "tag_id",
    list: (filter: Filter) => tags.listTagSubscriptions({ ...filter, userId: identity.userId, tagId: identity.subjectId }),
    upsert: (notifyEmail?: boolean) => tags.upsertTagSubscription({ userId: identity.userId, tagId: identity.subjectId, notifyEmail }),
    update: (value: { notifyEmail?: boolean }) => tags.updateTagSubscription(identity.userId, identity.subjectId, value),
    count: tags.countFollowersByTagIds, remove: tags.hardDeleteTagSubscription, listIds: tags.listFollowedTagIds,
  },
];

beforeEach(() => {
  query.mockReset().mockResolvedValue({ rows: [] });
});

describe.each(followTypes)("$name subscription queries", (repository) => {
  it("lists muted follows with both identities and stable paging", async () => {
    query.mockImplementation(async (sql) => ({
      rows: sql.startsWith("select count(*)") ? [["9"]] : [],
    }));
    await expect(repository.list({ notifyEmail: false, page: 2, limit: 5 }))
      .resolves.toEqual({ items: [], page: 2, limit: 5, total: 9, totalPages: 2 });
    const [search, params] = query.mock.calls.find(([sql]) => sql.includes("order by"))!;
    expect(search).toContain(`order by "${repository.table}"."subscribed_at" asc`);
    expect(params).toEqual([identity.userId, identity.subjectId, false, 5, 5]);
  });

  it("reuses the same subscription, retains an explicit mute, and removes it by both identities", async () => {
    await repository.upsert(false);
    const [upsert, params] = query.mock.lastCall!;
    expect(upsert).toContain(`on conflict ("user_id","${repository.column}") do update`);
    expect(params).toEqual([identity.userId, identity.subjectId, false, false]);
    await repository.update({ notifyEmail: true });
    expect(query.mock.lastCall?.[1]).toEqual([true, identity.userId, identity.subjectId]);
    await repository.update({});
    expect(query.mock.lastCall?.[0]).toMatch(/^select /);
    await repository.remove(identity.userId, identity.subjectId);
    expect(query.mock.lastCall?.[0]).toContain(`delete from "${repository.table}"`);
    expect(query.mock.lastCall?.[1]).toEqual([identity.userId, identity.subjectId]);
  });

  it("returns followed IDs and grouped follower counts", async () => {
    await expect(repository.count([])).resolves.toEqual(new Map());
    expect(query).not.toHaveBeenCalled();
    query.mockResolvedValueOnce({ rows: [["subject-1", "4"], ["subject-2", "3"]] });
    await expect(repository.count(["subject-1", "subject-2"])).resolves.toEqual(new Map([["subject-1", 4], ["subject-2", 3]]));
    query.mockResolvedValueOnce({ rows: [["subject-1"], ["subject-2"]] });
    await expect(repository.listIds(identity.userId)).resolves.toEqual(["subject-1", "subject-2"]);
    expect(query.mock.lastCall?.[1]).toEqual([identity.userId]);
  });
});

describe("registration persistence", () => {
  it("creates a registration and reuses an existing active entry", async () => {
    query.mockResolvedValueOnce({ rows: [] }).mockResolvedValueOnce({
      rows: [["registration-1", "user-1", "event-1", subscribedAt, null]],
    });
    await expect(registrations.upsertEventRegistration("user-1", "event-1")).resolves.toMatchObject({ id: "registration-1" });
    expect(query.mock.lastCall?.[0]).toMatch(/^insert into "event_registrations"/);
    query.mockClear().mockResolvedValueOnce({ rows: [["registration-1", "user-1", "event-1", subscribedAt, null]] });
    await expect(registrations.upsertEventRegistration("user-1", "event-1")).resolves.toMatchObject({ id: "registration-1" });
    expect(query).toHaveBeenCalledOnce();
  });

  it("reactivates the original registration and cancels only active records", async () => {
    query.mockResolvedValueOnce({ rows: [["registration-1", "user-1", "event-1", subscribedAt, subscribedAt]] });
    await registrations.upsertEventRegistration("user-1", "event-1");
    const [reactivate, args] = query.mock.lastCall!;
    expect(reactivate).toMatch(/^update "event_registrations"/);
    expect(args).toContain(null);
    expect(args.at(-1)).toBe("registration-1");
    await registrations.cancelEventRegistration("user-1", "event-1");
    expect(query.mock.lastCall?.[0]).toContain('"event_registrations"."cancelled_at" is null');
    expect(query.mock.lastCall?.[1].slice(-2)).toEqual(["user-1", "event-1"]);
  });

  it("paginates active event registrants and joins only their current Google Calendar entry", async () => {
    query.mockImplementation(async (sql) => ({ rows: sql.startsWith("select count(*)") ? [["17"]] : [] }));
    await expect(registrations.listEventRegistrants("event-1", { search: "Alex_2026", page: 2, limit: 10 }))
      .resolves.toEqual({ items: [], total: 17, page: 2, limit: 10, totalPages: 2 });
    const [roster, params] = query.mock.calls.find(([sql]) => sql.includes("order by"))!;
    expect(roster).toContain('"calendar_connections"."revoked_at" is null');
    expect(roster).toContain('"event_registrations"."cancelled_at" is null');
    expect(params).toEqual(["google", "event-1", "event-1", ...Array(3).fill("%Alex\\_2026%"), 10, 10]);
  });
});

describe("event taxonomy and resources", () => {
  beforeEach(() => {
    query.mockImplementation(async (sql) => ({ rows: sql.startsWith("select count(*)") ? [["5"]] : [] }));
  });

  it("queries tag assignments by event and tag, and sorts multi-tag results stably", async () => {
    await expect(eventTags.listEventTags({ eventId: "event-1", tagId: "tag-1" })).resolves.toMatchObject({ total: 5 });
    expect(query.mock.calls[0][1]).toEqual(expect.arrayContaining(["event-1", "tag-1"]));
    query.mockClear();
    await expect(eventTags.listEventbyMultiTags({ tagIds: ["tag-1", "tag-2"], sortOrder: "desc", page: 2, limit: 3 }))
      .resolves.toEqual({ items: [], total: 5, page: 2, limit: 3, totalPages: 2 });
    expect(query.mock.calls[0][0]).toContain('order by "event_tags"."tagged_at" desc');
    expect(query.mock.calls[0][1]).toEqual(["tag-1", "tag-2", 3, 3]);
  });

  it("skips empty tag batches and scopes tag changes to their event association", async () => {
    await expect(eventTags.createEventTags([])).resolves.toEqual([]);
    expect(query).not.toHaveBeenCalled();
    await eventTags.createEventTags([{ eventId: "event-1", tagId: "tag-1" }, { eventId: "event-1", tagId: "tag-2" }]);
    expect(query.mock.lastCall?.[1]).toEqual(["event-1", "tag-1", "event-1", "tag-2"]);
    await eventTags.updateEventTag("event-1", "tag-1", {});
    expect(query.mock.lastCall?.[0]).toMatch(/^select /);
    await eventTags.hardDeleteEventTag("event-1", "tag-2");
    expect(query.mock.lastCall?.[0]).toMatch(/^delete from "event_tags"/);
    expect(query.mock.lastCall?.[1]).toEqual(["event-1", "tag-2"]);
  });

  it("paginates the event's resources by contributor and resource type", async () => {
    await expect(resources.listEventResources({ eventId: "event-1", resourceType: "slides", addedBy: "organizer-1", sortBy: "sortOrder", sortOrder: "desc", page: 2, limit: 3 }))
      .resolves.toEqual({ items: [], total: 5, page: 2, limit: 3, totalPages: 2 });
    expect(query.mock.calls[0][0]).toContain('order by "event_resources"."sort_order" desc');
    expect(query.mock.calls[0][1]).toEqual(["event-1", "slides", "organizer-1", 3, 3]);
  });

  it("keeps resource editing and removal scoped to the selected resource", async () => {
    await expect(resources.createEventResources([])).resolves.toEqual([]);
    expect(query).not.toHaveBeenCalled();
    await resources.updateEventResource("resource-1", { title: "Revised workshop notes", description: null });
    expect(query.mock.lastCall?.[0]).toMatch(/^update "event_resources"/);
    expect(query.mock.lastCall?.[1]).toEqual(["Revised workshop notes", null, "resource-1"]);
    await resources.updateEventResource("resource-1", {});
    expect(query.mock.lastCall?.[0]).toMatch(/^select /);
    await resources.hardDeleteEventResource("resource-1");
    expect(query.mock.lastCall?.[0]).toMatch(/^delete from "event_resources"/);
    expect(query.mock.lastCall?.[1]).toEqual(["resource-1"]);
  });
});
