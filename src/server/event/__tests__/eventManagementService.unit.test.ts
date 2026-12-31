import { beforeEach, describe, expect, it, vi } from "vitest";
import { clubs, users, type Club, type Event, type EventResource, type Tag } from "@/database/schema";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({
  dbTableRows: new Map<unknown, unknown[]>(),
  attachMediaAssetsToEvent: vi.fn(),
  countActiveRegistrationsByEventIds: vi.fn(),
  countSyncedCalendarLinksByEventIds: vi.fn(),
  createEvent: vi.fn(),
  createEventAuditLog: vi.fn(),
  createEventResource: vi.fn(),
  deleteMediaAsset: vi.fn(),
  findClubById: vi.fn(),
  findClubMembership: vi.fn(),
  findEventById: vi.fn(),
  findEventBySlug: vi.fn(),
  findEventResourceById: vi.fn(),
  findTagBySlug: vi.fn(),
  hardDeleteEvent: vi.fn(),
  hardDeleteEventResource: vi.fn(),
  listClubMemberships: vi.fn(),
  listClubs: vi.fn(),
  listEventAuditLogs: vi.fn(),
  listEventRegistrants: vi.fn(),
  listEventResources: vi.fn(),
  listEvents: vi.fn(),
  listTags: vi.fn(),
  listTagsByEventIds: vi.fn(),
  markCalendarLinksForEvent: vi.fn(),
  replaceEventTags: vi.fn(),
  softDeleteEvent: vi.fn(),
  updateCalendarEventLink: vi.fn(),
  updateEvent: vi.fn(),
  updateEventResource: vi.fn(),
  updateEventWithVersion: vi.fn(),
  getValidGoogleAccessToken: vi.fn(),
  patchGoogleCalendarEvent: vi.fn(),
  deleteGoogleCalendarEvent: vi.fn(),
  notifyClubEventPublished: vi.fn(),
  notifyClubEventUpdated: vi.fn(),
  notifyClubEventCancelled: vi.fn(),
  notifyOrganizersOfAdminEventModeration: vi.fn(),
}));

vi.mock("@/server/db", () => {
  function makeChain(table: unknown) {
    const chain: Record<string, unknown> = {
      innerJoin: () => chain,
      leftJoin: () => chain,
      where: () => chain,
      orderBy: () => chain,
      groupBy: () => chain,
      limit: () => chain,
      then: (
        onFulfilled: (rows: unknown[]) => unknown,
        onRejected?: (reason: unknown) => unknown,
      ) =>
        Promise.resolve(mocks.dbTableRows.get(table) ?? []).then(
          onFulfilled,
          onRejected,
        ),
      catch: (onRejected: (reason: unknown) => unknown) =>
        Promise.resolve(mocks.dbTableRows.get(table) ?? []).catch(onRejected),
    };
    return chain;
  }

  return {
    db: {
      select: () => ({
        from: (table: unknown) => makeChain(table),
      }),
    },
  };
});

vi.mock("@/database", async () => {
  const schema = await import("@/database/schema");
  return {
    ...schema,
    attachMediaAssetsToEvent: mocks.attachMediaAssetsToEvent,
    countActiveRegistrationsByEventIds: mocks.countActiveRegistrationsByEventIds,
    countSyncedCalendarLinksByEventIds: mocks.countSyncedCalendarLinksByEventIds,
    createEvent: mocks.createEvent,
    createEventAuditLog: mocks.createEventAuditLog,
    createEventResource: mocks.createEventResource,
    deleteMediaAsset: mocks.deleteMediaAsset,
    findClubById: mocks.findClubById,
    findClubMembership: mocks.findClubMembership,
    findEventById: mocks.findEventById,
    findEventBySlug: mocks.findEventBySlug,
    findEventResourceById: mocks.findEventResourceById,
    findTagBySlug: mocks.findTagBySlug,
    getEventLifecycleStatus: (
      event: { startAt: Date; endAt: Date },
      now: Date = new Date(),
    ) => {
      if (event.endAt.getTime() <= now.getTime()) return "archived";
      if (event.startAt.getTime() <= now.getTime()) return "happening";
      return "upcoming";
    },
    hardDeleteEvent: mocks.hardDeleteEvent,
    hardDeleteEventResource: mocks.hardDeleteEventResource,
    listClubMemberships: mocks.listClubMemberships,
    listClubs: mocks.listClubs,
    listEventAuditLogs: mocks.listEventAuditLogs,
    listEventRegistrants: mocks.listEventRegistrants,
    listEventResources: mocks.listEventResources,
    listEvents: mocks.listEvents,
    listTags: mocks.listTags,
    listTagsByEventIds: mocks.listTagsByEventIds,
    markCalendarLinksForEvent: mocks.markCalendarLinksForEvent,
    replaceEventTags: mocks.replaceEventTags,
    softDeleteEvent: mocks.softDeleteEvent,
    updateCalendarEventLink: mocks.updateCalendarEventLink,
    updateEvent: mocks.updateEvent,
    updateEventResource: mocks.updateEventResource,
    updateEventWithVersion: mocks.updateEventWithVersion,
  };
});

vi.mock("@/lib/google-calendar", () => ({
  getValidGoogleAccessToken: mocks.getValidGoogleAccessToken,
  patchGoogleCalendarEvent: mocks.patchGoogleCalendarEvent,
  deleteGoogleCalendarEvent: mocks.deleteGoogleCalendarEvent,
}));

vi.mock("@/server/notifications/notificationService", () => ({
  NotificationService: {
    notifyClubEventPublished: mocks.notifyClubEventPublished,
    notifyClubEventUpdated: mocks.notifyClubEventUpdated,
    notifyClubEventCancelled: mocks.notifyClubEventCancelled,
    notifyOrganizersOfAdminEventModeration:
      mocks.notifyOrganizersOfAdminEventModeration,
  },
}));

import {
  ConcurrentEditError,
  EventManagementService,
  EventPermissionError,
  EventStateError,
  EventValidationError,
} from "@/server/event/eventManagementService";

const ORG_USER_ID = "11111111-1111-4111-8111-111111111111";
const ADMIN_USER_ID = "22222222-2222-4222-8222-222222222222";
const CLUB_ID = "33333333-3333-4333-8333-333333333333";
const EVENT_ID = "44444444-4444-4444-8444-444444444444";
const TAG_WORKSHOP_ID = "55555555-5555-4555-8555-555555555555";
const TAG_DRL_ID = "66666666-6666-4666-8666-666666666666";
const MEDIA_BANNER_ID = "77777777-7777-4777-8777-777777777777";
const MEDIA_SLIDE_ID = "88888888-8888-4888-8888-888888888888";
const RESOURCE_ID = "99999999-9999-4999-8999-999999999999";

const organizerActor = {
  id: ORG_USER_ID,
  email: "organizer@hcmus.edu.vn",
  fullName: "Club Organizer",
  role: "club_organizer" as const,
};

const adminActor = {
  id: ADMIN_USER_ID,
  email: "admin@hcmus.edu.vn",
  fullName: "Platform Admin",
  role: "platform_admin" as const,
};

const futureStart = new Date(Date.now() + 7 * 86_400_000);
const futureEnd = new Date(futureStart.getTime() + 2 * 3_600_000);
const futureDeadline = new Date(futureStart.getTime() - 24 * 3_600_000);
const pastStart = new Date(Date.now() - 5 * 86_400_000);
const pastEnd = new Date(pastStart.getTime() + 2 * 3_600_000);

function makeClub(overrides: Partial<Club> = {}): Club {
  const now = new Date("2026-12-01T00:00:00.000Z");
  return {
    id: CLUB_ID,
    name: "FIT AI Club",
    slug: "fit-ai-club",
    category: "Technology",
    description: "Student AI research community",
    logoUrl: null,
    websiteUrl: "https://ai.hcmus.edu.vn",
    contactEmail: "ai-club@hcmus.edu.vn",
    feedSource: null,
    status: "verified",
    verifiedBy: ADMIN_USER_ID,
    verifiedAt: now,
    statusReason: null,
    suspendedBy: null,
    suspendedAt: null,
    createdBy: ORG_USER_ID,
    deletedAt: null,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function makeEvent(overrides: Partial<Event> = {}): Event {
  const updatedAt = new Date("2026-12-10T08:00:00.000Z");
  return {
    id: EVENT_ID,
    slug: "ai-research-workshop",
    title: "AI Research Workshop",
    description: "Hands-on seminar on LLM agents for HCMUS students.",
    bannerUrl: null,
    clubId: CLUB_ID,
    createdBy: ORG_USER_ID,
    updatedBy: ORG_USER_ID,
    deletedBy: null,
    deletionReason: null,
    capacity: 120,
    drlPoints: 5,
    drlCategory: "1.9",
    startAt: futureStart,
    endAt: futureEnd,
    registrationDeadline: futureDeadline,
    locationName: "Hall I",
    locationAddress: "227 Nguyen Van Cu",
    meetingUrl: null,
    registrationUrl: null,
    publicationStatus: "draft",
    publishedAt: null,
    cancelledAt: null,
    deletedAt: null,
    createdAt: updatedAt,
    updatedAt,
    ...overrides,
  };
}

const workshopTag: Tag = {
  id: TAG_WORKSHOP_ID,
  name: "Workshop",
  slug: "workshop",
  description: null,
  color: "#003F88",
  createdBy: null,
  isActive: true,
  isSystem: false,
  createdAt: new Date("2026-11-01T00:00:00.000Z"),
  updatedAt: new Date("2026-11-01T00:00:00.000Z"),
};

const drlTag: Tag = {
  id: TAG_DRL_ID,
  name: "Điểm Rèn Luyện",
  slug: "drl",
  description: null,
  color: "#B45309",
  createdBy: null,
  isActive: true,
  isSystem: true,
  createdAt: new Date("2026-11-01T00:00:00.000Z"),
  updatedAt: new Date("2026-11-01T00:00:00.000Z"),
};

const deliveryOk = {
  recipientCount: 2,
  sentCount: 0,
  loggedCount: 2,
  failedCount: 0,
};

beforeEach(() => {
  vi.resetAllMocks();
  mocks.dbTableRows.clear();
  mocks.dbTableRows.set(clubs, [makeClub()]);
  mocks.dbTableRows.set(users, [
    { id: ORG_USER_ID, fullName: organizerActor.fullName },
    { id: ADMIN_USER_ID, fullName: adminActor.fullName },
  ]);

  mocks.findClubById.mockResolvedValue(makeClub());
  mocks.findClubMembership.mockResolvedValue({
    id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    clubId: CLUB_ID,
    userId: ORG_USER_ID,
    clubRole: "organizer",
  });
  mocks.findEventBySlug.mockResolvedValue(null);
  mocks.findTagBySlug.mockResolvedValue(drlTag);
  mocks.listTags.mockResolvedValue({
    items: [workshopTag, drlTag],
    total: 2,
    page: 1,
    limit: 100,
    totalPages: 1,
  });
  mocks.listTagsByEventIds.mockResolvedValue(new Map([[EVENT_ID, [workshopTag, drlTag]]]));
  mocks.countActiveRegistrationsByEventIds.mockResolvedValue(new Map());
  mocks.countSyncedCalendarLinksByEventIds.mockResolvedValue(new Map());
  mocks.listEventResources.mockResolvedValue({
    items: [],
    total: 0,
    page: 1,
    limit: 100,
    totalPages: 1,
  });
  mocks.listEventAuditLogs.mockResolvedValue({
    items: [],
    total: 0,
    page: 1,
    limit: 25,
    totalPages: 1,
  });
  mocks.markCalendarLinksForEvent.mockResolvedValue([]);
  mocks.createEventAuditLog.mockResolvedValue({});
  mocks.replaceEventTags.mockResolvedValue(undefined);
  mocks.attachMediaAssetsToEvent.mockResolvedValue(undefined);
  mocks.notifyClubEventPublished.mockResolvedValue(deliveryOk);
  mocks.notifyClubEventUpdated.mockResolvedValue(deliveryOk);
  mocks.notifyClubEventCancelled.mockResolvedValue(deliveryOk);
  mocks.notifyOrganizersOfAdminEventModeration.mockResolvedValue(deliveryOk);

  delete process.env.GOOGLE_CLIENT_ID;
  delete process.env.GOOGLE_CLIENT_SECRET;
});

describe("UC 3.6.1 — Create & Draft Event Announcement", () => {
  it("saves a draft with DRL tag normalization, staged resources, and audit log without sending publish alerts", async () => {
    const draftRow = makeEvent({
      bannerUrl: `/api/media/${MEDIA_BANNER_ID}`,
      publicationStatus: "draft",
      publishedAt: null,
    });
    mocks.createEvent.mockResolvedValueOnce(draftRow);
    mocks.findEventById.mockResolvedValueOnce(draftRow);
    mocks.createEventResource.mockResolvedValueOnce({
      id: RESOURCE_ID,
      eventId: EVENT_ID,
      resourceType: "slides",
      title: "Deck",
      url: `/api/media/${MEDIA_SLIDE_ID}`,
      description: null,
      sortOrder: 0,
      addedBy: ORG_USER_ID,
      createdAt: new Date(),
    });

    const result = await EventManagementService.createManagedEvent(organizerActor, {
      mode: "draft",
      title: "AI Research Workshop",
      clubId: CLUB_ID,
      format: "Offline",
      startAt: futureStart.toISOString(),
      endAt: futureEnd.toISOString(),
      registrationDeadline: futureDeadline.toISOString(),
      locationName: "Hall I",
      bannerUrl: `/api/media/${MEDIA_BANNER_ID}`,
      hasDrl: true,
      drlCategory: "1.9",
      drlPoints: 5,
      tagIds: [TAG_WORKSHOP_ID],
      resources: [
        {
          resourceType: "slides",
          title: "Deck",
          url: `/api/media/${MEDIA_SLIDE_ID}`,
        },
      ],
    });

    expect(result.publicationStatus).toBe("draft");
    expect(mocks.createEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        clubId: CLUB_ID,
        createdBy: ORG_USER_ID,
        publicationStatus: "draft",
        publishedAt: null,
        drlCategory: "1.9",
        drlPoints: 5,
      }),
    );
    expect(mocks.replaceEventTags).toHaveBeenCalledWith(EVENT_ID, [
      TAG_WORKSHOP_ID,
      TAG_DRL_ID,
    ]);
    expect(mocks.attachMediaAssetsToEvent).toHaveBeenCalledWith(
      [MEDIA_BANNER_ID, MEDIA_SLIDE_ID],
      EVENT_ID,
      ORG_USER_ID,
    );
    expect(mocks.createEventAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({ action: "created", eventId: EVENT_ID }),
    );
    expect(mocks.notifyClubEventPublished).not.toHaveBeenCalled();
  });

  it("rejects invalid dates, blank title, or insecure links with EventValidationError (Alt Flow 2)", async () => {
    await expect(
      EventManagementService.createManagedEvent(organizerActor, {
        mode: "draft",
        title: "   ",
        clubId: CLUB_ID,
        format: "Online",
        startAt: futureEnd.toISOString(),
        endAt: futureStart.toISOString(),
        meetingUrl: "http://insecure.example.com",
      }),
    ).rejects.toMatchObject({
      name: "EventValidationError",
      fieldErrors: {
        title: expect.any(String),
        endAt: expect.any(String),
        meetingUrl: expect.any(String),
      },
    });
    expect(mocks.createEvent).not.toHaveBeenCalled();
  });

  it("enforces organizer club authorization and blocks suspended or unverified club publishing", async () => {
    mocks.findClubMembership.mockResolvedValueOnce(null);
    await expect(
      EventManagementService.createManagedEvent(organizerActor, {
        mode: "draft",
        title: "Unauthorized Club Event",
        clubId: CLUB_ID,
        startAt: futureStart.toISOString(),
        endAt: futureEnd.toISOString(),
      }),
    ).rejects.toBeInstanceOf(EventPermissionError);

    mocks.findClubById.mockResolvedValueOnce(makeClub({ status: "suspended" }));
    await expect(
      EventManagementService.createManagedEvent(organizerActor, {
        mode: "draft",
        title: "Suspended Club Draft",
        clubId: CLUB_ID,
        startAt: futureStart.toISOString(),
        endAt: futureEnd.toISOString(),
      }),
    ).rejects.toMatchObject({
      constructor: EventStateError,
      code: "CLUB_SUSPENDED",
    });

    mocks.findClubById.mockResolvedValueOnce(makeClub({ status: "pending" }));
    await expect(
      EventManagementService.createManagedEvent(organizerActor, {
        mode: "publish",
        title: "Pending Club Publish",
        description: "Valid description with sufficient details.",
        clubId: CLUB_ID,
        format: "Offline",
        locationName: "Hall B",
        startAt: futureStart.toISOString(),
        endAt: futureEnd.toISOString(),
        tagIds: [TAG_WORKSHOP_ID],
      }),
    ).rejects.toMatchObject({
      constructor: EventStateError,
      code: "CLUB_NOT_VERIFIED",
    });
  });

  it("publishes directly when mode='publish' and dispatches publish notifications", async () => {
    const publishedRow = makeEvent({
      publicationStatus: "published",
      publishedAt: new Date(),
    });
    mocks.createEvent.mockResolvedValueOnce(publishedRow);
    mocks.findEventById.mockResolvedValueOnce(publishedRow);

    const result = await EventManagementService.createManagedEvent(organizerActor, {
      mode: "publish",
      title: "AI Research Workshop",
      description: "Hands-on seminar on LLM agents for HCMUS students.",
      clubId: CLUB_ID,
      format: "Offline",
      locationName: "Hall I",
      startAt: futureStart.toISOString(),
      endAt: futureEnd.toISOString(),
      tagIds: [TAG_WORKSHOP_ID],
    });

    expect(result.publicationStatus).toBe("published");
    expect(mocks.createEventAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({ action: "published" }),
    );
    expect(mocks.notifyClubEventPublished).toHaveBeenCalledWith(
      expect.objectContaining({
        event: publishedRow,
        club: expect.objectContaining({ id: CLUB_ID }),
      }),
    );
  });
});

describe("UC 3.6.2 — Update & Edit Event Details", () => {
  it("throws ConcurrentEditError (Alt Flow 1) when optimistic lock expectedUpdatedAt mismatches", async () => {
    const existing = makeEvent({ publicationStatus: "draft" });
    const latest = makeEvent({
      publicationStatus: "draft",
      title: "Edited By Co-organizer",
      updatedAt: new Date("2026-12-11T10:00:00.000Z"),
    });
    mocks.findEventById
      .mockResolvedValueOnce(existing)
      .mockResolvedValueOnce(latest)
      .mockResolvedValueOnce(latest);
    mocks.updateEventWithVersion.mockResolvedValueOnce(null);

    let caught: unknown;
    try {
      await EventManagementService.updateManagedEvent(organizerActor, EVENT_ID, {
        title: "Stale Local Edit",
        clubId: CLUB_ID,
        format: "Offline",
        locationName: "Hall I",
        startAt: futureStart.toISOString(),
        endAt: futureEnd.toISOString(),
        expectedUpdatedAt: existing.updatedAt.toISOString(),
      });
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(ConcurrentEditError);
    expect((caught as ConcurrentEditError).payload.latestEvent.title).toBe(
      "Edited By Co-organizer",
    );
  });

  it("syncs Google Calendar & notifies registrants/members when schedule or venue changes on published event (Alt Flow 2)", async () => {
    process.env.GOOGLE_CLIENT_ID = "google-client-id";
    process.env.GOOGLE_CLIENT_SECRET = "google-client-secret";

    const existing = makeEvent({
      publicationStatus: "published",
      publishedAt: new Date("2026-12-09T08:00:00.000Z"),
      locationName: "Hall I",
    });
    const updatedRow = makeEvent({
      publicationStatus: "published",
      publishedAt: existing.publishedAt,
      locationName: "Hall C",
    });

    mocks.findEventById
      .mockResolvedValueOnce(existing)
      .mockResolvedValueOnce(updatedRow);
    mocks.updateEventWithVersion.mockResolvedValueOnce(updatedRow);
    mocks.markCalendarLinksForEvent.mockResolvedValueOnce([
      {
        linkId: "link-1",
        connectionId: "conn-1",
        userId: ORG_USER_ID,
        providerEventId: "gcal-evt-1",
        providerCalendarId: "primary",
        accessToken: "enc-access",
        refreshToken: "enc-refresh",
        syncToken: null,
        tokenExpiresAt: new Date(Date.now() + 3_600_000),
      },
    ]);
    mocks.getValidGoogleAccessToken.mockResolvedValueOnce("plain-access-token");
    mocks.patchGoogleCalendarEvent.mockResolvedValueOnce(undefined);
    mocks.updateCalendarEventLink.mockResolvedValueOnce(undefined);

    const res = await EventManagementService.updateManagedEvent(
      organizerActor,
      EVENT_ID,
      {
        title: existing.title,
        description: existing.description,
        clubId: CLUB_ID,
        format: "Offline",
        locationName: "Hall C",
        locationAddress: existing.locationAddress,
        startAt: futureStart.toISOString(),
        endAt: futureEnd.toISOString(),
        registrationDeadline: futureDeadline.toISOString(),
        tagIds: [TAG_WORKSHOP_ID],
      },
    );

    expect(res.sideEffects).toEqual({
      scheduleOrVenueChanged: true,
      affectedCalendarLinks: 1,
    });
    expect(mocks.patchGoogleCalendarEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        providerEventId: "gcal-evt-1",
        location: expect.stringContaining("Hall C"),
      }),
    );
    expect(mocks.notifyClubEventUpdated).toHaveBeenCalledWith(
      expect.objectContaining({ event: updatedRow }),
    );
  });

  it("locks schedule fields on archived published events and blocks edits on cancelled events", async () => {
    const archivedPublished = makeEvent({
      publicationStatus: "published",
      publishedAt: new Date("2026-12-01T00:00:00.000Z"),
      startAt: pastStart,
      endAt: pastEnd,
      registrationDeadline: null,
    });
    mocks.findEventById.mockResolvedValueOnce(archivedPublished);

    await expect(
      EventManagementService.updateManagedEvent(organizerActor, EVENT_ID, {
        title: archivedPublished.title,
        description: archivedPublished.description,
        clubId: CLUB_ID,
        format: "Offline",
        locationName: "Hall I",
        startAt: futureStart.toISOString(),
        endAt: futureEnd.toISOString(),
        tagIds: [TAG_WORKSHOP_ID],
      }),
    ).rejects.toMatchObject({
      constructor: EventStateError,
      code: "ARCHIVED_SCHEDULE_LOCKED",
    });

    mocks.findEventById.mockResolvedValueOnce(
      makeEvent({ publicationStatus: "cancelled" }),
    );
    await expect(
      EventManagementService.updateManagedEvent(organizerActor, EVENT_ID, {
        title: "Cancelled",
        clubId: CLUB_ID,
        startAt: futureStart.toISOString(),
        endAt: futureEnd.toISOString(),
      }),
    ).rejects.toMatchObject({
      constructor: EventStateError,
      code: "CANCELLED_EVENT_LOCKED",
    });
  });
});

describe("UC 3.6.3 & UC 3.6.4 — Publish Event Announcement", () => {
  it("publishes a complete future draft and triggers subscriber notifications", async () => {
    const draft = makeEvent({ publicationStatus: "draft" });
    const published = makeEvent({
      publicationStatus: "published",
      publishedAt: new Date(),
    });
    mocks.findEventById
      .mockResolvedValueOnce(draft)
      .mockResolvedValueOnce(published);
    mocks.updateEventWithVersion.mockResolvedValueOnce(published);

    const res = await EventManagementService.publishManagedEvent(
      organizerActor,
      EVENT_ID,
    );

    expect(res.publicationStatus).toBe("published");
    expect(mocks.createEventAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({ action: "published" }),
    );
    expect(mocks.notifyClubEventPublished).toHaveBeenCalledTimes(1);
  });

  it("blocks publishing when required fields are missing or startAt is in the past (Alt Flow 1)", async () => {
    const incompletePastDraft = makeEvent({
      publicationStatus: "draft",
      description: "",
      locationName: null,
      locationAddress: null,
      meetingUrl: null,
      startAt: pastStart,
      endAt: pastEnd,
    });
    mocks.findEventById.mockResolvedValueOnce(incompletePastDraft);
    mocks.listTagsByEventIds.mockResolvedValueOnce(new Map([[EVENT_ID, []]]));

    await expect(
      EventManagementService.publishManagedEvent(organizerActor, EVENT_ID),
    ).rejects.toBeInstanceOf(EventValidationError);
    expect(mocks.updateEventWithVersion).not.toHaveBeenCalled();
  });
});

describe("UC 3.6.5 & UC16 — Delete / Cancel Event & Admin Removal Reason + Notification", () => {
  it("hard-deletes eligible organizer draft with 0 resources and removes without sending UC16 admin email", async () => {
    const draft = makeEvent({ publicationStatus: "draft", startAt: futureStart, endAt: futureEnd });
    mocks.findEventById.mockResolvedValueOnce(draft);
    mocks.listEventResources.mockResolvedValueOnce({
      items: [],
      total: 0,
      page: 1,
      limit: 1,
      totalPages: 1,
    });
    mocks.hardDeleteEvent.mockResolvedValueOnce(undefined);

    const res = await EventManagementService.deleteManagedEvent(
      organizerActor,
      EVENT_ID,
    );

    expect(res).toEqual({
      id: EVENT_ID,
      mode: "hard_deleted",
      affectedCalendarLinks: 0,
      emailDelivery: null,
    });
    expect(mocks.hardDeleteEvent).toHaveBeenCalledWith(EVENT_ID);
    expect(mocks.notifyOrganizersOfAdminEventModeration).not.toHaveBeenCalled();
  });

  it("rejects cancelling a draft and cancels published events with subscriber + calendar sync effects", async () => {
    mocks.findEventById.mockResolvedValueOnce(makeEvent({ publicationStatus: "draft" }));
    await expect(
      EventManagementService.cancelManagedEvent(organizerActor, EVENT_ID),
    ).rejects.toMatchObject({
      constructor: EventStateError,
      code: "DRAFT_CANNOT_BE_CANCELLED",
    });

    const published = makeEvent({ publicationStatus: "published" });
    const cancelled = makeEvent({
      publicationStatus: "cancelled",
      cancelledAt: new Date(),
      deletionReason: "Speaker unwell",
    });
    mocks.findEventById
      .mockResolvedValueOnce(published)
      .mockResolvedValueOnce(cancelled);
    mocks.updateEvent.mockResolvedValueOnce(cancelled);
    mocks.markCalendarLinksForEvent.mockResolvedValueOnce([]);

    const res = await EventManagementService.cancelManagedEvent(
      organizerActor,
      EVENT_ID,
      { reason: "Speaker unwell" },
    );

    expect(res.event.publicationStatus).toBe("cancelled");
    expect(mocks.markCalendarLinksForEvent).toHaveBeenCalledWith(EVENT_ID, "removed");
    expect(mocks.notifyClubEventCancelled).toHaveBeenCalledWith(
      expect.objectContaining({ event: cancelled, reason: "Speaker unwell" }),
    );
    expect(mocks.notifyOrganizersOfAdminEventModeration).not.toHaveBeenCalled();
  });

  it("enforces mandatory reason for UC16 admin removal/cancellation and notifies club organizers", async () => {
    const published = makeEvent({ publicationStatus: "published" });
    mocks.findEventById.mockResolvedValueOnce(published);

    await expect(
      EventManagementService.deleteManagedEvent(adminActor, EVENT_ID, {
        reason: "   ",
        requireReason: true,
      }),
    ).rejects.toMatchObject({
      name: "EventValidationError",
      fieldErrors: { reason: expect.any(String) },
    });
    expect(mocks.softDeleteEvent).not.toHaveBeenCalled();

    mocks.findEventById.mockResolvedValueOnce(published);
    mocks.updateEvent.mockResolvedValueOnce(published);
    mocks.softDeleteEvent.mockResolvedValueOnce(published);

    const adminDeleteRes = await EventManagementService.deleteManagedEvent(
      adminActor,
      EVENT_ID,
      { reason: "Contains prohibited external advertising", requireReason: true },
    );

    expect(adminDeleteRes.mode).toBe("soft_deleted");
    expect(adminDeleteRes.emailDelivery).toEqual(deliveryOk);
    expect(mocks.notifyOrganizersOfAdminEventModeration).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "removed",
        reason: "Contains prohibited external advertising",
      }),
    );
    expect(mocks.createEventAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "soft_deleted",
        reason: "Contains prohibited external advertising",
      }),
    );

    const cancelledByAdmin = makeEvent({
      publicationStatus: "cancelled",
      cancelledAt: new Date(),
      deletionReason: "Duplicate event post",
    });
    mocks.findEventById
      .mockResolvedValueOnce(published)
      .mockResolvedValueOnce(cancelledByAdmin);
    mocks.updateEvent.mockResolvedValueOnce(cancelledByAdmin);

    const adminCancelRes = await EventManagementService.cancelManagedEvent(
      adminActor,
      EVENT_ID,
      { reason: "Duplicate event post", requireReason: true },
    );

    expect(adminCancelRes.emailDelivery).toEqual(deliveryOk);
    expect(mocks.notifyOrganizersOfAdminEventModeration).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "cancelled",
        reason: "Duplicate event post",
      }),
    );
  });
});

describe("Managed event directory", () => {
  it("scopes organizer event queries to assigned clubs and includes registration totals", async () => {
    mocks.listClubMemberships.mockResolvedValue({ items: [{ clubId: CLUB_ID }] });
    mocks.listEvents.mockResolvedValue({ items: [makeEvent({ publicationStatus: "published" })], total: 25, page: 2, limit: 12, totalPages: 3 });
    mocks.countActiveRegistrationsByEventIds.mockResolvedValue(new Map([[EVENT_ID, 4]]));
    mocks.countSyncedCalendarLinksByEventIds.mockResolvedValue(new Map([[EVENT_ID, 2]]));
    const result = await EventManagementService.listManagedEvents(organizerActor, {
      scope: "organizer", search: "  research  ", status: "published", lifecycle: "upcoming", page: 2,
    });
    expect(result.meta).toEqual({ total: 25, page: 2, limit: 12, totalPages: 3 });
    expect(result.data[0]).toMatchObject({ registeredCount: 4, syncedCalendarCount: 2, canHardDelete: false });
    expect(result.clubs[0]).toMatchObject({ id: CLUB_ID, status: "verified" });
    expect(result.tags.map((item) => item.slug)).toContain(workshopTag.slug);
    expect(mocks.listEvents).toHaveBeenCalledWith(expect.objectContaining({
      clubIds: [CLUB_ID], search: "research", publicationStatus: "published", lifecycle: "upcoming",
    }));
    expect(mocks.listEventAuditLogs).toHaveBeenCalledWith(expect.objectContaining({
      clubIds: [CLUB_ID], actorRole: "platform_admin", actions: ["cancelled", "soft_deleted", "hard_deleted"],
    }));
  });

  it("rejects an organizer's attempt to list another club, while administrators can select it", async () => {
    mocks.listClubMemberships.mockResolvedValue({ items: [{ clubId: CLUB_ID }] });
    mocks.listClubs.mockResolvedValue({ items: [makeClub()] });
    mocks.listEvents.mockResolvedValue({ items: [], total: 0, page: 1, limit: 12, totalPages: 0 });
    await expect(EventManagementService.listManagedEvents(organizerActor, {
      scope: "organizer", clubId: "other-club",
    })).rejects.toThrow("You do not have access to events for that club.");
    expect(mocks.listEvents).not.toHaveBeenCalled();
    await expect(EventManagementService.listManagedEvents(adminActor, {
      scope: "admin", clubId: "other-club",
    })).resolves.toMatchObject({ data: [], adminNotices: [] });
    expect(mocks.listEvents).toHaveBeenCalledWith(expect.objectContaining({ clubId: "other-club", clubIds: undefined }));
  });

  it("returns event details with public resource fields and editor names", async () => {
    const resource = { id: RESOURCE_ID, resourceType: "link", url: "https://example.test/notes", title: "Notes", description: null, sortOrder: 0 };
    mocks.findEventById.mockResolvedValue(makeEvent({ createdBy: ORG_USER_ID, updatedBy: ADMIN_USER_ID }));
    mocks.listEventResources.mockResolvedValue({ items: [{ ...resource, addedBy: ADMIN_USER_ID }] });
    const details = await EventManagementService.getManagedEventById(organizerActor, EVENT_ID);
    expect(details).toMatchObject({
      id: EVENT_ID, createdByName: organizerActor.fullName, updatedByName: adminActor.fullName,
      resources: [resource], auditLogs: [],
    });
    expect(details.resources[0]).not.toHaveProperty("addedBy");
    expect(mocks.listEventResources).toHaveBeenCalledWith({ eventId: EVENT_ID, limit: 100, sortBy: "sortOrder", sortOrder: "asc" });
  });

  it("returns filtered roster pagination and serializable registration timestamps", async () => {
    mocks.findEventById.mockResolvedValue(makeEvent());
    const entry = {
      registrationId: "registration-1", userId: "student-1", fullName: "Alex Student",
      email: "student@example.test", studentId: "100001", faculty: "Computing", registeredAt: futureDeadline,
      calendarSyncStatus: "synced",
    };
    const args = { search: "Alex", page: 3, limit: 5 };
    mocks.listEventRegistrants.mockResolvedValue({ items: [entry], total: 11, page: 3, limit: 5, totalPages: 3 });
    await expect(EventManagementService.listManagedEventRegistrants(organizerActor, EVENT_ID, args)).resolves.toEqual({
      data: [{ ...entry, registeredAt: futureDeadline.toISOString() }],
      meta: { total: 11, page: 3, limit: 5, totalPages: 3 },
    });
    expect(mocks.listEventRegistrants).toHaveBeenCalledWith(EVENT_ID, args);
  });
});

describe("Event resources & registrant CSV export", () => {
  const editable: EventResource = {
    id: RESOURCE_ID, eventId: EVENT_ID, resourceType: "link", title: "Workshop notes",
    url: "https://example.test/notes", description: "Original description", sortOrder: 2,
    addedBy: ORG_USER_ID, createdAt: pastStart, updatedAt: pastStart,
  };

  it("attaches an uploaded file, appends the resource after existing entries, and audits the upload", async () => {
    const event = makeEvent({ publicationStatus: "published" });
    const uploaded = { ...editable, id: "existing-notes", resourceType: "slides" as const,
      url: `/api/media/${MEDIA_SLIDE_ID}`, sortOrder: 1 };
    mocks.findEventById.mockResolvedValue(event);
    mocks.listEventResources.mockResolvedValueOnce({ items: [editable] }).mockResolvedValueOnce({ items: [editable, uploaded] });
    mocks.createEventResource.mockResolvedValue(uploaded);
    const attached = await EventManagementService.addManagedEventResource(organizerActor, EVENT_ID, uploaded);
    expect(mocks.attachMediaAssetsToEvent).toHaveBeenCalledWith([MEDIA_SLIDE_ID], EVENT_ID, ORG_USER_ID);
    expect(mocks.createEventResource).toHaveBeenCalledWith(expect.objectContaining({
      eventId: EVENT_ID, title: uploaded.title, sortOrder: 1, addedBy: ORG_USER_ID,
    }));
    expect(mocks.createEventAuditLog).toHaveBeenCalledWith(expect.objectContaining({
      action: "resources_updated", metadata: { addedResourceId: uploaded.id, title: uploaded.title },
    }));
    expect(attached).toMatchObject({ id: uploaded.id, url: uploaded.url, sortOrder: 1 });
    expect(await EventManagementService.listEventResourcesForManager(organizerActor, EVENT_ID))
      .toMatchObject([{ id: editable.id }, attached]);
    expect(mocks.listEventResources).toHaveBeenLastCalledWith({ eventId: EVENT_ID, limit: 100, sortBy: "sortOrder", sortOrder: "asc" });
  });

  it("rejects resource updates when the assigned organizer no longer has access", async () => {
    mocks.findEventById.mockResolvedValue(makeEvent());
    mocks.findClubMembership.mockResolvedValue(null);
    await expect(EventManagementService.listEventResourcesForManager(organizerActor, EVENT_ID)).rejects.toBeInstanceOf(EventPermissionError);
    await expect(EventManagementService.addManagedEventResource(organizerActor, EVENT_ID, editable)).rejects.toBeInstanceOf(EventPermissionError);
    expect(mocks.listEventResources).not.toHaveBeenCalled();
    expect(mocks.createEventResource).not.toHaveBeenCalled();
  });

  it("updates a resource without reordering it and records the audit log", async () => {
    mocks.findEventById.mockResolvedValue(makeEvent({ publicationStatus: "published" }));
    mocks.findEventResourceById.mockResolvedValue(editable);
    mocks.listEventResources.mockResolvedValue({ items: [editable] });
    mocks.updateEventResource.mockResolvedValue({ ...editable, title: "Updated notes", description: null });

    await expect(EventManagementService.updateManagedEventResource(organizerActor, EVENT_ID, RESOURCE_ID, {
      title: "  Updated notes  ", description: null,
    })).resolves.toEqual({
      id: RESOURCE_ID, resourceType: "link", title: "Updated notes", url: editable.url,
      description: null, sortOrder: 2,
    });
    expect(mocks.updateEventResource).toHaveBeenCalledWith(RESOURCE_ID, {
      resourceType: "link", title: "Updated notes", url: editable.url, description: null,
    });
    expect(mocks.updateEvent).toHaveBeenCalledWith(EVENT_ID, { updatedBy: ORG_USER_ID });
    expect(mocks.createEventAuditLog).toHaveBeenCalledWith(expect.objectContaining({
      eventId: EVENT_ID, actorId: ORG_USER_ID, action: "resources_updated",
      metadata: { updatedResourceId: RESOURCE_ID, title: "Updated notes" },
    }));
  });

  it.each([
    { label: "missing resource", resource: null, patch: {}, message: "Resource not found." },
    { label: "another event's resource", resource: { ...editable, eventId: "other-event" }, patch: {}, message: "Resource not found." },
    { label: "an invalid URL", resource: editable, patch: { url: "http://example.test/notes" }, message: "Please fix the resource details." },
    { label: "a duplicate URL", resource: editable, patch: { url: "https://example.test/existing" }, message: "This resource has already been added." },
  ])("rejects $label without saving a change", async ({ resource, patch, message }) => {
    mocks.findEventById.mockResolvedValue(makeEvent());
    mocks.findEventResourceById.mockResolvedValue(resource);
    mocks.listEventResources.mockResolvedValue({
      items: [editable, { ...editable, id: "existing", url: "https://example.test/existing" }],
    });
    await expect(EventManagementService.updateManagedEventResource(organizerActor, EVENT_ID, RESOURCE_ID, patch)).rejects.toThrow(message);
    expect(mocks.updateEventResource).not.toHaveBeenCalled();
    expect(mocks.createEventAuditLog).not.toHaveBeenCalled();
  });

  it("prevents duplicate resources, removes internal media assets, and escapes CSV formula cells", async () => {
    const ev = makeEvent({ publicationStatus: "published" });
    mocks.findEventById.mockResolvedValue(ev);

    const existingResource: EventResource = {
      id: RESOURCE_ID,
      eventId: EVENT_ID,
      resourceType: "slides",
      title: "Deck",
      url: `/api/media/${MEDIA_SLIDE_ID}`,
      description: null,
      sortOrder: 0,
      addedBy: ORG_USER_ID,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    mocks.listEventResources.mockResolvedValueOnce({
      items: [existingResource],
      total: 1,
      page: 1,
      limit: 100,
      totalPages: 1,
    });

    await expect(
      EventManagementService.addManagedEventResource(organizerActor, EVENT_ID, {
        resourceType: "slides",
        title: "Duplicate Deck",
        url: `/api/media/${MEDIA_SLIDE_ID}`,
      }),
    ).rejects.toBeInstanceOf(EventValidationError);

    mocks.findEventResourceById.mockResolvedValueOnce(existingResource);
    mocks.hardDeleteEventResource.mockResolvedValueOnce(undefined);
    mocks.deleteMediaAsset.mockResolvedValueOnce(undefined);
    mocks.updateEvent.mockResolvedValueOnce(ev);

    await EventManagementService.removeManagedEventResource(
      organizerActor,
      EVENT_ID,
      RESOURCE_ID,
    );
    expect(mocks.deleteMediaAsset).toHaveBeenCalledWith(MEDIA_SLIDE_ID);

    mocks.listEventRegistrants.mockResolvedValueOnce({
      items: [
        {
          registrationId: "reg-1",
          userId: "stu-1",
          fullName: "=CMD()",
          email: "student@hcmus.edu.vn",
          studentId: "22120001",
          faculty: "IT",
          registeredAt: new Date("2026-12-12T03:00:00.000Z"),
          calendarSyncStatus: "synced",
        },
      ],
      total: 1,
      page: 1,
      limit: 5000,
      totalPages: 1,
    });

    const csvOut = await EventManagementService.exportManagedEventRegistrantsCsv(
      organizerActor,
      EVENT_ID,
    );
    expect(csvOut.filename).toBe("registrants-ai-research-workshop.csv");
    expect(csvOut.csv).toContain("'=CMD()");
  });
});
