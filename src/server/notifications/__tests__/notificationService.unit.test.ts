import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  clubMemberships,
  eventRegistrations,
  userClubSubscriptions,
  userTagSubscriptions,
  users,
  type Club,
  type ClubAnnouncement,
  type Event,
} from "@/database/schema";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({
  dbTableRows: new Map<unknown, unknown[]>(),
  createClubAnnouncement: vi.fn(),
  createNotifications: vi.fn(),
  findClubById: vi.fn(),
  listClubOrganizersWithUsers: vi.fn(),
  dispatchEmails: vi.fn(),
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
    createClubAnnouncement: mocks.createClubAnnouncement,
    createNotifications: mocks.createNotifications,
    findClubById: mocks.findClubById,
    listClubOrganizersWithUsers: mocks.listClubOrganizersWithUsers,
  };
});

vi.mock("@/server/notifications/emailService", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/server/notifications/emailService")>();
  return {
    ...actual,
    dispatchEmails: mocks.dispatchEmails,
  };
});

import { NotificationService } from "@/server/notifications/notificationService";

const CLUB_ID = "11111111-1111-4111-8111-111111111111";
const EVENT_ID = "22222222-2222-4222-8222-222222222222";
const ORG_ID = "33333333-3333-4333-8333-333333333333";
const ADMIN_ID = "44444444-4444-4444-8444-444444444444";
const TAG_ID = "55555555-5555-4555-8555-555555555555";

const sampleClub: Pick<Club, "id" | "name" | "slug" | "contactEmail" | "createdBy"> = {
  id: CLUB_ID,
  name: "GDSC HCMUS",
  slug: "gdsc-hcmus",
  contactEmail: "lead@gdsc.hcmus.edu.vn",
  createdBy: ORG_ID,
};

const sampleEvent: Event = {
  id: EVENT_ID,
  slug: "cloud-study-jam",
  title: "Cloud Study Jam",
  description: "Hands-on Google Cloud session",
  bannerUrl: null,
  clubId: CLUB_ID,
  createdBy: ORG_ID,
  updatedBy: ORG_ID,
  deletedBy: null,
  deletionReason: null,
  capacity: 100,
  drlPoints: 5,
  drlCategory: "1.9",
  startAt: new Date("2026-12-20T09:00:00.000Z"),
  endAt: new Date("2026-12-20T11:30:00.000Z"),
  registrationDeadline: new Date("2026-12-19T17:00:00.000Z"),
  locationName: "Hall B",
  locationAddress: "227 Nguyen Van Cu",
  meetingUrl: "https://meet.google.com/abc-defg-hij",
  registrationUrl: null,
  publicationStatus: "published",
  publishedAt: new Date("2026-12-15T08:00:00.000Z"),
  cancelledAt: null,
  deletedAt: null,
  createdAt: new Date("2026-12-14T08:00:00.000Z"),
  updatedAt: new Date("2026-12-15T08:00:00.000Z"),
};

beforeEach(() => {
  vi.resetAllMocks();
  mocks.dbTableRows.clear();
  mocks.createNotifications.mockResolvedValue([]);
  mocks.findClubById.mockResolvedValue(sampleClub);
  mocks.listClubOrganizersWithUsers.mockResolvedValue([]);
  mocks.dispatchEmails.mockImplementation(async (messages: unknown[]) => ({
    recipientCount: messages.length,
    sentCount: 0,
    loggedCount: messages.length,
    failedCount: 0,
  }));
});

describe("UC 3.6.4 — Event Publication, Update & Cancellation Notifications", () => {
  it("deduplicates club members, club subscribers, and tag subscribers on event publish", async () => {
    mocks.dbTableRows.set(clubMemberships, [
      { userId: "u1", email: "Alice@hcmus.edu.vn", fullName: "Alice" },
      { userId: "u-bad", email: "invalid-email", fullName: "Bad" },
    ]);
    mocks.dbTableRows.set(userClubSubscriptions, [
      { userId: null, email: "alice@hcmus.edu.vn", fullName: "Alice Copy" },
      { userId: "u2", email: "bob@hcmus.edu.vn", fullName: "Bob" },
    ]);
    mocks.dbTableRows.set(userTagSubscriptions, [
      { userId: "u3", email: "carol@hcmus.edu.vn", fullName: "Carol" },
    ]);

    const summary = await NotificationService.notifyClubEventPublished({
      event: sampleEvent,
      club: sampleClub,
      tags: [{ id: TAG_ID, name: "Workshop" }],
    });

    expect(summary.recipientCount).toBe(3);
    expect(mocks.createNotifications).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({
          userId: "u1",
          type: "event_published",
          href: "/events/cloud-study-jam",
        }),
        expect.objectContaining({ userId: "u2", type: "event_published" }),
        expect.objectContaining({ userId: "u3", type: "event_published" }),
      ]),
    );
    expect(mocks.dispatchEmails).toHaveBeenCalledTimes(1);
    const messages = mocks.dispatchEmails.mock.calls[0][0];
    expect(messages).toHaveLength(3);
    expect(messages[0].subject).toContain("Cloud Study Jam");
    expect(messages[0].text).toContain("Workshop");
  });

  it("returns zero counts without inserting notifications or sending mail when audience is empty", async () => {
    const summary = await NotificationService.notifyClubEventPublished({
      event: sampleEvent,
      club: sampleClub,
      tags: [],
    });

    expect(summary).toEqual({
      recipientCount: 0,
      sentCount: 0,
      loggedCount: 0,
      failedCount: 0,
    });
    expect(mocks.createNotifications).not.toHaveBeenCalled();
    expect(mocks.dispatchEmails).not.toHaveBeenCalled();
  });

  it("notifies registrants & club members on schedule/venue updates (UC 3.6.2 Alt Flow 2) and subscribers on cancellation (UC 3.6.5)", async () => {
    mocks.dbTableRows.set(eventRegistrations, [
      { userId: "u1", email: "reg@hcmus.edu.vn", fullName: "Registrant" },
    ]);
    mocks.dbTableRows.set(clubMemberships, [
      { userId: "u2", email: "mem@hcmus.edu.vn", fullName: "Member" },
    ]);
    mocks.dbTableRows.set(userClubSubscriptions, [
      { userId: "u3", email: "sub@hcmus.edu.vn", fullName: "Subscriber" },
    ]);

    const updateSummary = await NotificationService.notifyClubEventUpdated({
      event: sampleEvent,
      club: sampleClub,
    });
    expect(updateSummary.recipientCount).toBe(2);
    expect(mocks.createNotifications).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({ type: "event_updated", userId: "u1" }),
        expect.objectContaining({ type: "event_updated", userId: "u2" }),
      ]),
    );

    const cancelSummary = await NotificationService.notifyClubEventCancelled({
      event: sampleEvent,
      club: sampleClub,
      reason: "Room maintenance",
    });
    expect(cancelSummary.recipientCount).toBe(3);
    const cancelEmails = mocks.dispatchEmails.mock.calls[1][0];
    expect(cancelEmails[0].text).toContain("Room maintenance");
  });
});

describe("UC16 — Admin Event Moderation & Club Governance Notifications", () => {
  it("resolves active organizers, fallback creator, and club contactEmail, deduplicates cleanly, and still sends email if bell insert fails", async () => {
    mocks.listClubOrganizersWithUsers.mockResolvedValueOnce([
      {
        clubId: CLUB_ID,
        membershipId: "m1",
        userId: ORG_ID,
        fullName: "Primary Lead",
        email: "lead@gdsc.hcmus.edu.vn",
        platformRole: "club_organizer",
        isActive: true,
      },
      {
        clubId: CLUB_ID,
        membershipId: "m2",
        userId: "inactive-org",
        fullName: "Suspended Lead",
        email: "inactive@gdsc.hcmus.edu.vn",
        platformRole: "club_organizer",
        isActive: false,
      },
    ]);
    mocks.dbTableRows.set(users, [
      {
        id: ORG_ID,
        email: "lead@gdsc.hcmus.edu.vn",
        fullName: "Primary Lead",
        isActive: true,
      },
    ]);
    mocks.createNotifications.mockRejectedValueOnce(new Error("Bell DB offline"));

    const summary = await NotificationService.notifyOrganizersOfAdminEventModeration({
      event: {
        id: null,
        title: "Off-Policy Crypto Event",
        clubId: CLUB_ID,
        createdBy: ORG_ID,
      },
      club: sampleClub,
      actor: { id: ADMIN_ID, fullName: "Platform Admin" },
      action: "removed",
      reason: "Violates campus sponsorship guidelines",
    });

    expect(summary.recipientCount).toBe(1);
    expect(mocks.dispatchEmails).toHaveBeenCalledWith([
      expect.objectContaining({
        recipientUserId: ORG_ID,
        recipientEmail: "lead@gdsc.hcmus.edu.vn",
        templateType: "admin_event_removed_uc16",
        eventId: null,
      }),
    ]);
  });

  it("dispatches club status notifications for approved, rejected, suspended, and reactivated actions", async () => {
    mocks.listClubOrganizersWithUsers.mockResolvedValue([
      {
        clubId: CLUB_ID,
        membershipId: "m1",
        userId: ORG_ID,
        fullName: "Lead",
        email: "lead@gdsc.hcmus.edu.vn",
        platformRole: "club_organizer",
        isActive: true,
      },
    ]);

    for (const action of ["approved", "rejected", "suspended", "reactivated"] as const) {
      await NotificationService.notifyOrganizersOfClubStatusChange({
        club: sampleClub,
        actor: { id: ADMIN_ID, fullName: "Admin" },
        action,
        reason: action === "rejected" || action === "suspended" ? "Policy review" : null,
      });
    }

    expect(mocks.createNotifications).toHaveBeenNthCalledWith(
      1,
      expect.arrayContaining([
        expect.objectContaining({
          type: "club_approved",
          href: `/organizer/clubs/${CLUB_ID}`,
        }),
      ]),
    );
    expect(mocks.createNotifications).toHaveBeenNthCalledWith(
      2,
      expect.arrayContaining([
        expect.objectContaining({
          type: "club_rejected",
          href: "/organizer?section=clubs",
        }),
      ]),
    );
    expect(mocks.createNotifications).toHaveBeenNthCalledWith(
      3,
      expect.arrayContaining([expect.objectContaining({ type: "club_suspended" })]),
    );
    expect(mocks.createNotifications).toHaveBeenNthCalledWith(
      4,
      expect.arrayContaining([expect.objectContaining({ type: "club_reactivated" })]),
    );
  });

  it("notifies student added to club and persists manual club announcement metrics", async () => {
    await NotificationService.notifyStudentAddedToClub({
      club: sampleClub,
      student: { id: "stu-1", email: "stu@hcmus.edu.vn", fullName: "Student One" },
      addedBy: { fullName: "Lead" },
      memberTitle: "Core Member",
    });

    expect(mocks.createNotifications).toHaveBeenCalledWith([
      expect.objectContaining({
        userId: "stu-1",
        type: "club_member_added",
        body: expect.stringContaining("Core Member"),
      }),
    ]);

    mocks.dbTableRows.set(clubMemberships, [
      { userId: "u1", email: "m1@hcmus.edu.vn", fullName: "Member One" },
    ]);
    mocks.dbTableRows.set(userClubSubscriptions, [
      { userId: "u2", email: "s1@hcmus.edu.vn", fullName: "Sub One" },
    ]);
    mocks.dbTableRows.set(eventRegistrations, [
      { userId: "u1", email: "m1@hcmus.edu.vn", fullName: "Member One" },
    ]);

    const announcementRow: ClubAnnouncement = {
      id: "ann-1",
      clubId: CLUB_ID,
      eventId: EVENT_ID,
      senderId: ORG_ID,
      senderNameSnapshot: "Lead",
      subject: "Location Change",
      message: "See you at Hall B!",
      audience: ["members", "subscribers", "registrants"],
      recipientCount: 2,
      emailsSent: 0,
      emailsLogged: 2,
      emailsFailed: 0,
      createdAt: new Date(),
    };
    mocks.createClubAnnouncement.mockResolvedValueOnce(announcementRow);

    const res = await NotificationService.sendManualClubNotification({
      actor: { id: ORG_ID, fullName: "Lead" },
      club: sampleClub,
      event: sampleEvent,
      audiences: ["members", "subscribers", "registrants"],
      subject: "Location Change",
      message: "See you at Hall B!",
    });

    expect(res.emailDelivery.recipientCount).toBe(2);
    expect(mocks.createClubAnnouncement).toHaveBeenCalledWith(
      expect.objectContaining({
        recipientCount: 2,
        emailsLogged: 2,
        eventId: EVENT_ID,
      }),
    );
  });
});
