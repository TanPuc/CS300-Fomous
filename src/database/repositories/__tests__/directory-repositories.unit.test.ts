import { beforeEach, describe, expect, it, vi } from "vitest";
import * as events from "../events";
import * as clubs from "../clubs";
import * as tags from "../tags";
import * as connections from "../calendar-connections";
import * as links from "../calendar-event-links";
import { listAdminUsers, listAdminAuditLogs } from "../admin-audit-logs";
import { createClubAuditLog, listClubAuditLogs } from "../club-audit-logs";
import { createEventAuditLog, listEventAuditLogs } from "../event-audit-logs";
import { countFeedReviewBuckets, findQueueNeighbors, listFeedExtractedEventsWithPosts } from "../feed-extracted-events";
import * as memberships from "../club-memberships";
import * as digestRuns from "../email-digest-runs";
import { createEmailDeliveries, listEmailDeliveries } from "../email-deliveries";
import * as users from "../users";
import * as feedRuns from "../feed-fetch-runs";
import * as checkpoints from "../feed-fetch-checkpoints";

const query = vi.hoisted(() => vi.fn<(sql: string, params: unknown[]) => Promise<{ rows: unknown[][] }>>());

vi.mock("../../client", async () => {
  const { drizzle } = await import("drizzle-orm/pg-proxy");
  return { db: drizzle((sql, params) => query(sql, params)) };
});

beforeEach(() => {
  query.mockReset().mockResolvedValue({ rows: [] });
});

describe("club and event audit queries", () => {
  const actor = { actorRole: "platform_admin" as const, actorNameSnapshot: "Campus Admin", actorEmailSnapshot: "admin@example.test" };

  it("records action, snapshot names and reasons even when a removed entity has no identifier", async () => {
    await createClubAuditLog({
      ...actor, action: "rejected", clubNameSnapshot: "New club", reason: "Duplicate proposal",
    });
    await createEventAuditLog({
      ...actor, action: "hard_deleted", eventTitleSnapshot: "Removed workshop", reason: "Duplicate draft",
    });
    expect(query).toHaveBeenNthCalledWith(1, expect.stringMatching(/insert into "club_audit_logs".*returning/),
      expect.arrayContaining(["New club", "rejected", "Duplicate proposal"]));
    expect(query).toHaveBeenNthCalledWith(2, expect.stringMatching(/insert into "event_audit_logs".*returning/),
      expect.arrayContaining(["Removed workshop", "hard_deleted", "Duplicate draft"]));
  });

  it("avoids querying clubs outside an empty authorized scope", async () => {
    const scoped = { clubIds: [], page: 2, limit: 10 };
    await expect(listClubAuditLogs(scoped)).resolves.toMatchObject({ items: [], total: 0, page: 2, limit: 10 });
    await expect(listEventAuditLogs(scoped)).resolves.toMatchObject({ items: [], total: 0, page: 2, limit: 10 });
    expect(query).not.toHaveBeenCalled();
  });

  it("filters club governance history by scope, actor, action, and literal search text", async () => {
    query.mockImplementation(async (sql) => ({ rows: sql.startsWith("select count(*)") ? [["12"]] : [] }));
    const result = await listClubAuditLogs({
      clubId: "club-1", clubIds: ["club-1", "club-2"], actorId: "admin-1",
      action: "approved", actions: ["approved", "rejected"], search: " 50%_off ", page: 2, limit: 5,
    });
    expect(result).toMatchObject({ total: 12, page: 2, limit: 5, totalPages: 3 });
    expect(query).toHaveBeenNthCalledWith(1,
      expect.stringMatching(/"club_id" in .*"actor_id" = .*"action" = .*"reason" ilike .*order by .*"created_at" desc, .*"id" desc/),
      expect.arrayContaining(["club-1", "club-2", "admin-1", "approved", "rejected", "%50\\%\\_off%", 5]));
    expect(query).toHaveBeenNthCalledWith(2, expect.stringContaining('count(*) from "club_audit_logs" where'), expect.any(Array));
  });

  it("filters event audit entries by identity, permitted clubs, and moderator role", async () => {
    query.mockImplementation(async (sql) => ({ rows: sql.startsWith("select count(*)") ? [["4"]] : [] }));
    const result = await listEventAuditLogs({
      eventId: "event-1", clubIds: ["club-2"], actorRole: "platform_admin", action: "cancelled",
      actions: ["cancelled", "soft_deleted"], search: "venue", page: 2, limit: 2,
    });
    expect(result).toMatchObject({ total: 4, page: 2, totalPages: 2 });
    expect(query).toHaveBeenNthCalledWith(1,
      expect.stringMatching(/"club_id" in .*"event_id" = .*"action" in .*"actor_role" = .*"event_title_snapshot" ilike .*"reason" ilike/),
      expect.arrayContaining(["event-1", "club-2", "platform_admin", "cancelled", "soft_deleted", "%venue%", 2]));
    expect(query).toHaveBeenNthCalledWith(2, expect.stringContaining('count(*) from "event_audit_logs" where'), expect.any(Array));
  });
});

describe("event queries", () => {
  it("scopes a filtered search to verified clubs and intersects distinct tag IDs and slugs", async () => {
    query.mockImplementation(async (sql) => ({ rows: sql.startsWith("select count(*)") ? [["32"]] : [] }));
    const rangeStart = new Date("2026-12-01T00:00:00Z");
    const rangeEnd = new Date("2027-01-01T00:00:00Z");
    const result = await events.listEvents({
      search: "50%_complete", clubId: "club-1", clubIds: ["club-1", "club-2"], clubSlug: "robotics",
      createdBy: "organizer-1", excludeId: "event-0", publicationStatus: "published",
      publicationStatuses: ["published", "draft"], tagIds: ["a", "a", "b"], tagSlugs: ["hands-on", "hands-on"],
      startsAfter: rangeStart, startsBefore: rangeEnd, verifiedClubsOnly: true, lifecycle: "upcoming",
      sortBy: "title", sortOrder: "desc", page: 2, limit: 10,
    });

    expect(result).toMatchObject({ items: [], total: 32, page: 2, limit: 10, totalPages: 4 });
    const [sql, params] = query.mock.calls.find(([statement]) => statement.includes("order by"))!;
    expect(sql).toContain('"events"."title" ilike');
    expect(sql).toContain('"events"."deleted_at" is null');
    expect(sql).toContain('"clubs"."status"');
    expect(sql.match(/having count\(distinct/g)).toHaveLength(2);
    expect(sql).toMatch(/order by "events"\."title" DESC NULLS LAST/);
    expect(params).toEqual(expect.arrayContaining([
      "%50\\%\\_complete%", "club-1", "club-2", "robotics", "organizer-1", "event-0", "verified", "draft", "a", "b", "hands-on", 1, 2,
      rangeStart.toISOString(), rangeEnd.toISOString(),
    ]));
    expect(params.slice(-2)).toEqual([10, 10]);
  });

  it("avoids a database query when no allowed clubs exist", async () => {
    await expect(events.listEvents({ clubIds: [] })).resolves.toMatchObject({ items: [], total: 0 });
    expect(query).not.toHaveBeenCalled();
  });

  it.each(["happening_now", "archived"] as const)("applies the %s lifecycle cutoff", async (lifecycle) => {
    await events.listEvents({ lifecycle });
    const sql = query.mock.calls[0][0];
    expect(sql).toMatch(lifecycle === "archived"
      ? /"events"\."end_at" is not null and "events"\."end_at" <=/
      : /"events"\."start_at" is not null and "events"\."start_at" <=/);
  });

  it("uses strict overlap boundaries and limits calendar conflict joins to public events", async () => {
    const startAt = new Date("2027-01-01T10:00:00Z");
    const endAt = new Date("2027-01-01T11:00:00Z");
    await expect(events.listOverlappingEvents({ startAt, endAt, excludeEventId: "self", verifiedClubsOnly: true })).resolves.toEqual([]);
    await expect(events.listCalendarEvents(startAt, endAt)).resolves.toEqual([]);
    const [overlaps, params] = query.mock.calls[0];
    expect(overlaps).toMatch(/"start_at" < .*"end_at" >/);
    expect(params).toEqual(expect.arrayContaining(["self", "verified", startAt.toISOString(), endAt.toISOString()]));
    const [calendar, calendarParams] = query.mock.calls[1];
    expect(calendar).toContain('"other_event"');
    expect(calendar).toMatch(/"other_event"\."start_at" < "events"\."end_at"/);
    expect(calendarParams).toContain("published");
  });

  it("returns null for a stale version and avoids UPDATE for an empty patch", async () => {
    const version = new Date("2027-01-01T00:00:00Z");
    await expect(events.updateEventWithVersion("old-id", version, { title: "New title" })).resolves.toBeNull();
    expect(query.mock.calls[0][0]).toContain("date_trunc('milliseconds'");
    expect(query.mock.calls[0][1]).toEqual(["New title", "old-id", version.toISOString()]);
    await events.updateEvent("old-id", {});
    expect(query.mock.lastCall?.[0]).toMatch(/^select /);
  });
});

describe("club and taxonomy queries", () => {
  it("filters club listings and counts only non-deleted rows by status", async () => {
    await clubs.listClubs({ search: "science", status: "verified", category: "Academic", hasFeedSource: false,
      createdBy: "creator", verifiedBy: "reviewer", sortBy: "name", sortOrder: "asc" });
    expect(query.mock.calls[0][0]).toMatch(/"clubs"\."feed_source" is null.*order by "clubs"\."name" asc/);
    expect(query.mock.calls[0][1]).toEqual(expect.arrayContaining(["%science%", "Academic", "verified", "creator", "reviewer"]));
    query.mockResolvedValueOnce({ rows: [["verified", "2"], ["pending", "1"]] });
    await expect(clubs.countClubsByStatus()).resolves.toEqual({ verified: 2, pending: 1, suspended: 0, total: 3 });
    expect(query.mock.lastCall?.[0]).toMatch(/"deleted_at" is null group by/);
  });

  it("updates moderation fields without losing the suspension reason or leaking empty categories", async () => {
    await clubs.suspendClub("club-id", "admin-id", "  Verification expired  ");
    expect(query.mock.lastCall?.[1]).toEqual(expect.arrayContaining(["suspended", "admin-id", "Verification expired", "club-id"]));
    await clubs.verifyClub("club-id", "admin-id");
    expect(query.mock.lastCall?.[1]).toEqual(expect.arrayContaining(["verified", null, "admin-id", "club-id"]));
    query.mockResolvedValueOnce({ rows: [[null], ["Academic"], [""]] });
    await expect(clubs.listClubCategories()).resolves.toEqual(["Academic"]);
    expect(query.mock.lastCall?.[0]).toContain('"clubs"."category" is not null');
  });

  it("filters active tags attached to a given event and skips queries for an empty event list", async () => {
    await expect(tags.listTagsByEventIds([])).resolves.toEqual(new Map());
    expect(query).not.toHaveBeenCalled();
    await tags.listTags({ eventId: "event-id", search: "robot", isActive: false, createdBy: "admin-id", sortOrder: "desc" });
    expect(query.mock.calls[0][0]).toMatch(/exists .*"event_tags"\."event_id".*order by "tags"\."name" desc/);
    expect(query.mock.calls[0][1]).toEqual(expect.arrayContaining(["event-id", "%robot%", false, "admin-id"]));
    await tags.deactivateTag("tag-id");
    expect(query.mock.lastCall?.[1]).toEqual([false, "tag-id"]);
    await tags.activateTag("tag-id");
    expect(query.mock.lastCall?.[1]).toEqual([true, "tag-id"]);
  });
});

describe("calendar persistence", () => {
  const expiresAt = new Date("2099-01-01T00:00:00Z");

  it("paginates public connections without fetching provider credentials or revoked rows", async () => {
    query.mockImplementation(async (sql) => ({ rows: sql.startsWith("select count(*)") ? [["7"]] : [] }));
    await expect(connections.listCalendarConnections({
      userId: "user-1", provider: "google", sortBy: "updatedAt", sortOrder: "asc", page: 2, limit: 3,
    })).resolves.toEqual({ items: [], total: 7, page: 2, limit: 3, totalPages: 3 });
    const [sql, params] = query.mock.calls.find(([statement]) => statement.includes("order by"))!;
    expect(sql).toContain('"revoked_at" is null');
    expect(sql).toContain('order by "calendar_connections"."updated_at" asc');
    expect(sql).not.toMatch(/"(access_token|refresh_token|sync_token)"/);
    expect(params).toEqual(["user-1", "google", 3, 3]);
    await connections.findCalendarConnectionByUserAndProvider("user-1", "google");
    expect(query.mock.lastCall?.[0]).toContain('"revoked_at" is null');
    await connections.findCalendarConnectionById("connection-1", { includeRevoked: true });
    expect(query.mock.lastCall?.[0]).not.toContain('"revoked_at" is null');
  });

  it("returns credentials only from the explicit server-side lookup and allows revoked connections during OAuth reconnect", async () => {
    const credentials = ["connection-1", "user-1", "access-fixture", "refresh-fixture", null, expiresAt.toISOString()];
    query.mockResolvedValue({ rows: [credentials] });
    await expect(connections.findCalendarConnectionCredentialsByUserAndProvider("user-1", "google", { includeRevoked: true })).resolves.toMatchObject({
      accessToken: "access-fixture", refreshToken: "refresh-fixture", tokenExpiresAt: expiresAt,
    });
    expect(query.mock.lastCall?.[0]).not.toContain('"revoked_at" is null');
    await connections.findCalendarConnectionCredentials("connection-1");
    expect(query.mock.lastCall?.[0]).toContain('"revoked_at" is null');
    expect(query.mock.lastCall?.[1]).toContain("connection-1");
  });

  it("inserts a connection on first consent and clears revocation on reconnection", async () => {
    const input = {
      userId: "user-1", provider: "google" as const, providerAccountId: "google-1",
      accessToken: "access-fixture", refreshToken: "refresh-fixture", tokenExpiresAt: expiresAt,
    };
    query.mockResolvedValueOnce({ rows: [] });
    await connections.upsertCalendarConnection(input);
    const [insert, insertParams] = query.mock.lastCall!;
    expect(insert).toMatch(/^insert into "calendar_connections"/);
    expect(insertParams).toEqual(expect.arrayContaining(["user-1", "google-1", "access-fixture"]));
    query.mockResolvedValueOnce({ rows: [["connection-reused"]] });
    await connections.upsertCalendarConnection(input);
    const [update, updateParams] = query.mock.lastCall!;
    expect(update).toMatch(/^update "calendar_connections".*"revoked_at" =/);
    expect(updateParams).toEqual(expect.arrayContaining([null, "connection-reused", "refresh-fixture"]));
    expect(update.split("returning")[1]).not.toContain('"access_token"');
  });

  it("queries only synced links when counting confirmed calendar entries", async () => {
    await expect(links.countSyncedCalendarLinksByEventIds([])).resolves.toEqual(new Map());
    expect(query).not.toHaveBeenCalled();
    query.mockResolvedValueOnce({ rows: [["event-1", "3"]] });
    await expect(links.countSyncedCalendarLinksByEventIds(["event-1", "event-2"])).resolves.toEqual(new Map([["event-1", 3]]));
    expect(query.mock.lastCall?.[0]).toContain('group by "calendar_event_links"."event_id"');
    expect(query.mock.lastCall?.[1]).toEqual(["event-1", "event-2", "synced"]);
    await expect(links.listCalendarEventLinks({ connectionId: "connection-1", eventId: "event-1", syncStatus: "pending" }))
      .resolves.toMatchObject({ items: [], total: 0 });
    expect(query.mock.lastCall?.[1]).toEqual(["connection-1", "event-1", "pending"]);
  });

  it("queues calendar updates while skipping already removed links and revoked accounts", async () => {
    query.mockResolvedValueOnce({ rows: [
      ["link-active", "connection-active", "provider-active", "primary"],
      ["link-revoked", "connection-revoked", "provider-revoked", "primary"],
    ] }).mockResolvedValueOnce({ rows: [
      ["connection-active", "user-1", "access", "refresh", null, expiresAt.toISOString()],
    ] });
    await expect(links.markCalendarLinksForEvent("event-1", "pending")).resolves.toEqual([{
      linkId: "link-active", connectionId: "connection-active", userId: "user-1", providerEventId: "provider-active",
      providerCalendarId: "primary", accessToken: "access", refreshToken: "refresh", syncToken: null, tokenExpiresAt: expiresAt,
    }]);
    expect(query.mock.calls[0][1]).toEqual(["pending", "event-1", "removed"]);
    expect(query.mock.calls[1][0]).toContain('"revoked_at" is null');
    query.mockClear();
    await expect(links.markCalendarLinksForEvent("event-1", "removed")).resolves.toEqual([]);
    expect(query).toHaveBeenCalledOnce();
    expect(query.mock.lastCall?.[1]).toEqual(["removed", "event-1"]);
  });
});

describe("admin review directories", () => {
  it.each([
    { status: "pending", expected: ["pending", true] },
    { status: "needs_attention", expected: ["pending", true] },
    { status: "approved", expected: ["approved"] },
    { status: "rejected", expected: ["rejected"] },
    { status: "non_events", expected: [false, "pending"] },
  ] as const)("filters the feed queue bucket '$status' at the database", async ({ status, expected }) => {
    await listFeedExtractedEventsWithPosts({ status, search: " 25%_disc ", sourceSite: "fbb", sort: "start_soonest" });
    const [sql, params] = query.mock.calls.find(([statement]) => statement.includes("order by"))!;
    expect(params).toEqual(expect.arrayContaining(["fbb", "%25\\%\\_disc%", ...expected]));
    expect(sql).toMatch(/order by \("feed_extracted_events"\."start_at" IS NULL\) ASC/);
    if (status === "needs_attention") {
      expect(sql).toContain('btrim(coalesce("feed_extracted_events"."title"');
      expect(sql).toContain('"feed_extracted_events"."end_at" <= "feed_extracted_events"."start_at"');
    }
  });

  it("finds previous and next queue entries within the filtered sort order", async () => {
    query.mockResolvedValue({ rows: [["first"], ["middle"], ["last"]] });
    const options = { status: "all", sort: "oldest" } as const;
    await expect(findQueueNeighbors("middle", options)).resolves.toEqual({ prevId: "first", nextId: "last", index: 2, total: 3 });
    await expect(findQueueNeighbors("last", options)).resolves.toEqual({ prevId: "middle", nextId: null, index: 3, total: 3 });
    await expect(findQueueNeighbors("gone", options)).resolves.toEqual({ prevId: null, nextId: "first", index: 0, total: 3 });
    expect(query.mock.lastCall?.[0]).toContain('order by "feed_extracted_events"."created_at" asc, "feed_extracted_events"."id" asc');
  });

  it("keeps every review count associated with the selected source", async () => {
    [["6"], ["2"], ["3"], ["4"], ["7"]].forEach((row) => query.mockResolvedValueOnce({ rows: [row] }));
    await expect(countFeedReviewBuckets("fbb")).resolves.toEqual({ pending: 6, needsAttention: 2, approved: 3, rejected: 4, nonEvents: 7 });
    expect(query.mock.calls.map(([, params]) => params[0])).toEqual(["fbb", "fbb", "fbb", "fbb", "fbb"]);
  });

  it("sorts suspended users by most recent login with stable pagination and excludes credential columns", async () => {
    await listAdminUsers({ search: "  alex ", role: "student", status: "suspended", sortBy: "lastLoginAt", sortOrder: "desc", page: 2, limit: 10 });
    const [sql, params] = query.mock.calls.find(([statement]) => statement.includes("order by"))!;
    expect(sql).toContain('order by "users"."last_login_at" desc nulls last, "users"."id" desc');
    expect(sql).not.toContain('"password_hash"');
    expect(params).toEqual(["%alex%", "%alex%", "%alex%", "student", false, 10, 10]);
  });

  it("finds user audit records by action and actor or target snapshots", async () => {
    await listAdminAuditLogs({ search: "Team", action: "role_changed" });
    const [sql, params] = query.mock.calls.find(([statement]) => statement.includes("order by"))!;
    expect(sql).toContain('"actor_name_snapshot" ilike');
    expect(sql).toContain('"target_email_snapshot" ilike');
    expect(sql).toContain('"reason" ilike');
    expect(params.slice(0, 6)).toEqual(["role_changed", "%Team%", "%Team%", "%Team%", "%Team%", "%Team%"]);
  });
});

describe("club memberships", () => {
  it("paginates a roster scoped to its club and returned role", async () => {
    query.mockImplementation(async (sql) => ({ rows: sql.startsWith("select count(*)") ? [["15"]] : [] }));
    await expect(memberships.listClubMembersWithUsers({
      clubId: "club-1", clubRole: "member", search: " lab%_team ", page: 2, limit: 5,
    })).resolves.toEqual({ items: [], total: 15, page: 2, limit: 5, totalPages: 3 });
    const [sql, params] = query.mock.calls.find(([statement]) => statement.includes("order by"))!;
    expect(sql).toContain('inner join "users"');
    expect(sql).toContain('"club_memberships"."member_title" ilike');
    expect(sql).toContain('order by "club_memberships"."club_role" desc, "users"."full_name" asc');
    expect(params).toEqual(["club-1", "member", ...Array(4).fill("%lab\\%\\_team%"), 5, 5]);
  });

  it("filters membership queries by assigning administrator and requested role", async () => {
    await memberships.listClubMemberships({
      clubId: "club-1", userId: "student-1", grantedBy: "admin-1",
      clubRole: "organizer", sortBy: "grantedAt", sortOrder: "asc",
    });
    expect(query.mock.calls[0][0]).toContain('order by "club_memberships"."granted_at" asc');
    expect(query.mock.calls[0][1]).toEqual(expect.arrayContaining(["club-1", "student-1", "admin-1", "organizer"]));
    await expect(memberships.findClubMembership("club-1", "student-1", "organizer")).resolves.toBeNull();
    expect(query.mock.lastCall?.[1]).toEqual(["club-1", "student-1", "organizer", 1]);
  });

  it("counts organizers separately and skips unnecessary database requests for an empty club list", async () => {
    await expect(memberships.countMembersByClubIds([])).resolves.toEqual(new Map());
    await expect(memberships.listClubOrganizersWithUsers([])).resolves.toEqual([]);
    expect(query).not.toHaveBeenCalled();
    query.mockResolvedValueOnce({ rows: [["club-1", "3"]] });
    await expect(memberships.countOrganizersByClubIds(["club-1"])).resolves.toEqual(new Map([["club-1", 3]]));
    expect(query.mock.lastCall?.[1]).toEqual(["club-1", "organizer"]);
    await memberships.listClubOrganizersWithUsers(["club-1"]);
    expect(query.mock.lastCall?.[0]).toContain('order by "users"."full_name" asc');
  });

  it("updates a roster title and omits a no-op patch", async () => {
    await memberships.updateClubMembership("member-1", { memberTitle: "Coordinator" });
    expect(query.mock.lastCall?.[0]).toMatch(/^update "club_memberships"/);
    expect(query.mock.lastCall?.[1]).toEqual(["Coordinator", "member-1"]);
    await memberships.updateClubMembership("member-1", {});
    expect(query.mock.lastCall?.[0]).toMatch(/^select /);
  });
});

describe("email run and delivery persistence", () => {
  const date = "2099-01-01";

  it("atomically claims a date and clears previous run data when retrying", async () => {
    await expect(digestRuns.claimEmailDigestRun(date)).resolves.toBeNull();
    expect(query.mock.lastCall?.[0]).toMatch(/on conflict \("digest_date"\) do nothing/);
    expect(query.mock.lastCall?.[1]).toEqual([date, "running"]);
    await digestRuns.reclaimEmailDigestRun(date);
    const [sql, params] = query.mock.lastCall!;
    expect(sql).toMatch(/"started_at" = now\(\)/);
    expect(sql).toMatch(/where "email_digest_runs"\."digest_date"/);
    expect(params).toEqual(["running", 0, 0, 0, 0, null, null, date]);
    await digestRuns.findEmailDigestRunByDate(date);
    expect(query.mock.lastCall?.[1]).toEqual([date, 1]);
  });

  it("records counts on success and truncates provider error details on failure", async () => {
    const counts = { recipientCount: 10, sentCount: 6, loggedCount: 1, failedCount: 3 };
    await digestRuns.completeEmailDigestRun("run-1", counts);
    expect(query.mock.lastCall?.[1]).toEqual(["succeeded", 10, 6, 1, 3, null, "run-1"]);
    const error = "provider failure ".repeat(100);
    await digestRuns.failEmailDigestRun("run-1", error);
    expect(query.mock.lastCall?.[1]).toEqual(["failed", error.slice(0, 1000), "run-1"]);
  });

  it("skips empty delivery inserts and caps filtered history queries", async () => {
    await expect(createEmailDeliveries([])).resolves.toEqual([]);
    expect(query).not.toHaveBeenCalled();
    await expect(listEmailDeliveries({ clubId: "club-1", eventId: "event-1", limit: 500 })).resolves.toEqual([]);
    expect(query.mock.lastCall?.[0]).toContain('order by "email_deliveries"."created_at" desc, "email_deliveries"."id" desc');
    expect(query.mock.lastCall?.[1]).toEqual(["event-1", "club-1", 200]);
  });
});

describe("user profile persistence", () => {
  it("binds an active unclaimed SSO account and leaves existing role decisions intact", async () => {
    const input = { subject: "auth0|test", email: "student@example.test", fullName: "Test Student", defaultAdmin: true };
    await expect(users.bindAuth0Profile(input)).resolves.toBeNull();
    const [insert, params] = query.mock.calls[0];
    expect(insert).toMatch(/on conflict \("email"\) do update/);
    expect(insert).toContain('"users"."auth0_subject" is null and "users"."is_active"');
    expect(insert).toContain('then "users"."role" else \'platform_admin\'');
    expect(params).toEqual(expect.arrayContaining([input.subject, input.email, input.fullName, "platform_admin", true]));
    expect(query.mock.lastCall?.[0]).toContain('where "users"."auth0_subject"');
    expect(query.mock.lastCall?.[1]).toEqual([input.subject]);
  });

  it("re-reads an Auth0 profile after the subject is created concurrently", async () => {
    const subject = "auth0|concurrent";
    query.mockRejectedValueOnce(Object.assign(new Error("duplicate subject"), { constraint: "users_auth0_subject_unique" }));
    const result = await users.bindAuth0Profile({
      subject, email: "concurrent@example.test", fullName: "Concurrent Sign-in", defaultAdmin: false,
    });
    expect(result).toBeNull();
    expect(query).toHaveBeenCalledTimes(2);
    expect(query.mock.lastCall?.[1]).toEqual([subject]);
  });

  it("applies the configured admin role only before a recorded role change", async () => {
    await users.promoteDefaultAdmin("auth0|admin", "admin@example.test");
    const [sql, params] = query.mock.calls[0];
    expect(sql).toContain('not exists');
    expect(sql).toContain('"previous_role" is distinct from "admin_audit_logs"."new_role"');
    expect(params).toEqual(["platform_admin", "auth0|admin", "admin@example.test", true]);
  });

  it("updates the last login only when it is newer and lets only an active profile save changes", async () => {
    const time = new Date("2026-12-29T01:00:00Z");
    await users.recordLastLoginIfNewer("student-id", time);
    expect(query.mock.lastCall?.[0]).toMatch(/"last_login_at" is null or "users"\."last_login_at" </);
    expect(query.mock.lastCall?.[1]).toEqual([time.toISOString(), "student-id", true, time.toISOString()]);
    await expect(users.updateOwnProfile("auth0|test", { fullName: "Updated Student", studentId: null })).resolves.toBeNull();
    expect(query.mock.lastCall?.[0]).toContain('"users"."auth0_subject" =');
    expect(query.mock.lastCall?.[1]).toEqual(["Updated Student", null, "auth0|test", true]);
  });

  it("lists inactive, unverified SSO accounts without exposing credentials", async () => {
    const filters = { search: "name_", role: "student", isActive: false, emailVerified: false, isSsoOnly: true, sortBy: "email", sortOrder: "asc" } as const;
    await users.listUsers(filters);
    const [sql, params] = query.mock.calls[0];
    expect(sql).toContain('"users"."email_verified_at" is null');
    expect(sql).toContain('"users"."password_hash" is null');
    expect(sql.split(" from ")[0]).not.toContain('"password_hash"');
    expect(params).toEqual(expect.arrayContaining(["%name\\_%", "student", false]));
    await users.listUsers({ emailVerified: true, isSsoOnly: false });
    expect(query.mock.lastCall?.[0]).toContain('"users"."email_verified_at" is not null');
    expect(query.mock.lastCall?.[0]).toContain('"users"."password_hash" is not null');
  });
});

describe("feed run persistence", () => {
  it("lists filtered runs in a time window with stable pagination", async () => {
    const start = new Date("2099-01-01T00:00:00Z");
    const end = new Date("2099-01-02T00:00:00Z");
    query.mockImplementation(async (sql) => ({ rows: sql.startsWith("select count(*)") ? [["12"]] : [] }));
    await expect(feedRuns.listFeedFetchRuns({
      clubId: "club-1", sourceSite: "fbb", status: "failed", startedAfter: start, startedBefore: end,
      sortBy: "finishedAt", sortOrder: "asc", page: 3, limit: 5,
    })).resolves.toEqual({ items: [], total: 12, page: 3, limit: 5, totalPages: 3 });
    const [sql, params] = query.mock.calls.find(([statement]) => statement.includes("order by"))!;
    expect(sql).toContain('order by "feed_fetch_runs"."finished_at" asc');
    expect(params).toEqual(["club-1", "fbb", "failed", start.toISOString(), end.toISOString(), 5, 10]);
  });

  it("finds only queued or running jobs when checking source conflicts", async () => {
    await expect(feedRuns.findActiveFeedFetchRunBySite("fbb")).resolves.toBeNull();
    expect(query.mock.lastCall?.[0]).toContain('order by "feed_fetch_runs"."started_at" desc');
    expect(query.mock.lastCall?.[1]).toEqual(["fbb", "queued", "running", 1]);
  });

  it("ends a run with the database clock and preserves optional extraction totals", async () => {
    await feedRuns.completeFeedFetchRun("run-1", 3, { eventsExtracted: 2, summary: { mode: "full" } });
    expect(query.mock.lastCall?.[0]).toContain('"finished_at" = now()');
    expect(query.mock.lastCall?.[1]).toEqual(["succeeded", 3, 2, '{"mode":"full"}', "run-1"]);
    await feedRuns.completeFeedFetchRun("run-2", 4);
    expect(query.mock.lastCall?.[1]).toEqual(["succeeded", 4, "run-2"]);
    await feedRuns.failFeedFetchRun("run-3", "Provider unavailable");
    expect(query.mock.lastCall?.[0]).toContain('"finished_at" = now()');
    expect(query.mock.lastCall?.[1]).toEqual(["failed", "Provider unavailable", "run-3"]);
  });

  it("looks up checkpoints by time and scopes paused schedule queries to their owner", async () => {
    await expect(checkpoints.findFeedFetchCheckpointByTime("16:53")).resolves.toBeNull();
    expect(query.mock.lastCall?.[1]).toEqual(["16:53", 1]);
    await expect(checkpoints.listFeedFetchCheckpoints({ isActive: false, createdBy: "admin-1" })).resolves.toMatchObject({ total: 0, items: [] });
    const [sql, params] = query.mock.calls.find(([statement]) => statement.includes("order by"))!;
    expect(sql).toContain('order by "feed_fetch_checkpoints"."fetch_time" asc');
    expect(params).toEqual(expect.arrayContaining([false, "admin-1"]));
    await checkpoints.deactivateFeedFetchCheckpoint("checkpoint-1");
    expect(query.mock.lastCall?.[1]).toEqual([false, "checkpoint-1"]);
    await checkpoints.updateFeedFetchCheckpoint("checkpoint-1", {});
    expect(query.mock.lastCall?.[0]).toMatch(/^select /);
  });
});
