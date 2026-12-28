import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { getPool } from "../client";
import {
  cancelEvent,
  createClub,
  createClubMembership,
  createEvent,
  createEventResource,
  createEventTag,
  createFeedExtractedEvent,
  createFeedFetchError,
  createFeedFetchRun,
  createTag,
  upsertFeedPost,
  hardDeleteClub,
  hardDeleteEvent,
  hardDeleteTag,
  hardDeleteUser,
  publishEvent,
  softDeleteClub,
  softDeleteEvent,
  suspendClub,
  updateClubMembership,
  updateEvent,
  updateFeedFetchRun,
  updateTag,
} from "../repositories";
import {
  createAdmin,
  createDraftEvent,
  createOrganizer,
  createOrganizerWithClub,
  createStudent,
  createVerifiedClub,
  expectDatabaseError,
} from "./helpers";

const inDays = (days: number) => new Date(Date.now() + days * 86_400_000);

describe("migrations and schema", () => {
  it("creates all required extensions, enums, and tables", async () => {
    const extensions = await getPool().query<{ extname: string }>(
      "select extname from pg_extension",
    );
    expect(extensions.rows.map((row) => row.extname)).toEqual(
      expect.arrayContaining(["pgcrypto", "citext", "pg_trgm"]),
    );

    const tables = await getPool().query<{ table_name: string }>(
      `select table_name from information_schema.tables
       where table_schema = 'public' and table_type = 'BASE TABLE'
       order by table_name`,
    );
    expect(tables.rows.map((row) => row.table_name)).toEqual([
      "admin_audit_logs",
      "calendar_connections",
      "calendar_event_links",
      "club_announcements",
      "club_audit_logs",
      "club_memberships",
      "clubs",
      "email_deliveries",
      "email_digest_runs",
      "event_audit_logs",
      "event_registrations",
      "event_resources",
      "event_tags",
      "events",
      "feed_extracted_events",
      "feed_fetch_checkpoints",
      "feed_fetch_errors",
      "feed_fetch_runs",
      "feed_posts",
      "media_assets",
      "notifications",
      "tags",
      "user_club_subscriptions",
      "user_tag_subscriptions",
      "users",
    ]);

    const eventScheduleColumns = await getPool().query<{
      column_name: string;
      is_nullable: string;
    }>(
      `select column_name, is_nullable
       from information_schema.columns
       where table_schema = 'public'
         and table_name = 'events'
         and column_name in ('start_at', 'end_at')
       order by column_name`,
    );
    expect(eventScheduleColumns.rows).toEqual([
      { column_name: "end_at", is_nullable: "YES" },
      { column_name: "start_at", is_nullable: "YES" },
    ]);

    const enums = await getPool().query<{ typname: string }>(
      `select typname from pg_type
       where typtype = 'e' and typnamespace = 'public'::regnamespace
       order by typname`,
    );
    expect(enums.rows.map((row) => row.typname)).toEqual([
      "admin_audit_action",
      "calendar_provider",
      "calendar_sync_status",
      "club_audit_action",
      "club_membership_role",
      "club_status",
      "email_delivery_status",
      "event_audit_action",
      "event_lifecycle_status",
      "event_publication_status",
      "event_resource_type",
      "feed_post_status",
      "feed_review_status",
      "feed_run_status",
      "notification_type",
      "user_role",
    ]);
  });

  it("enforces foreign keys and citext uniqueness", async () => {
    const admin = await createAdmin();

    await expectDatabaseError(
      createClub({
        name: "Broken Club",
        slug: "broken-club",
        createdBy: randomUUID(),
      }),
      "23503",
    );

    await expectDatabaseError(
      createAdmin({ email: "ADMIN@TEST.LOCAL", fullName: "Duplicate Admin" }),
      "23505",
    );

    const club = await createClub({
      name: "Pending Club",
      slug: "pending-club",
      createdBy: admin.id,
    });
    await createClubMembership({ clubId: club.id, userId: admin.id });
    await expectDatabaseError(
      createClubMembership({ clubId: club.id, userId: admin.id }),
      "23505",
    );
  });

  it("enforces partial unique slugs and soft-delete visibility", async () => {
    const admin = await createAdmin();
    const first = await createClub({
      name: "First",
      slug: "same-slug",
      createdBy: admin.id,
    });

    await expectDatabaseError(
      createClub({ name: "Duplicate", slug: "same-slug", createdBy: admin.id }),
      "23505",
    );

    await softDeleteClub(first.id);
    const second = await createClub({
      name: "Second",
      slug: "same-slug",
      createdBy: admin.id,
    });
    expect(second.id).not.toBe(first.id);

    await expectDatabaseError(
      createClub({ name: "Third", slug: "same-slug", createdBy: admin.id }),
      "23505",
    );
  });

  it("enforces membership role, event creator, and publication rules", async () => {
    const admin = await createAdmin();
    const student = await createStudent();
    const organizer = await createOrganizer();
    const club = await createVerifiedClub(admin.id, admin.id);

    await expectDatabaseError(
      createClubMembership({ clubId: club.id, userId: student.id }),
      "23514",
    );

    // Student can be added with clubRole = 'member', but cannot create events
    const studentMember = await createClubMembership({
      clubId: club.id,
      userId: student.id,
      clubRole: "member",
    });
    expect(studentMember.clubRole).toBe("member");

    const memberOnlyOrganizer = await createOrganizer({
      email: "member-org@test.local",
      fullName: "Member Only Organizer",
    });
    await createClubMembership({
      clubId: club.id,
      userId: memberOnlyOrganizer.id,
      clubRole: "member",
    });
    await expectDatabaseError(
      createDraftEvent(club.id, memberOnlyOrganizer.id),
      "23514",
    );

    const suspendedClub = await createVerifiedClub(admin.id, admin.id, {
      name: "Suspended Club",
      slug: "suspended-club",
    });
    await createClubMembership({
      clubId: suspendedClub.id,
      userId: organizer.id,
      clubRole: "organizer",
    });
    await suspendClub(suspendedClub.id, admin.id, "Policy audit");
    await expectDatabaseError(
      createDraftEvent(suspendedClub.id, organizer.id),
      "23514",
    );

    await expectDatabaseError(
      createDraftEvent(club.id, organizer.id),
      "23514",
    );

    const pendingClub = await createClub({
      name: "Pending",
      slug: "pending",
      createdBy: admin.id,
    });
    const adminDraft = await createDraftEvent(pendingClub.id, admin.id);
    await expectDatabaseError(publishEvent(adminDraft.id), "23514");
    await expectDatabaseError(cancelEvent(adminDraft.id), "23514");

    const published = await createEvent({
      slug: "publishable",
      title: "Publishable",
      clubId: club.id,
      createdBy: admin.id,
      startAt: inDays(2),
      endAt: inDays(3),
      publicationStatus: "published",
    });
    expect(published.publishedAt).not.toBeNull();

    const campusPublished = await createEvent({
      slug: "campus-wide-event",
      title: "Campus Wide Event",
      clubId: null,
      createdBy: admin.id,
      startAt: inDays(2),
      endAt: inDays(3),
      publicationStatus: "published",
    });
    expect(campusPublished.publishedAt).not.toBeNull();

    const cancelled = await cancelEvent(published.id);
    expect(cancelled?.cancelledAt).not.toBeNull();
    await expectDatabaseError(
      updateEvent(published.id, { publicationStatus: "draft" }),
      "23514",
    );
  });

  it("enforces schedule, deadline, and tag format checks", async () => {
    const { organizer, club } = await createOrganizerWithClub();

    const noSchedule = await createDraftEvent(club.id, organizer.id, {
      startAt: null,
      endAt: null,
    });
    expect(noSchedule).toMatchObject({ startAt: null, endAt: null });

    const startOnly = await createDraftEvent(club.id, organizer.id, {
      startAt: inDays(2),
      endAt: null,
    });
    expect(startOnly.endAt).toBeNull();

    const endOnly = await createDraftEvent(club.id, organizer.id, {
      startAt: null,
      endAt: inDays(3),
    });
    expect(endOnly.startAt).toBeNull();

    await expectDatabaseError(
      createDraftEvent(club.id, organizer.id, {
        startAt: inDays(2),
        endAt: inDays(1),
      }),
      "23514",
    );
    await expectDatabaseError(
      createDraftEvent(club.id, organizer.id, {
        startAt: inDays(2),
        endAt: inDays(3),
        registrationDeadline: inDays(4),
      }),
      "23514",
    );
    await expectDatabaseError(
      createDraftEvent(club.id, organizer.id, {
        startAt: null,
        endAt: null,
        registrationDeadline: inDays(1),
      }),
      "23514",
    );
    await expectDatabaseError(
      createTag({
        name: "Bad Color",
        slug: "bad-color",
        color: "blue",
        createdBy: organizer.id,
      }),
      "23514",
    );
  });

  it("protects published, past, and recap-bearing events from hard delete", async () => {
    const { organizer, club } = await createOrganizerWithClub();

    const published = await createEvent({
      slug: "published-event",
      title: "Published",
      clubId: club.id,
      createdBy: organizer.id,
      startAt: inDays(5),
      endAt: inDays(6),
      publicationStatus: "published",
    });
    await expectDatabaseError(hardDeleteEvent(published.id), "23514");
    expect(await softDeleteEvent(published.id)).not.toBeNull();

    const unscheduledPublished = await createEvent({
      slug: "unscheduled-published",
      title: "Unscheduled Published",
      clubId: club.id,
      createdBy: organizer.id,
      startAt: null,
      endAt: null,
      publicationStatus: "published",
    });
    await expectDatabaseError(hardDeleteEvent(unscheduledPublished.id), "23514");
    const unscheduledCancelled = await cancelEvent(unscheduledPublished.id);
    expect(unscheduledCancelled?.cancelledAt).not.toBeNull();
    await expectDatabaseError(hardDeleteEvent(unscheduledPublished.id), "23514");

    const withRecap = await createDraftEvent(club.id, organizer.id);
    const resource = await createEventResource({
      eventId: withRecap.id,
      resourceType: "recap",
      title: "Recap",
      url: "https://example.com/recap",
    });
    await expectDatabaseError(hardDeleteEvent(withRecap.id), "23514");

    const pool = getPool();
    await pool.query("delete from event_resources where id = $1", [
      resource.id,
    ]);
    expect(await hardDeleteEvent(withRecap.id)).not.toBeNull();

    const past = await createEvent({
      slug: "past-draft",
      title: "Past Draft",
      clubId: club.id,
      createdBy: organizer.id,
      startAt: inDays(-5),
      endAt: inDays(-4),
    });
    await expectDatabaseError(hardDeleteEvent(past.id), "23514");

    const unscheduledDraft = await createDraftEvent(club.id, organizer.id, {
      startAt: null,
      endAt: null,
    });
    expect(await hardDeleteEvent(unscheduledDraft.id)).toMatchObject({
      id: unscheduledDraft.id,
    });
  });

  it("enforces tag restrictions and cascade behavior", async () => {
    const { organizer, club } = await createOrganizerWithClub();
    const tag = await createTag({
      name: "Applied Tag",
      slug: "applied-tag",
      createdBy: organizer.id,
    });
    const event = await createDraftEvent(club.id, organizer.id);
    await createEventTag({ eventId: event.id, tagId: tag.id });

    await expectDatabaseError(
      updateTag(tag.id, { slug: "renamed-tag" }),
      "23514",
    );
    expect((await updateTag(tag.id, { name: "Renamed Tag" }))?.name).toBe(
      "Renamed Tag",
    );
    await expectDatabaseError(hardDeleteTag(tag.id), "23503");

    expect(await hardDeleteEvent(event.id)).not.toBeNull();
    expect(await hardDeleteTag(tag.id)).not.toBeNull();
  });

  it("enforces delete restrictions, feed checks, and timestamps", async () => {
    const { admin, organizer, club, membership } =
      await createOrganizerWithClub();
    const event = await createDraftEvent(club.id, organizer.id);

    await expectDatabaseError(hardDeleteClub(club.id), "23503");
    await expectDatabaseError(hardDeleteUser(organizer.id), "23503");

    const run = await createFeedFetchRun({ clubId: club.id });
    await expectDatabaseError(
      updateFeedFetchRun(run.id, {
        startedAt: new Date(),
        finishedAt: new Date(Date.now() - 60_000),
      }),
      "23514",
    );

    const siteRun = await createFeedFetchRun({
      sourceSite: "fbb",
      runType: "full",
      triggeredBy: admin.id,
    });
    expect(siteRun.clubId).toBeNull();
    expect(siteRun.sourceSite).toBe("fbb");

    const scheduledAt = inDays(1);
    const scheduledRun = await createFeedFetchRun({ sourceSite: "fbb", scheduledAt });
    expect(scheduledRun.scheduledAt).toEqual(scheduledAt);
    await expectDatabaseError(
      createFeedFetchRun({ sourceSite: "fbb", scheduledAt }),
      "23505",
    );

    await expectDatabaseError(
      createFeedFetchRun({ runType: "full" }),
      "23514",
    );

    const post = await upsertFeedPost({
      url: "https://fbb.hcmus.edu.vn/test-event",
      sourceSite: "fbb",
      status: "ok",
      title: "Test Seminar",
      contentHash: "hash-1",
    });
    expect(post.status).toBe("ok");

    const extracted = await createFeedExtractedEvent({
      postUrl: post.url,
      contentHash: "hash-1",
      promptVersion: "v1",
      isEvent: true,
      title: "Test Seminar",
    });
    expect(extracted.reviewStatus).toBe("pending");

    const fetchError = await createFeedFetchError({
      runId: siteRun.id,
      url: "https://fbb.hcmus.edu.vn/broken",
      sourceSite: "fbb",
      error: "HTTP 500",
    });
    expect(fetchError.runId).toBe(siteRun.id);

    const updated = await updateClubMembership(membership.id, {
      grantedBy: admin.id,
    });
    expect(updated?.grantedBy).toBe(admin.id);
    expect(updated!.updatedAt.getTime()).toBeGreaterThanOrEqual(
      membership.updatedAt.getTime(),
    );

    expect(await hardDeleteEvent(event.id)).not.toBeNull();
  });
});
