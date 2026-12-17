import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("server-only", () => ({}));

import { GET as listAdminClubsRoute, POST as createAdminClubRoute } from "@/app/api/admin/clubs/route";
import { PATCH as patchAdminClubRoute } from "@/app/api/admin/clubs/[id]/route";
import { POST as assignOrganizerRoute } from "@/app/api/admin/clubs/[id]/organizers/route";
import { GET as listClubAuditLogsRoute } from "@/app/api/admin/club-audit-logs/route";
import { GET as listEventAuditLogsRoute } from "@/app/api/admin/event-audit-logs/route";

const mocks = vi.hoisted(() => ({
  getAuthContext: vi.fn(),
  listAdminClubs: vi.fn(),
  createClubAsAdmin: vi.fn(),
  moderateClubStatus: vi.fn(),
  updateClubAsAdmin: vi.fn(),
  assignClubOrganizer: vi.fn(),
  listAdminClubAuditLogs: vi.fn(),
  listEventAuditLogs: vi.fn(),
}));

vi.mock("@/lib/current-user", () => ({
  getAuthContext: mocks.getAuthContext,
}));

vi.mock("@/database", () => ({
  listEventAuditLogs: mocks.listEventAuditLogs,
}));

vi.mock("@/server/clubs/clubManagementService", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/server/clubs/clubManagementService")>();
  return {
    ...actual,
    ClubManagementService: {
      ...actual.ClubManagementService,
      listAdminClubs: mocks.listAdminClubs,
      createClubAsAdmin: mocks.createClubAsAdmin,
      moderateClubStatus: mocks.moderateClubStatus,
      updateClubAsAdmin: mocks.updateClubAsAdmin,
      assignClubOrganizer: mocks.assignClubOrganizer,
      listAdminClubAuditLogs: mocks.listAdminClubAuditLogs,
    },
  };
});

const clubId = "6bfa812d-9ca0-4bd8-8cb5-55add47c9178";
const userId = "91b4972b-acef-4c19-b713-340c729bfb83";

function asAdmin() {
  mocks.getAuthContext.mockResolvedValue({
    status: "active",
    role: "platform_admin",
    user: {
      id: "adm-1",
      email: "admin@fomous.local",
      fullName: "Platform Admin",
      role: "platform_admin",
      active: true,
    },
    identity: { sub: "auth0|admin" },
    sessionCreatedAt: 1700000000,
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.getAuthContext.mockResolvedValue({ status: "guest", role: "guest" });
});

describe("Admin Club Governance API routes", () => {
  it("enforces platform_admin RBAC on admin club routes", async () => {
    const guestRes = await listAdminClubsRoute(
      new NextRequest("http://localhost/api/admin/clubs"),
    );
    expect(guestRes.status).toBe(401);

    mocks.getAuthContext.mockResolvedValueOnce({
      status: "active",
      role: "club_organizer",
      user: { id: "org-1", role: "club_organizer" },
    });
    const orgRes = await listAdminClubsRoute(
      new NextRequest("http://localhost/api/admin/clubs"),
    );
    expect(orgRes.status).toBe(403);
  });

  it("creates a club and moderates pending/verified/suspended transitions", async () => {
    asAdmin();
    mocks.createClubAsAdmin.mockResolvedValueOnce({
      id: clubId,
      name: "AI Club",
      status: "verified",
    });

    const createRes = await createAdminClubRoute(
      new NextRequest("http://localhost/api/admin/clubs", {
        method: "POST",
        body: JSON.stringify({ name: "AI Club", initialStatus: "verified" }),
      }),
    );
    expect(createRes.status).toBe(201);

    const { ClubValidationError } = await import(
      "@/server/clubs/clubManagementService"
    );
    mocks.moderateClubStatus.mockRejectedValueOnce(
      new ClubValidationError("Suspension reason required.", {
        reason: "A moderation reason is required.",
      }),
    );
    const suspendBad = await patchAdminClubRoute(
      new NextRequest(`http://localhost/api/admin/clubs/${clubId}`, {
        method: "PATCH",
        body: JSON.stringify({ action: "suspend", reason: "" }),
      }),
      { params: Promise.resolve({ id: clubId }) },
    );
    expect(suspendBad.status).toBe(400);

    mocks.moderateClubStatus.mockResolvedValueOnce({
      club: { id: clubId, status: "verified" },
      emailDelivery: {
        recipientCount: 1,
        sentCount: 0,
        loggedCount: 1,
        failedCount: 0,
      },
    });
    const approveOk = await patchAdminClubRoute(
      new NextRequest(`http://localhost/api/admin/clubs/${clubId}`, {
        method: "PATCH",
        body: JSON.stringify({ action: "approve" }),
      }),
      { params: Promise.resolve({ id: clubId }) },
    );
    expect(approveOk.status).toBe(200);
    const approveBody = await approveOk.json();
    expect(approveBody.emailDelivery.recipientCount).toBe(1);
  });

  it("assigns an organizer to a club", async () => {
    asAdmin();
    mocks.assignClubOrganizer.mockResolvedValueOnce({
      id: clubId,
      organizers: [{ userId }],
    });
    const res = await assignOrganizerRoute(
      new NextRequest(`http://localhost/api/admin/clubs/${clubId}/organizers`, {
        method: "POST",
        body: JSON.stringify({ userId, elevateIfStudent: true }),
      }),
      { params: Promise.resolve({ id: clubId }) },
    );
    expect(res.status).toBe(200);
    expect(mocks.assignClubOrganizer).toHaveBeenCalledWith(
      expect.anything(),
      clubId,
      expect.objectContaining({ userId, elevateIfStudent: true }),
    );
  });

  it("enforces RBAC and query validation on club & event audit log routes", async () => {
    const guestClubLogs = await listClubAuditLogsRoute(
      new NextRequest("http://localhost/api/admin/club-audit-logs"),
    );
    expect(guestClubLogs.status).toBe(401);

    const guestEventLogs = await listEventAuditLogsRoute(
      new NextRequest("http://localhost/api/admin/event-audit-logs"),
    );
    expect(guestEventLogs.status).toBe(401);

    asAdmin();
    const badClubAction = await listClubAuditLogsRoute(
      new NextRequest("http://localhost/api/admin/club-audit-logs?action=unknown"),
    );
    expect(badClubAction.status).toBe(400);

    const badEventPage = await listEventAuditLogsRoute(
      new NextRequest("http://localhost/api/admin/event-audit-logs?page=0"),
    );
    expect(badEventPage.status).toBe(400);

    mocks.listAdminClubAuditLogs.mockResolvedValueOnce({
      items: [{ id: "log-1", action: "suspended" }],
      total: 1,
      page: 1,
      limit: 20,
      totalPages: 1,
    });
    const okClubLogs = await listClubAuditLogsRoute(
      new NextRequest("http://localhost/api/admin/club-audit-logs?action=suspended"),
    );
    expect(okClubLogs.status).toBe(200);
    expect(mocks.listAdminClubAuditLogs).toHaveBeenCalledWith(
      expect.objectContaining({ action: "suspended", page: 1, limit: 20 }),
    );

    const createdAt = new Date("2026-12-15T09:00:00.000Z");
    mocks.listEventAuditLogs.mockResolvedValueOnce({
      items: [
        {
          id: "elog-1",
          eventId: null,
          clubId,
          actorRole: "platform_admin",
          actorNameSnapshot: "Platform Admin",
          actorEmailSnapshot: "admin@fomous.local",
          eventTitleSnapshot: "Off-policy Event",
          action: "soft_deleted",
          reason: "Spam",
          metadata: null,
          createdAt,
        },
      ],
      total: 1,
      page: 1,
      limit: 20,
      totalPages: 1,
    });
    const okEventLogs = await listEventAuditLogsRoute(
      new NextRequest("http://localhost/api/admin/event-audit-logs?action=soft_deleted"),
    );
    expect(okEventLogs.status).toBe(200);
    const eventLogBody = await okEventLogs.json();
    expect(eventLogBody.items[0].reason).toBe("Spam");
    expect(eventLogBody.items[0].createdAt).toBe(createdAt.toISOString());
  });
});
