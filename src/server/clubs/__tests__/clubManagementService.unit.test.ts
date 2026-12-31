import { beforeEach, describe, expect, it, vi } from "vitest";
import { clubAuditLogs, clubMemberships, clubs, events, users, type Club, type ClubAnnouncement, type ClubMembership, type User } from "@/database/schema";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({
  dbTableRows: new Map<unknown, unknown[]>(),
  countMembersByClubIds: vi.fn(),
  countOrganizersByClubIds: vi.fn(),
  countSubscribersByClubIds: vi.fn(),
  countClubsByStatus: vi.fn(),
  createClub: vi.fn(),
  createClubAuditLog: vi.fn(),
  createClubMembership: vi.fn(),
  findClubById: vi.fn(),
  findClubBySlug: vi.fn(),
  findClubMembership: vi.fn(),
  findClubMembershipById: vi.fn(),
  findEventById: vi.fn(),
  findUserById: vi.fn(),
  hardDeleteClubMembership: vi.fn(),
  listClubAnnouncements: vi.fn(),
  listClubAuditLogs: vi.fn(),
  listClubMembersWithUsers: vi.fn(),
  listClubMemberships: vi.fn(),
  listClubOrganizersWithUsers: vi.fn(),
  listClubs: vi.fn(),
  softDeleteClub: vi.fn(),
  suspendClub: vi.fn(),
  updateClub: vi.fn(),
  updateClubMembership: vi.fn(),
  updateUserAuthorization: vi.fn(),
  verifyClub: vi.fn(),
  notifyOrganizersOfClubStatusChange: vi.fn(),
  notifyStudentAddedToClub: vi.fn(),
  resolveManualClubAudience: vi.fn(),
  sendManualClubNotification: vi.fn(),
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
    countMembersByClubIds: mocks.countMembersByClubIds,
    countOrganizersByClubIds: mocks.countOrganizersByClubIds,
    countSubscribersByClubIds: mocks.countSubscribersByClubIds,
    countClubsByStatus: mocks.countClubsByStatus,
    createClub: mocks.createClub,
    createClubAuditLog: mocks.createClubAuditLog,
    createClubMembership: mocks.createClubMembership,
    findClubById: mocks.findClubById,
    findClubBySlug: mocks.findClubBySlug,
    findClubMembership: mocks.findClubMembership,
    findClubMembershipById: mocks.findClubMembershipById,
    findEventById: mocks.findEventById,
    findUserById: mocks.findUserById,
    hardDeleteClubMembership: mocks.hardDeleteClubMembership,
    listClubAnnouncements: mocks.listClubAnnouncements,
    listClubAuditLogs: mocks.listClubAuditLogs,
    listClubMembersWithUsers: mocks.listClubMembersWithUsers,
    listClubMemberships: mocks.listClubMemberships,
    listClubOrganizersWithUsers: mocks.listClubOrganizersWithUsers,
    listClubs: mocks.listClubs,
    softDeleteClub: mocks.softDeleteClub,
    suspendClub: mocks.suspendClub,
    updateClub: mocks.updateClub,
    updateClubMembership: mocks.updateClubMembership,
    updateUserAuthorization: mocks.updateUserAuthorization,
    verifyClub: mocks.verifyClub,
  };
});

vi.mock("@/server/notifications/notificationService", () => ({
  NotificationService: {
    notifyOrganizersOfClubStatusChange: mocks.notifyOrganizersOfClubStatusChange,
    notifyStudentAddedToClub: mocks.notifyStudentAddedToClub,
    resolveManualClubAudience: mocks.resolveManualClubAudience,
    sendManualClubNotification: mocks.sendManualClubNotification,
  },
}));

import {
  ClubConflictError,
  ClubManagementService,
  ClubNotFoundError,
  ClubPermissionError,
  ClubStateError,
  ClubValidationError,
} from "@/server/clubs/clubManagementService";

const ADMIN_ID = "11111111-1111-4111-8111-111111111111";
const ORG_ID = "22222222-2222-4222-8222-222222222222";
const STUDENT_ID = "33333333-3333-4333-8333-333333333333";
const CLUB_ID = "44444444-4444-4444-8444-444444444444";
const OTHER_CLUB_ID = "55555555-5555-4555-8555-555555555555";
const MEMBERSHIP_ID = "66666666-6666-4666-8666-666666666666";
const EVENT_ID = "77777777-7777-4777-8777-777777777777";
const ANNOUNCEMENT_ID = "88888888-8888-4888-8888-888888888888";

const adminActor = {
  id: ADMIN_ID,
  email: "admin@hcmus.edu.vn",
  fullName: "Platform Admin",
  role: "platform_admin" as const,
};

const organizerActor = {
  id: ORG_ID,
  email: "organizer@hcmus.edu.vn",
  fullName: "Club Lead",
  role: "club_organizer" as const,
};

function makeUser(overrides: Partial<User> = {}): User {
  const now = new Date("2026-12-01T00:00:00.000Z");
  return {
    id: STUDENT_ID,
    email: "student@hcmus.edu.vn",
    passwordHash: null,
    fullName: "Nguyen Van A",
    avatarUrl: null,
    auth0Subject: null,
    studentId: "22120001",
    faculty: "FIT",
    profileAvatar: null,
    role: "student",
    emailVerifiedAt: now,
    lastLoginAt: now,
    digestFrequency: "daily",
    digestDrlOnly: false,
    isActive: true,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function makeClub(overrides: Partial<Club> = {}): Club {
  const now = new Date("2026-12-01T00:00:00.000Z");
  return {
    id: CLUB_ID,
    name: "AI Innovation Club",
    slug: "ai-innovation-club",
    category: "Technology",
    description: "Campus AI builder club",
    logoUrl: null,
    websiteUrl: "https://ai.hcmus.edu.vn",
    contactEmail: "ai@hcmus.edu.vn",
    feedSource: null,
    status: "verified",
    verifiedBy: ADMIN_ID,
    verifiedAt: now,
    statusReason: null,
    suspendedBy: null,
    suspendedAt: null,
    createdBy: ORG_ID,
    deletedAt: null,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function makeMembership(overrides: Partial<ClubMembership> = {}): ClubMembership {
  const now = new Date("2026-12-02T00:00:00.000Z");
  return {
    id: MEMBERSHIP_ID,
    clubId: CLUB_ID,
    userId: ORG_ID,
    clubRole: "organizer",
    memberTitle: null,
    notes: null,
    grantedBy: ADMIN_ID,
    grantedAt: now,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

const deliverySummary = {
  recipientCount: 1,
  sentCount: 0,
  loggedCount: 1,
  failedCount: 0,
};

beforeEach(() => {
  vi.resetAllMocks();
  mocks.dbTableRows.clear();

  mocks.countMembersByClubIds.mockResolvedValue(new Map([[CLUB_ID, 2]]));
  mocks.countOrganizersByClubIds.mockResolvedValue(new Map([[CLUB_ID, 1]]));
  mocks.countSubscribersByClubIds.mockResolvedValue(new Map([[CLUB_ID, 5]]));
  mocks.countClubsByStatus.mockResolvedValue({
    pending: 1,
    verified: 2,
    suspended: 0,
    total: 3,
  });
  mocks.listClubOrganizersWithUsers.mockResolvedValue([
    {
      clubId: CLUB_ID,
      membershipId: MEMBERSHIP_ID,
      userId: ORG_ID,
      fullName: organizerActor.fullName,
      email: organizerActor.email,
      platformRole: "club_organizer",
      isActive: true,
    },
  ]);
  mocks.createClubAuditLog.mockResolvedValue({});
  mocks.notifyOrganizersOfClubStatusChange.mockResolvedValue(deliverySummary);
  mocks.notifyStudentAddedToClub.mockResolvedValue(deliverySummary);
});

describe("Admin Club Creation & Updates", () => {
  it("creates a verified club with colliding slug fallback and promotes a student organizer when enabled", async () => {
    const club = makeClub({ name: "AI Club", slug: "ai-club-2", status: "verified" });
    mocks.findClubBySlug
      .mockResolvedValueOnce(makeClub({ id: OTHER_CLUB_ID, slug: "ai-club" }))
      .mockResolvedValueOnce(null);
    mocks.createClub.mockResolvedValueOnce(club);
    mocks.findUserById.mockResolvedValueOnce(makeUser({ id: STUDENT_ID, role: "student" }));
    mocks.updateUserAuthorization.mockResolvedValueOnce({ ok: true });
    mocks.createClubMembership.mockResolvedValueOnce(
      makeMembership({ userId: STUDENT_ID, clubRole: "organizer" }),
    );
    mocks.findClubById.mockResolvedValueOnce(club);

    const created = await ClubManagementService.createClubAsAdmin(adminActor, {
      name: "AI Club",
      initialStatus: "verified",
      organizerIds: [STUDENT_ID],
      elevateStudentsToOrganizer: true,
    });

    expect(created.slug).toBe("ai-club-2");
    expect(mocks.updateUserAuthorization).toHaveBeenCalledWith(
      expect.objectContaining({
        targetUserId: STUDENT_ID,
        role: "club_organizer",
      }),
    );
    expect(mocks.createClubMembership).toHaveBeenCalledWith(
      expect.objectContaining({
        clubId: CLUB_ID,
        userId: STUDENT_ID,
        clubRole: "organizer",
      }),
    );
    expect(mocks.createClubAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({ action: "created", clubId: CLUB_ID }),
    );
  });

  it("rejects assigning a student without elevation or an inactive user as organizer", async () => {
    mocks.findClubBySlug.mockResolvedValue(null);
    mocks.createClub.mockResolvedValue(makeClub());

    mocks.findUserById.mockResolvedValueOnce(makeUser({ role: "student", isActive: true }));
    await expect(
      ClubManagementService.createClubAsAdmin(adminActor, {
        name: "Robotics Club",
        organizerIds: [STUDENT_ID],
        elevateStudentsToOrganizer: false,
      }),
    ).rejects.toMatchObject({
      constructor: ClubStateError,
      code: "USER_NOT_ORGANIZER",
    });

    mocks.findUserById.mockResolvedValueOnce(makeUser({ isActive: false }));
    await expect(
      ClubManagementService.createClubAsAdmin(adminActor, {
        name: "Robotics Club 2",
        organizerIds: [STUDENT_ID],
      }),
    ).rejects.toMatchObject({
      constructor: ClubStateError,
      code: "USER_SUSPENDED",
    });
  });

  it("rejects slug conflict when updating an existing club", async () => {
    mocks.findClubById.mockResolvedValueOnce(makeClub());
    mocks.findClubBySlug.mockResolvedValueOnce(
      makeClub({ id: OTHER_CLUB_ID, slug: "taken-slug" }),
    );

    await expect(
      ClubManagementService.updateClubAsAdmin(adminActor, CLUB_ID, {
        name: "AI Innovation Club",
        slug: "taken-slug",
      }),
    ).rejects.toBeInstanceOf(ClubValidationError);
  });
});

describe("Club directory and announcement history", () => {
  it("returns admin status counts alongside the filtered club page and hydrated organizer details", async () => {
    mocks.listClubs.mockResolvedValue({ items: [makeClub({ status: "verified" })], total: 9, page: 2, limit: 5, totalPages: 2 });
    const result = await ClubManagementService.listAdminClubs({
      search: "  workshop  ", status: "verified", category: "Academic", page: 2, limit: 5,
    });
    expect(result.meta).toEqual({
      total: 9, page: 2, limit: 5, totalPages: 2, counts: { pending: 1, verified: 2, suspended: 0, total: 3 },
    });
    expect(result.data[0]).toMatchObject({
      id: CLUB_ID, status: "verified", memberCount: 2, organizerCount: 1, subscriberCount: 5,
      organizers: [expect.objectContaining({ userId: ORG_ID })],
    });
    expect(mocks.listClubs).toHaveBeenCalledWith(expect.objectContaining({
      search: "workshop", status: "verified", category: "Academic", includeDeleted: false,
    }));
  });

  it("sorts assigned clubs and returns only suspension and rejection notices in the organizer directory", async () => {
    const assigned = makeClub({ status: "verified", name: "Zeta Engineering" });
    const other = makeClub({ id: OTHER_CLUB_ID, status: "suspended", name: "Alpha Computing" });
    const createdAt = new Date("2026-12-01T00:00:00Z");
    const moderation = { clubId: assigned.id, clubNameSnapshot: assigned.name, actorId: adminActor.id, actorRole: adminActor.role,
      actorNameSnapshot: adminActor.fullName, actorEmailSnapshot: adminActor.email, createdAt };
    mocks.listClubMemberships.mockResolvedValue({ items: [makeMembership({ clubId: assigned.id }), makeMembership({ clubId: other.id })] });
    mocks.dbTableRows.set(clubs, [assigned, other]);
    mocks.dbTableRows.set(clubAuditLogs, [
      { ...moderation, id: "approved", action: "approved" },
      { ...moderation, id: "suspended", action: "suspended", reason: "Awaiting verification" },
      { ...moderation, id: "rejected", action: "rejected", reason: "Incomplete proposal" },
    ]);
    const result = await ClubManagementService.listOrganizerClubs(organizerActor);
    expect(result.data.map((item) => item.name)).toEqual(["Alpha Computing", "Zeta Engineering"]);
    expect(result.notices.map((item) => [item.action, item.reason, item.createdAt])).toEqual([
      ["suspended", "Awaiting verification", createdAt.toISOString()],
      ["rejected", "Incomplete proposal", createdAt.toISOString()],
    ]);
    expect(mocks.listClubMemberships).toHaveBeenCalledWith({ userId: ORG_ID, clubRole: "organizer", limit: 100 });
  });

  it("updates verified club profile fields and audits the edit", async () => {
    const current = makeClub({ status: "verified" });
    const updated = { ...current, description: "New student workshops", websiteUrl: "https://example.test/calendar" };
    mocks.findClubById.mockResolvedValueOnce(current).mockResolvedValueOnce(updated);
    mocks.findClubMembership.mockResolvedValue(makeMembership({ clubRole: "organizer" }));
    mocks.updateClub.mockResolvedValue(updated);
    const result = await ClubManagementService.updateClubProfileAsOrganizer(organizerActor, CLUB_ID, {
      description: "  New student workshops  ", websiteUrl: updated.websiteUrl,
    });
    expect(result).toMatchObject({ id: CLUB_ID, description: updated.description, websiteUrl: updated.websiteUrl });
    expect(mocks.updateClub).toHaveBeenCalledWith(CLUB_ID, expect.objectContaining({
      name: current.name, description: updated.description, websiteUrl: updated.websiteUrl,
    }));
    expect(mocks.createClubAuditLog).toHaveBeenCalledWith(expect.objectContaining({
      clubId: CLUB_ID, actorId: ORG_ID, action: "updated",
    }));
  });

  it("resolves event titles and delivery totals in the organizer announcement history", async () => {
    mocks.findClubById.mockResolvedValue(makeClub());
    mocks.findClubMembership.mockResolvedValue(makeMembership({ clubRole: "organizer" }));
    mocks.dbTableRows.set(events, [{ id: EVENT_ID, title: "Robotics workshop" }]);
    const sent: ClubAnnouncement = {
      id: ANNOUNCEMENT_ID, clubId: CLUB_ID, eventId: EVENT_ID, senderId: ORG_ID, senderNameSnapshot: organizerActor.fullName,
      subject: "Venue update", message: "The venue changed.", audience: ["members"], recipientCount: 3,
      emailsSent: 2, emailsLogged: 0, emailsFailed: 1, createdAt: new Date("2026-12-12T10:00:00Z"),
    };
    mocks.listClubAnnouncements.mockResolvedValue({ items: [sent, { ...sent, id: "general", eventId: null }], total: 4, page: 2, limit: 2, totalPages: 2 });
    const result = await ClubManagementService.listClubNotificationHistory(organizerActor, CLUB_ID, { page: 2, limit: 2 });
    expect(result.meta).toEqual({ total: 4, page: 2, limit: 2, totalPages: 2 });
    expect(result.data).toMatchObject([
      { id: ANNOUNCEMENT_ID, eventTitle: "Robotics workshop", emailsSent: 2, emailsFailed: 1, createdAt: sent.createdAt.toISOString() },
      { id: "general", eventTitle: null },
    ]);
  });
});

describe("Admin Club Moderation Transitions (approve / reject / suspend / reactivate)", () => {
  it("approves pending club, rejects invalid transitions, and notifies organizers", async () => {
    const pending = makeClub({ status: "pending", verifiedAt: null, verifiedBy: null });
    const verified = makeClub({ status: "verified" });

    mocks.findClubById
      .mockResolvedValueOnce(pending)
      .mockResolvedValueOnce(verified);
    mocks.verifyClub.mockResolvedValueOnce(verified);

    const res = await ClubManagementService.moderateClubStatus(adminActor, CLUB_ID, {
      action: "approve",
    });
    expect(res.club?.status).toBe("verified");
    expect(mocks.notifyOrganizersOfClubStatusChange).toHaveBeenCalledWith(
      expect.objectContaining({ action: "approved" }),
    );
    expect(mocks.createClubAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({ action: "approved" }),
    );

    mocks.findClubById.mockResolvedValueOnce(verified);
    await expect(
      ClubManagementService.moderateClubStatus(adminActor, CLUB_ID, {
        action: "approve",
      }),
    ).rejects.toMatchObject({
      constructor: ClubStateError,
      code: "INVALID_CLUB_TRANSITION",
    });
  });

  it("requires a mandatory reason to reject a pending proposal and soft-deletes it", async () => {
    const pending = makeClub({ status: "pending", verifiedAt: null });
    mocks.findClubById.mockResolvedValueOnce(pending);

    await expect(
      ClubManagementService.moderateClubStatus(adminActor, CLUB_ID, {
        action: "reject",
        reason: "   ",
      }),
    ).rejects.toBeInstanceOf(ClubValidationError);

    mocks.findClubById.mockResolvedValueOnce(pending);
    mocks.updateClub.mockResolvedValueOnce(pending);
    mocks.softDeleteClub.mockResolvedValueOnce(pending);

    const rejected = await ClubManagementService.moderateClubStatus(
      adminActor,
      CLUB_ID,
      { action: "reject", reason: "Insufficient documentation" },
    );

    expect(rejected.club).toBeNull();
    expect(rejected.emailDelivery).toEqual(deliverySummary);
    expect(mocks.softDeleteClub).toHaveBeenCalledWith(CLUB_ID);
    expect(mocks.notifyOrganizersOfClubStatusChange).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "rejected",
        reason: "Insufficient documentation",
      }),
    );
  });

  it("requires a mandatory reason to suspend a verified club and allows reactivation from suspended", async () => {
    const verified = makeClub({ status: "verified" });
    const suspended = makeClub({
      status: "suspended",
      statusReason: "Inactive governance",
      suspendedBy: ADMIN_ID,
      suspendedAt: new Date(),
    });

    mocks.findClubById.mockResolvedValueOnce(verified);
    await expect(
      ClubManagementService.moderateClubStatus(adminActor, CLUB_ID, {
        action: "suspend",
        reason: "",
      }),
    ).rejects.toBeInstanceOf(ClubValidationError);

    mocks.findClubById
      .mockResolvedValueOnce(verified)
      .mockResolvedValueOnce(suspended);
    mocks.suspendClub.mockResolvedValueOnce(suspended);

    const suspendedRes = await ClubManagementService.moderateClubStatus(
      adminActor,
      CLUB_ID,
      { action: "suspend", reason: "Inactive governance" },
    );
    expect(suspendedRes.club?.status).toBe("suspended");
    expect(mocks.createClubAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({ action: "suspended", reason: "Inactive governance" }),
    );

    mocks.findClubById
      .mockResolvedValueOnce(suspended)
      .mockResolvedValueOnce(verified);
    mocks.verifyClub.mockResolvedValueOnce(verified);

    const reactivatedRes = await ClubManagementService.moderateClubStatus(
      adminActor,
      CLUB_ID,
      { action: "reactivate", reason: "Board renewed" },
    );
    expect(reactivatedRes.club?.status).toBe("verified");
    expect(mocks.createClubAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({ action: "reactivated", reason: "Board renewed" }),
    );
  });
});

describe("Admin Organizer Assignment", () => {
  it("upgrades an existing member to organizer, blocks duplicates, and removes organizers", async () => {
    const club = makeClub();
    mocks.findClubById.mockResolvedValue(club);
    mocks.findUserById.mockResolvedValue(makeUser({ id: STUDENT_ID, role: "club_organizer" }));
    mocks.findClubMembership.mockResolvedValueOnce(
      makeMembership({ id: MEMBERSHIP_ID, userId: STUDENT_ID, clubRole: "member" }),
    );
    mocks.updateClubMembership.mockResolvedValueOnce(undefined);

    await ClubManagementService.assignClubOrganizer(adminActor, CLUB_ID, {
      userId: STUDENT_ID,
    });
    expect(mocks.updateClubMembership).toHaveBeenCalledWith(
      MEMBERSHIP_ID,
      expect.objectContaining({ clubRole: "organizer" }),
    );
    expect(mocks.createClubAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({ action: "organizer_assigned", targetUserId: STUDENT_ID }),
    );

    mocks.findClubMembership.mockResolvedValueOnce(
      makeMembership({ userId: STUDENT_ID, clubRole: "organizer" }),
    );
    await expect(
      ClubManagementService.assignClubOrganizer(adminActor, CLUB_ID, {
        userId: STUDENT_ID,
      }),
    ).rejects.toMatchObject({
      constructor: ClubConflictError,
      code: "ALREADY_ORGANIZER",
    });

    mocks.findClubMembership.mockResolvedValueOnce(
      makeMembership({ id: MEMBERSHIP_ID, userId: STUDENT_ID, clubRole: "organizer" }),
    );
    mocks.hardDeleteClubMembership.mockResolvedValueOnce(undefined);
    await ClubManagementService.removeClubOrganizer(adminActor, CLUB_ID, STUDENT_ID);
    expect(mocks.hardDeleteClubMembership).toHaveBeenCalledWith(MEMBERSHIP_ID);
    expect(mocks.createClubAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({ action: "organizer_removed" }),
    );
  });
});

describe("Organizer Club Proposal, Student Roster & Notifications", () => {
  it("proposes a pending club and blocks organizer profile edits when suspended or unauthorized", async () => {
    const pendingClub = makeClub({ status: "pending", verifiedBy: null, verifiedAt: null });
    mocks.findClubBySlug.mockResolvedValueOnce(null);
    mocks.createClub.mockResolvedValueOnce(pendingClub);
    mocks.createClubMembership.mockResolvedValueOnce(makeMembership());
    mocks.findClubById.mockResolvedValueOnce(pendingClub);
    mocks.findClubMembership.mockResolvedValueOnce(makeMembership({ clubRole: "organizer" }));

    const proposed = await ClubManagementService.proposeClubAsOrganizer(organizerActor, {
      name: "AI Innovation Club",
    });
    expect(proposed.status).toBe("pending");
    expect(mocks.createClubAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({ action: "proposed" }),
    );

    mocks.findClubById.mockResolvedValueOnce(pendingClub);
    mocks.findClubMembership.mockResolvedValueOnce(null);
    await expect(
      ClubManagementService.updateClubProfileAsOrganizer(organizerActor, CLUB_ID, {
        name: "AI Club",
      }),
    ).rejects.toBeInstanceOf(ClubPermissionError);

    mocks.findClubById.mockResolvedValueOnce(makeClub({ status: "suspended" }));
    mocks.findClubMembership.mockResolvedValueOnce(makeMembership({ clubRole: "organizer" }));
    await expect(
      ClubManagementService.updateClubProfileAsOrganizer(organizerActor, CLUB_ID, {
        name: "AI Club",
      }),
    ).rejects.toMatchObject({
      constructor: ClubStateError,
      code: "CLUB_SUSPENDED",
    });
  });

  it("adds, updates, searches, exports CSV, and removes student club members", async () => {
    const club = makeClub({ status: "verified" });
    const student = makeUser();
    const memberMembership = makeMembership({
      id: MEMBERSHIP_ID,
      userId: STUDENT_ID,
      clubRole: "member",
      memberTitle: "Media Lead",
      notes: "Active spring term",
    });

    mocks.findClubById.mockResolvedValue(club);
    mocks.findClubMembership
      .mockResolvedValueOnce(makeMembership({ userId: ORG_ID, clubRole: "organizer" }))
      .mockResolvedValueOnce(null);
    mocks.findUserById.mockResolvedValue(student);
    mocks.createClubMembership.mockResolvedValueOnce(memberMembership);
    mocks.listClubMembersWithUsers.mockResolvedValueOnce({
      items: [
        {
          membershipId: MEMBERSHIP_ID,
          clubId: CLUB_ID,
          userId: STUDENT_ID,
          clubRole: "member",
          memberTitle: "Media Lead",
          notes: "Active spring term",
          grantedAt: memberMembership.grantedAt,
          fullName: student.fullName,
          email: student.email,
          studentId: student.studentId,
          faculty: student.faculty,
          platformRole: student.role,
          isActive: true,
        },
      ],
      total: 1,
      page: 1,
      limit: 5,
      totalPages: 1,
    });

    const added = await ClubManagementService.addClubMember(organizerActor, CLUB_ID, {
      userId: STUDENT_ID,
      memberTitle: "Media Lead",
      notes: "Active spring term",
    });
    expect(added.clubRole).toBe("member");
    expect(added.memberTitle).toBe("Media Lead");
    expect(mocks.notifyStudentAddedToClub).toHaveBeenCalledWith(
      expect.objectContaining({
        club,
        student: { id: STUDENT_ID, email: student.email, fullName: student.fullName },
        memberTitle: "Media Lead",
      }),
    );

    // Duplicate member rejected
    mocks.findClubMembership
      .mockResolvedValueOnce(makeMembership({ userId: ORG_ID, clubRole: "organizer" }))
      .mockResolvedValueOnce(memberMembership);
    await expect(
      ClubManagementService.addClubMember(organizerActor, CLUB_ID, { userId: STUDENT_ID }),
    ).rejects.toMatchObject({
      constructor: ClubConflictError,
      code: "ALREADY_MEMBER",
    });

    // Organizers cannot be removed or modified via member endpoint
    mocks.findClubMembership.mockResolvedValue(
      makeMembership({ userId: ORG_ID, clubRole: "organizer" }),
    );
    mocks.findClubMembershipById.mockResolvedValueOnce(
      makeMembership({ id: MEMBERSHIP_ID, userId: ORG_ID, clubRole: "organizer" }),
    );
    await expect(
      ClubManagementService.removeClubMember(organizerActor, CLUB_ID, MEMBERSHIP_ID),
    ).rejects.toBeInstanceOf(ClubPermissionError);

    // Removing student member succeeds
    mocks.findClubMembershipById.mockResolvedValueOnce(memberMembership);
    mocks.hardDeleteClubMembership.mockResolvedValueOnce(undefined);
    await ClubManagementService.removeClubMember(organizerActor, CLUB_ID, MEMBERSHIP_ID);
    expect(mocks.createClubAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({ action: "member_removed", targetUserId: STUDENT_ID }),
    );

    // Search candidates + CSV export
    mocks.dbTableRows.set(users, [
      {
        id: STUDENT_ID,
        fullName: student.fullName,
        email: student.email,
        studentId: student.studentId,
        faculty: student.faculty,
        role: "student",
      },
    ]);
    mocks.dbTableRows.set(clubMemberships, [{ userId: STUDENT_ID, clubRole: "member" }]);

    const emptySearch = await ClubManagementService.searchStudentCandidates(
      organizerActor,
      CLUB_ID,
      "   ",
    );
    expect(emptySearch).toEqual([]);

    const candidates = await ClubManagementService.searchStudentCandidates(
      organizerActor,
      CLUB_ID,
      "student",
    );
    expect(candidates[0].existingClubRole).toBe("member");

    mocks.listClubMembersWithUsers.mockResolvedValueOnce({
      items: [
        {
          membershipId: MEMBERSHIP_ID,
          clubId: CLUB_ID,
          userId: STUDENT_ID,
          clubRole: "member",
          memberTitle: "=HACK()",
          notes: null,
          grantedAt: new Date("2026-12-10T04:00:00.000Z"),
          fullName: student.fullName,
          email: student.email,
          studentId: student.studentId,
          faculty: student.faculty,
          platformRole: "student",
          isActive: true,
        },
      ],
      total: 1,
      page: 1,
      limit: 100,
      totalPages: 1,
    });
    const csv = await ClubManagementService.exportClubRosterCsv(organizerActor, CLUB_ID);
    expect(csv.filename).toBe("roster-ai-innovation-club.csv");
    expect(csv.csv).toContain("'=HACK()");
  });

  it("blocks notifications from unverified/suspended clubs, validates event ownership, and sends club notifications", async () => {
    mocks.findClubMembership.mockResolvedValue(
      makeMembership({ userId: ORG_ID, clubRole: "organizer" }),
    );

    mocks.findClubById.mockResolvedValueOnce(makeClub({ status: "suspended" }));
    await expect(
      ClubManagementService.sendClubNotification(organizerActor, CLUB_ID, {
        subject: "Update",
        message: "Body",
        audiences: ["members"],
      }),
    ).rejects.toMatchObject({
      constructor: ClubStateError,
      code: "CLUB_NOT_VERIFIED",
    });

    const verified = makeClub({ status: "verified" });
    mocks.findClubById.mockResolvedValue(verified);
    mocks.findEventById.mockResolvedValueOnce({
      id: EVENT_ID,
      clubId: OTHER_CLUB_ID,
      title: "Foreign Event",
    });

    await expect(
      ClubManagementService.sendClubNotification(organizerActor, CLUB_ID, {
        subject: "Update",
        message: "Moved to Hall C",
        audiences: ["registrants"],
        eventId: EVENT_ID,
      }),
    ).rejects.toBeInstanceOf(ClubValidationError);

    mocks.findEventById.mockResolvedValueOnce({
      id: EVENT_ID,
      clubId: CLUB_ID,
      title: "AI Workshop",
      slug: "ai-workshop",
    });
    const announcementRow: ClubAnnouncement = {
      id: ANNOUNCEMENT_ID,
      clubId: CLUB_ID,
      eventId: EVENT_ID,
      senderId: ORG_ID,
      senderNameSnapshot: organizerActor.fullName,
      subject: "Room Change",
      message: "Workshop moved to Hall I.",
      audience: ["members", "registrants"],
      recipientCount: 3,
      emailsSent: 0,
      emailsLogged: 3,
      emailsFailed: 0,
      createdAt: new Date("2026-12-12T10:00:00.000Z"),
    };
    mocks.sendManualClubNotification.mockResolvedValueOnce({
      announcement: announcementRow,
      emailDelivery: {
        recipientCount: 3,
        sentCount: 0,
        loggedCount: 3,
        failedCount: 0,
      },
    });

    const sent = await ClubManagementService.sendClubNotification(organizerActor, CLUB_ID, {
      subject: "Room Change",
      message: "Workshop moved to Hall I.",
      audiences: ["members", "registrants"],
      eventId: EVENT_ID,
    });

    expect(sent.announcement.eventTitle).toBe("AI Workshop");
    expect(sent.emailDelivery.recipientCount).toBe(3);

    mocks.dbTableRows.set(events, [{ id: EVENT_ID, title: "AI Workshop" }]);
    mocks.listClubAnnouncements.mockResolvedValueOnce({
      items: [announcementRow],
      total: 1,
      page: 1,
      limit: 15,
      totalPages: 1,
    });
    const history = await ClubManagementService.listClubNotificationHistory(
      organizerActor,
      CLUB_ID,
    );
    expect(history.data[0].eventTitle).toBe("AI Workshop");

    mocks.findClubById.mockRejectedValueOnce(new ClubNotFoundError());
    await expect(
      ClubManagementService.getOrganizerClubDetail(organizerActor, CLUB_ID),
    ).rejects.toBeInstanceOf(ClubNotFoundError);
  });
});
