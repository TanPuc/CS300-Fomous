import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET as listUsersRoute } from "@/app/api/admin/users/route";
import { PATCH as patchUserRoute } from "@/app/api/admin/users/[id]/route";
import { GET as listAuditLogsRoute } from "@/app/api/admin/audit-logs/route";

const mocks = vi.hoisted(() => ({
  getAuthContext: vi.fn(),
  listAdminUsers: vi.fn(),
  listAdminAuditLogs: vi.fn(),
  updateUserAuthorization: vi.fn(),
}));

vi.mock("@/lib/current-user", () => ({
  getAuthContext: mocks.getAuthContext,
}));
vi.mock("@/database/repositories/admin-audit-logs", () => ({
  listAdminUsers: mocks.listAdminUsers,
  listAdminAuditLogs: mocks.listAdminAuditLogs,
  updateUserAuthorization: mocks.updateUserAuthorization,
}));

const actorId = "6bfa812d-9ca0-4bd8-8cb5-55add47c9178";
const targetId = "91b4972b-acef-4c19-b713-340c729bfb83";

function asAdmin() {
  mocks.getAuthContext.mockResolvedValue({
    status: "active",
    role: "platform_admin",
    user: { id: actorId, role: "platform_admin", active: true },
    identity: { sub: "auth0|admin" },
    sessionCreatedAt: 1700000000,
  });
}

function patchUser(body: unknown, id = targetId) {
  return patchUserRoute(
    new NextRequest(`http://localhost/api/admin/users/${id}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ id }) },
  );
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.getAuthContext.mockResolvedValue({ status: "guest", role: "guest" });
});

describe("GET /api/admin/users", () => {
  it("enforces 401 and 403 authorization with private no-store headers", async () => {
    const guestRes = await listUsersRoute(
      new NextRequest("http://localhost/api/admin/users"),
    );
    expect(guestRes.status).toBe(401);
    expect(guestRes.headers.get("cache-control")).toBe("private, no-store");

    for (const status of ["suspended", "revoked", "denied"] as const) {
      mocks.getAuthContext.mockResolvedValueOnce({ status, role: "guest" });
      const res = await listUsersRoute(
        new NextRequest("http://localhost/api/admin/users"),
      );
      expect(res.status).toBe(403);
      expect(res.headers.get("cache-control")).toBe("private, no-store");
    }

    mocks.getAuthContext.mockResolvedValueOnce({
      status: "active",
      role: "club_organizer",
      user: { id: actorId },
    });
    expect(
      (await listUsersRoute(new NextRequest("http://localhost/api/admin/users")))
        .status,
    ).toBe(403);
    expect(mocks.listAdminUsers).not.toHaveBeenCalled();
  });

  it("validates query params and forwards search, filters, sorting, and pagination", async () => {
    asAdmin();
    expect(
      (
        await listUsersRoute(
          new NextRequest("http://localhost/api/admin/users?role=invalid"),
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await listUsersRoute(
          new NextRequest("http://localhost/api/admin/users?status=deleted"),
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await listUsersRoute(
          new NextRequest("http://localhost/api/admin/users?page=abc"),
        )
      ).status,
    ).toBe(400);

    const payload = { items: [], total: 0, page: 2, limit: 50, totalPages: 0 };
    mocks.listAdminUsers.mockResolvedValueOnce(payload);

    const res = await listUsersRoute(
      new NextRequest(
        "http://localhost/api/admin/users?search=22120001&role=student&status=suspended&sortBy=lastLoginAt&sortOrder=asc&page=2&limit=50",
      ),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(await res.json()).toEqual(payload);
    expect(mocks.listAdminUsers).toHaveBeenCalledWith({
      search: "22120001",
      role: "student",
      status: "suspended",
      sortBy: "lastLoginAt",
      sortOrder: "asc",
      page: 2,
      limit: 50,
    });
  });
});

describe("PATCH /api/admin/users/[id]", () => {
  it("enforces 401 and 403", async () => {
    expect((await patchUser({ isActive: false })).status).toBe(401);
    mocks.getAuthContext.mockResolvedValueOnce({
      status: "active",
      role: "student",
      user: { id: actorId },
    });
    expect((await patchUser({ isActive: false })).status).toBe(403);
  });

  it("rejects invalid UUID, empty payloads, unknown fields, invalid types, and oversized reasons", async () => {
    asAdmin();
    expect((await patchUser({ isActive: false }, "bad-id")).status).toBe(400);
    expect((await patchUser({})).status).toBe(400);
    expect((await patchUser({ reason: "only reason" })).status).toBe(400);
    expect((await patchUser({ role: "student", extra: true })).status).toBe(
      400,
    );
    expect((await patchUser({ isActive: "false" })).status).toBe(400);
    expect(
      (await patchUser({ isActive: false, reason: "x".repeat(501) })).status,
    ).toBe(400);
    expect(mocks.updateUserAuthorization).not.toHaveBeenCalled();
  });

  it("maps self-modification, no-op, missing user, last-admin 409, and success", async () => {
    asAdmin();

    mocks.updateUserAuthorization
      .mockResolvedValueOnce({
        ok: false,
        code: "SELF_SUSPENSION",
        message: "You cannot suspend your own account.",
      })
      .mockResolvedValueOnce({
        ok: false,
        code: "NO_CHANGES",
        message: "No authorization changes to save.",
      })
      .mockResolvedValueOnce({
        ok: false,
        code: "USER_NOT_FOUND",
        message: "User not found.",
      })
      .mockResolvedValueOnce({
        ok: false,
        code: "LAST_ADMIN_REQUIRED",
        message:
          "Cannot modify role: System requires at least one active Administrator.",
      })
      .mockResolvedValueOnce({
        ok: true,
        user: { id: targetId, role: "club_organizer", isActive: false },
        auditLog: { id: "log-1", action: "role_and_status_changed" },
      });

    expect((await patchUser({ isActive: false }, actorId)).status).toBe(400);
    expect((await patchUser({ role: "student" })).status).toBe(400);
    expect((await patchUser({ isActive: false })).status).toBe(404);

    const lastAdmin = await patchUser({ isActive: false });
    expect(lastAdmin.status).toBe(409);
    expect(await lastAdmin.json()).toEqual({
      error: {
        code: "LAST_ADMIN_REQUIRED",
        message:
          "Cannot modify role: System requires at least one active Administrator.",
      },
    });

    const ok = await patchUser({
      role: "club_organizer",
      isActive: false,
      reason: "  Policy violation  ",
    });
    expect(ok.status).toBe(200);
    expect(ok.headers.get("cache-control")).toBe("private, no-store");
    expect(await ok.json()).toEqual({
      user: { id: targetId, role: "club_organizer", isActive: false },
      auditLog: { id: "log-1", action: "role_and_status_changed" },
    });
    expect(mocks.updateUserAuthorization).toHaveBeenLastCalledWith({
      actorId,
      targetUserId: targetId,
      role: "club_organizer",
      isActive: false,
      reason: "Policy violation",
      sessionCreatedAt: 1700000000,
    });
  });
});

describe("GET /api/admin/audit-logs", () => {
  it("enforces 401/403, validates action, and returns paginated logs", async () => {
    expect(
      (
        await listAuditLogsRoute(
          new NextRequest("http://localhost/api/admin/audit-logs"),
        )
      ).status,
    ).toBe(401);

    asAdmin();
    expect(
      (
        await listAuditLogsRoute(
          new NextRequest("http://localhost/api/admin/audit-logs?action=bogus"),
        )
      ).status,
    ).toBe(400);

    const payload = { items: [], total: 0, page: 1, limit: 20, totalPages: 0 };
    mocks.listAdminAuditLogs.mockResolvedValueOnce(payload);

    const res = await listAuditLogsRoute(
      new NextRequest(
        "http://localhost/api/admin/audit-logs?action=account_suspended&search=policy&page=1&limit=20",
      ),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(await res.json()).toEqual(payload);
    expect(mocks.listAdminAuditLogs).toHaveBeenCalledWith({
      action: "account_suspended",
      search: "policy",
      page: 1,
      limit: 20,
    });
  });
});
