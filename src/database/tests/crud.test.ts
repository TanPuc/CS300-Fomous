import { describe, expect, it } from "vitest";
import {
  activateTag,
  activateUser,
  cancelEvent,
  completeFeedFetchRun,
  createCalendarConnection,
  createCalendarEventLink,
  createClub,
  createClubMembership,
  createEvent,
  createEventResource,
  createEventResources,
  createEventTag,
  createFeedFetchCheckpoint,
  createFeedFetchRun,
  createSubscription,
  createTag,
  createTagSubscription,
  createUser,
  deactivateFeedFetchCheckpoint,
  deactivateTag,
  deactivateUser,
  failFeedFetchRun,
  findCalendarConnectionById,
  findCalendarConnectionCredentials,
  findCalendarEventLink,
  findClubBySlug,
  findClubMembership,
  findEventById,
  findEventBySlug,
  findEventResourceById,
  findEventTag,
  findFeedFetchCheckpointByTime,
  findFeedFetchRunById,
  findSubscription,
  findTagBySlug,
  findTagSubscription,
  findUserByEmail,
  findUserById,
  getEventLifecycleStatus,
  hardDeleteCalendarConnection,
  hardDeleteCalendarEventLink,
  hardDeleteClub,
  hardDeleteClubMembership,
  hardDeleteEvent,
  hardDeleteEventResource,
  hardDeleteEventTag,
  hardDeleteFeedFetchCheckpoint,
  hardDeleteFeedFetchRun,
  hardDeleteSubscription,
  hardDeleteTag,
  hardDeleteTagSubscription,
  hardDeleteUser,
  listCalendarConnections,
  listCalendarEventLinks,
  listClubCategories,
  listClubMemberships,
  listClubs,
  listEventResources,
  listEventTags,
  listEvents,
  listFeedFetchCheckpoints,
  listFeedFetchRuns,
  listFollowedTagIds,
  listSubscribedClubIds,
  listSubscriptions,
  listTagSubscriptions,
  listTags,
  listUsers,
  publishEvent,
  revokeCalendarConnection,
  softDeleteClub,
  softDeleteEvent,
  updateCalendarConnection,
  updateCalendarEventLink,
  updateClub,
  updateClubMembership,
  updateEvent,
  updateEventResource,
  updateFeedFetchCheckpoint,
  updateSubscription,
  updateTag,
  updateTagSubscription,
  updateUser,
  upsertSubscription,
  upsertTagSubscription,
  verifyClub,
  verifyUserPassword,
} from "../repositories";
import {
  createAdmin,
  createDraftEvent,
  createOrganizer,
  createOrganizerWithClub,
  createStudent,
  createVerifiedClub,
  TEST_PASSWORD,
} from "./helpers";

const inDays = (days: number) => new Date(Date.now() + days * 86_400_000);

describe("repository CRUD", () => {
  it("supports user create, read, filtered/paginated list, update, deactivate, and hard delete", async () => {
    const alice = await createUser({
      email: "alice@test.local",
      fullName: "Alice Nguyen",
      password: TEST_PASSWORD,
    });
    const bob = await createUser({
      email: "bob@test.local",
      fullName: "Bob Tran",
      role: "student",
      password: TEST_PASSWORD,
    });

    expect(await findUserById(alice.id)).toMatchObject({
      email: "alice@test.local",
    });
    expect(await findUserByEmail("ALICE@TEST.LOCAL")).toMatchObject({
      id: alice.id,
    });
    expect(await verifyUserPassword(alice.email, TEST_PASSWORD)).toBe(true);

    const page = await listUsers({
      page: 1,
      limit: 1,
      sortBy: "fullName",
      sortOrder: "asc",
    });
    expect(page).toMatchObject({ total: 2, page: 1, limit: 1, totalPages: 2 });
    expect(page.items).toHaveLength(1);
    expect(page.items[0]).not.toHaveProperty("passwordHash");

    const searched = await listUsers({ search: "bob@test" });
    expect(searched.items.map((user) => user.id)).toEqual([bob.id]);

    const updated = await updateUser(alice.id, { fullName: "Alice Updated" });
    expect(updated?.fullName).toBe("Alice Updated");

    expect(await deactivateUser(alice.id)).toMatchObject({ isActive: false });
    const inactive = await listUsers({ isActive: false });
    expect(inactive.items.map((user) => user.id)).toEqual([alice.id]);
    expect(await activateUser(alice.id)).toMatchObject({ isActive: true });

    expect(await hardDeleteUser(bob.id)).toMatchObject({ id: bob.id });
    expect(await findUserById(bob.id)).toBeNull();
  });

  it("supports club CRUD, verification, soft delete, and hard delete", async () => {
    const admin = await createAdmin();
    const verified = await createVerifiedClub(admin.id, admin.id, {
      slug: "verified-club",
      name: "Verified Club",
      category: "Technology",
      feedSource: "https://example.com/feed",
    });
    const pending = await createClub({
      name: "Pending Club",
      slug: "pending-club",
      createdBy: admin.id,
    });

    expect(await findClubBySlug("verified-club")).toMatchObject({
      id: verified.id,
      status: "verified",
      category: "Technology",
    });
    expect(await listClubCategories()).toEqual(["Technology"]);
    expect((await listClubs({ category: "Technology" })).items.map((c) => c.id)).toEqual([
      verified.id,
    ]);
    const pendingOnly = await listClubs({ status: "pending" });
    expect(pendingOnly.items.map((club) => club.id)).toEqual([pending.id]);

    const verifiedNow = await verifyClub(pending.id, admin.id);
    expect(verifiedNow?.verifiedAt).not.toBeNull();

    const updated = await updateClub(pending.id, {
      description: "Updated description",
      status: "suspended",
    });
    expect(updated?.description).toBe("Updated description");
    expect(updated?.status).toBe("suspended");

    const deleted = await softDeleteClub(verified.id);
    expect(deleted?.deletedAt).not.toBeNull();
    expect(deleted?.feedSource).toBeNull();
    expect(await findClubBySlug("verified-club")).toBeNull();
    expect((await listClubs()).total).toBe(1);
    expect((await listClubs({ includeDeleted: true })).total).toBe(2);
    expect(await findClubBySlug("verified-club", { includeDeleted: true })).not
      .toBeNull();

    expect(await hardDeleteClub(verified.id)).toMatchObject({ id: verified.id });
    expect(await hardDeleteClub(pending.id)).toMatchObject({ id: pending.id });
  });

  it("supports tag CRUD and activation state", async () => {
    const admin = await createAdmin();
    const workshop = await createTag({
      name: "Workshop",
      slug: "workshop",
      color: "#123ABC",
      createdBy: admin.id,
    });
    const social = await createTag({
      name: "Social",
      slug: "social",
      createdBy: admin.id,
    });

    expect(await findTagBySlug("workshop")).toMatchObject({
      id: workshop.id,
    });
    expect((await listTags({ search: "work" })).items).toHaveLength(1);
    expect(
      (await listTags({ sortBy: "name", sortOrder: "asc" })).items.map(
        (tag) => tag.slug,
      ),
    ).toEqual(["social", "workshop"]);

    expect(
      await updateTag(workshop.id, {
        name: "Hands-on Workshop",
        color: "#456DEF",
      }),
    ).toMatchObject({ name: "Hands-on Workshop", color: "#456DEF" });

    await deactivateTag(workshop.id);
    expect((await listTags({ isActive: true })).items.map((tag) => tag.id)).toEqual(
      [social.id],
    );
    await activateTag(workshop.id);
    expect((await listTags({ isActive: true })).total).toBe(2);

    expect(await hardDeleteTag(social.id)).toMatchObject({ id: social.id });
  });

  it("supports event CRUD, lifecycle filters, tags, pagination, and soft delete", async () => {
    const { organizer, club } = await createOrganizerWithClub();
    const upcoming = await createEvent({
      slug: "upcoming-event",
      title: "Upcoming Event",
      description: "A future event",
      clubId: club.id,
      createdBy: organizer.id,
      startAt: inDays(3),
      endAt: inDays(4),
      publicationStatus: "published",
    });
    const happening = await createEvent({
      slug: "happening-event",
      title: "Happening Event",
      clubId: club.id,
      createdBy: organizer.id,
      startAt: new Date(Date.now() - 60_000),
      endAt: new Date(Date.now() + 3_600_000),
      publicationStatus: "published",
    });
    const archived = await createEvent({
      slug: "archived-event",
      title: "Archived Event",
      clubId: club.id,
      createdBy: organizer.id,
      startAt: inDays(-10),
      endAt: inDays(-9),
      publicationStatus: "published",
    });
    const draft = await createDraftEvent(club.id, organizer.id, {
      slug: "draft-event",
      title: "Draft Event",
    });

    expect(await findEventBySlug("upcoming-event")).toMatchObject({
      id: upcoming.id,
    });
    expect(getEventLifecycleStatus(upcoming)).toBe("upcoming");
    expect(getEventLifecycleStatus(happening)).toBe("happening_now");
    expect(getEventLifecycleStatus(archived)).toBe("archived");
    expect((await listEvents({ lifecycle: "upcoming" })).items).toHaveLength(2);
    expect((await listEvents({ lifecycle: "happening_now" })).items).toHaveLength(
      1,
    );
    expect((await listEvents({ lifecycle: "archived" })).total).toBe(1);

    const tag = await createTag({
      name: "Featured",
      slug: "featured",
      createdBy: organizer.id,
    });
    await createEventTag({ eventId: upcoming.id, tagId: tag.id });
    expect((await listEvents({ tagIds: [tag.id] })).items).toHaveLength(1);

    const page = await listEvents({ page: 2, limit: 2, sortBy: "startAt" });
    expect(page).toMatchObject({ total: 4, page: 2, limit: 2, totalPages: 2 });
    expect(page.items).toHaveLength(2);

    expect((await updateEvent(draft.id, { title: "Published Draft" }))?.title).toBe(
      "Published Draft",
    );
    expect((await publishEvent(draft.id))?.publishedAt).not.toBeNull();
    expect((await cancelEvent(happening.id))?.cancelledAt).not.toBeNull();

    expect(await softDeleteEvent(archived.id)).toMatchObject({
      id: archived.id,
    });
    expect(await findEventById(archived.id)).toBeNull();
    expect(await findEventById(archived.id, { includeDeleted: true })).not.toBeNull();
    expect((await listEvents()).total).toBe(3);

    const deletable = await createDraftEvent(club.id, organizer.id);
    expect(await hardDeleteEvent(deletable.id)).toMatchObject({ id: deletable.id });
  });

  it("supports nullable event schedules, lifecycle filters, and nulls-last sorting", async () => {
    const { organizer, club } = await createOrganizerWithClub();
    const now = new Date();
    const day = 86_400_000;

    const unscheduled = await createEvent({
      slug: "unscheduled-event",
      title: "Unscheduled Event",
      clubId: club.id,
      createdBy: organizer.id,
      startAt: null,
      endAt: null,
    });
    const future = await createEvent({
      slug: "future-event",
      title: "Future Event",
      clubId: club.id,
      createdBy: organizer.id,
      startAt: new Date(now.getTime() + 2 * day),
      endAt: new Date(now.getTime() + 3 * day),
    });
    const later = await createEvent({
      slug: "later-event",
      title: "Later Event",
      clubId: club.id,
      createdBy: organizer.id,
      startAt: new Date(now.getTime() + 4 * day),
      endAt: new Date(now.getTime() + 5 * day),
    });
    const ongoing = await createEvent({
      slug: "ongoing-event",
      title: "Ongoing Event",
      clubId: club.id,
      createdBy: organizer.id,
      startAt: new Date(now.getTime() - 60_000),
      endAt: null,
    });
    const pastWithoutStart = await createEvent({
      slug: "past-without-start",
      title: "Past Without Start",
      clubId: club.id,
      createdBy: organizer.id,
      startAt: null,
      endAt: new Date(now.getTime() - day),
    });

    expect(await findEventById(unscheduled.id)).toMatchObject({
      startAt: null,
      endAt: null,
    });
    expect(await findEventBySlug("unscheduled-event")).toMatchObject({
      id: unscheduled.id,
      startAt: null,
      endAt: null,
    });

    expect(getEventLifecycleStatus(unscheduled)).toBe("upcoming");
    expect(getEventLifecycleStatus(ongoing)).toBe("happening_now");
    expect(getEventLifecycleStatus(pastWithoutStart)).toBe("archived");

    expect(
      (await listEvents({ lifecycle: "upcoming" })).items
        .map((event) => event.id)
        .sort(),
    ).toEqual([unscheduled.id, future.id, later.id].sort());
    expect(
      (await listEvents({ lifecycle: "happening_now" })).items.map(
        (event) => event.id,
      ),
    ).toEqual([ongoing.id]);
    expect(
      (await listEvents({ lifecycle: "archived" })).items.map(
        (event) => event.id,
      ),
    ).toEqual([pastWithoutStart.id]);

    const tomorrow = new Date(now.getTime() + day);
    expect(
      (await listEvents({ startsAfter: tomorrow })).items
        .map((event) => event.id)
        .sort(),
    ).toEqual([future.id, later.id].sort());
    expect(
      (await listEvents({ startsBefore: tomorrow })).items.map(
        (event) => event.id,
      ),
    ).toEqual([ongoing.id]);

    const byStartAsc = (await listEvents({ sortBy: "startAt" })).items;
    expect(byStartAsc.slice(0, 3).map((event) => event.id)).toEqual([
      ongoing.id,
      future.id,
      later.id,
    ]);
    expect(byStartAsc.slice(3).every((event) => event.startAt === null)).toBe(
      true,
    );

    const byStartDesc = (
      await listEvents({ sortBy: "startAt", sortOrder: "desc" })
    ).items;
    expect(byStartDesc.slice(0, 3).map((event) => event.id)).toEqual([
      later.id,
      future.id,
      ongoing.id,
    ]);
    expect(byStartDesc.slice(3).every((event) => event.startAt === null)).toBe(
      true,
    );

    const byEndAsc = (await listEvents({ sortBy: "endAt" })).items;
    expect(byEndAsc.slice(0, 3).map((event) => event.id)).toEqual([
      pastWithoutStart.id,
      future.id,
      later.id,
    ]);
    expect(byEndAsc.slice(3).every((event) => event.endAt === null)).toBe(true);

    const byEndDesc = (
      await listEvents({ sortBy: "endAt", sortOrder: "desc" })
    ).items;
    expect(byEndDesc.slice(0, 3).map((event) => event.id)).toEqual([
      later.id,
      future.id,
      pastWithoutStart.id,
    ]);
    expect(byEndDesc.slice(3).every((event) => event.endAt === null)).toBe(true);

    const scheduled = await updateEvent(unscheduled.id, {
      startAt: new Date(now.getTime() + 6 * day),
      endAt: new Date(now.getTime() + 7 * day),
    });
    expect(scheduled?.startAt).not.toBeNull();
    expect(scheduled?.endAt).not.toBeNull();

    const unscheduledAgain = await updateEvent(unscheduled.id, {
      startAt: null,
      endAt: null,
    });
    expect(unscheduledAgain).toMatchObject({ startAt: null, endAt: null });

    const published = await publishEvent(unscheduled.id);
    expect(published?.publicationStatus).toBe("published");
    expect(published?.publishedAt).not.toBeNull();

    const deletable = await createDraftEvent(club.id, organizer.id, {
      startAt: null,
      endAt: null,
    });
    expect(await softDeleteEvent(deletable.id)).toMatchObject({
      id: deletable.id,
    });
    expect(await hardDeleteEvent(deletable.id)).toMatchObject({
      id: deletable.id,
    });
  });

  it("supports membership, event-tag, and event-resource CRUD", async () => {
    const { admin, organizer, club } = await createOrganizerWithClub();
    const secondOrganizer = await createOrganizer({
      email: "second-organizer@test.local",
      fullName: "Second Organizer",
    });
    const membership = await createClubMembership({
      clubId: club.id,
      userId: secondOrganizer.id,
      grantedBy: admin.id,
    });

    expect(await findClubMembership(club.id, secondOrganizer.id)).toMatchObject({
      id: membership.id,
    });
    expect((await listClubMemberships({ clubId: club.id })).total).toBe(2);
    expect(
      (await updateClubMembership(membership.id, { grantedBy: organizer.id }))
        ?.grantedBy,
    ).toBe(organizer.id);

    const event = await createDraftEvent(club.id, organizer.id);
    const tag = await createTag({
      name: "Resource Tag",
      slug: "resource-tag",
      createdBy: organizer.id,
    });
    await createEventTag({ eventId: event.id, tagId: tag.id });
    expect(await findEventTag(event.id, tag.id)).not.toBeNull();
    expect((await listEventTags({ eventId: event.id })).total).toBe(1);

    const resource = await createEventResource({
      eventId: event.id,
      resourceType: "slides",
      title: "Slides",
      url: "https://example.com/slides",
      addedBy: organizer.id,
    });
    const extra = await createEventResources([
      {
        eventId: event.id,
        resourceType: "link",
        title: "Link",
        url: "https://example.com/link",
      },
    ]);
    expect(extra).toHaveLength(1);
    expect(await findEventResourceById(resource.id)).toMatchObject({
      title: "Slides",
    });
    expect((await listEventResources({ eventId: event.id })).total).toBe(2);
    expect(
      (await updateEventResource(resource.id, { sortOrder: 5 }))?.sortOrder,
    ).toBe(5);

    expect(await hardDeleteEventResource(resource.id)).toMatchObject({
      id: resource.id,
    });
    expect((await listEventResources({ eventId: event.id })).total).toBe(1);
    expect(await hardDeleteEventTag(event.id, tag.id)).toMatchObject({
      eventId: event.id,
    });
    expect(
      await hardDeleteClubMembership(membership.id),
    ).toMatchObject({ id: membership.id });
  });

  it("supports subscriptions as upserts", async () => {
    const student = await createStudent();
    const admin = await createAdmin();
    const club = await createVerifiedClub(admin.id, admin.id);

    const created = await createSubscription({
      userId: student.id,
      clubId: club.id,
    });
    expect(created.notifyEmail).toBe(true);

    const upserted = await upsertSubscription({
      userId: student.id,
      clubId: club.id,
      notifyEmail: false,
    });
    expect(upserted.notifyEmail).toBe(false);
    expect(await findSubscription(student.id, club.id)).toMatchObject({
      notifyEmail: false,
    });
    expect(
      (await listSubscriptions({ notifyEmail: false })).items,
    ).toHaveLength(1);

    expect(
      (await updateSubscription(student.id, club.id, { notifyEmail: true }))
        ?.notifyEmail,
    ).toBe(true);
    expect(await listSubscribedClubIds(student.id)).toEqual([club.id]);
    expect(await hardDeleteSubscription(student.id, club.id)).toMatchObject({
      userId: student.id,
    });
  });

  it("supports tag subscriptions as upserts", async () => {
    const student = await createStudent();
    const admin = await createAdmin();
    const tag = await createTag({
      name: "Workshops",
      slug: "workshops",
      createdBy: admin.id,
    });

    const created = await createTagSubscription({
      userId: student.id,
      tagId: tag.id,
    });
    expect(created.notifyEmail).toBe(true);

    const upserted = await upsertTagSubscription({
      userId: student.id,
      tagId: tag.id,
      notifyEmail: false,
    });
    expect(upserted.notifyEmail).toBe(false);
    expect(await findTagSubscription(student.id, tag.id)).toMatchObject({
      notifyEmail: false,
    });
    expect(
      (await listTagSubscriptions({ notifyEmail: false })).items,
    ).toHaveLength(1);
    expect(await listFollowedTagIds(student.id)).toEqual([tag.id]);

    expect(
      (await updateTagSubscription(student.id, tag.id, { notifyEmail: true }))
        ?.notifyEmail,
    ).toBe(true);
    expect(await hardDeleteTagSubscription(student.id, tag.id)).toMatchObject({
      userId: student.id,
    });
  });

  it("supports calendar connections and event links while hiding tokens", async () => {
    const { organizer, club } = await createOrganizerWithClub();
    const connection = await createCalendarConnection({
      userId: organizer.id,
      provider: "google",
      providerAccountId: "google-subject-1",
      accountEmail: "organizer@test.local",
      accessToken: "encrypted-access-token",
      refreshToken: "encrypted-refresh-token",
      tokenExpiresAt: inDays(1),
      scope: "calendar",
    });
    expect(connection).not.toHaveProperty("accessToken");
    expect((await findCalendarConnectionById(connection.id))?.id).toBe(
      connection.id,
    );
    expect(
      (await findCalendarConnectionCredentials(connection.id))?.accessToken,
    ).toBe("encrypted-access-token");
    expect((await listCalendarConnections({ userId: organizer.id })).total).toBe(
      1,
    );
    expect(
      (await updateCalendarConnection(connection.id, { scope: "calendar.events" }))
        ?.scope,
    ).toBe("calendar.events");

    const event = await createDraftEvent(club.id, organizer.id);
    const link = await createCalendarEventLink({
      connectionId: connection.id,
      eventId: event.id,
    });
    expect(link.syncStatus).toBe("pending");
    expect(await findCalendarEventLink(connection.id, event.id)).toMatchObject({
      id: link.id,
    });
    expect(
      (await listCalendarEventLinks({ connectionId: connection.id })).total,
    ).toBe(1);
    expect(
      (
        await updateCalendarEventLink(link.id, {
          syncStatus: "synced",
          providerEventId: "remote-1",
        })
      )?.syncStatus,
    ).toBe("synced");
    expect(await hardDeleteCalendarEventLink(link.id)).toMatchObject({
      id: link.id,
    });

    expect(await revokeCalendarConnection(connection.id)).toMatchObject({
      id: connection.id,
    });
    expect(await findCalendarConnectionById(connection.id)).toBeNull();
    expect(
      await findCalendarConnectionById(connection.id, { includeRevoked: true }),
    ).not.toBeNull();
    expect(await hardDeleteCalendarConnection(connection.id)).toMatchObject({
      id: connection.id,
    });
  });

  it("supports feed checkpoints and feed runs", async () => {
    const { admin, club } = await createOrganizerWithClub();
    const checkpoint = await createFeedFetchCheckpoint({
      fetchTime: "05:00",
      createdBy: admin.id,
    });
    expect(await findFeedFetchCheckpointByTime("05:00")).toMatchObject({
      id: checkpoint.id,
    });
    expect((await listFeedFetchCheckpoints({ isActive: true })).total).toBe(1);
    expect(
      (await deactivateFeedFetchCheckpoint(checkpoint.id))?.isActive,
    ).toBe(false);
    expect(
      (await updateFeedFetchCheckpoint(checkpoint.id, { fetchTime: "06:30" }))
        ?.fetchTime,
    ).toBe("06:30:00");
    expect(await hardDeleteFeedFetchCheckpoint(checkpoint.id)).toMatchObject({
      id: checkpoint.id,
    });

    const run = await createFeedFetchRun({ clubId: club.id });
    expect(await findFeedFetchRunById(run.id)).toMatchObject({ status: "queued" });
    expect((await listFeedFetchRuns({ clubId: club.id })).total).toBe(1);
    expect(await completeFeedFetchRun(run.id, 3)).toMatchObject({
      status: "succeeded",
      itemsFetched: 3,
    });
    expect((await completeFeedFetchRun(run.id, 3))?.finishedAt).not.toBeNull();

    const failed = await createFeedFetchRun({ clubId: club.id });
    expect(await failFeedFetchRun(failed.id, "network error")).toMatchObject({
      status: "failed",
      errorMessage: "network error",
    });
    expect(await hardDeleteFeedFetchRun(failed.id)).toMatchObject({
      id: failed.id,
    });
  });
});
