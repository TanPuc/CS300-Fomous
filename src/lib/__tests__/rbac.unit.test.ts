import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";
import {
  getNavigation,
  hasRole,
  isSessionRevoked,
  logoutHref,
  ROLE_LABELS,
} from "@/lib/rbac";
import { getAuthContext } from "@/lib/current-user";
import {
  enforceBrowserSession,
  requireApiRole,
  requirePageRole,
} from "@/server/authorization";
import { PATCH as patchRole } from "@/app/api/admin/users/[id]/role/route";
import { GET as getAuthProfile } from "@/app/auth/profile/route";
import { GET as getAvatar } from "@/app/api/profile/avatar/route";
import { middleware } from "@/middleware";

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  authMiddleware: vi.fn(),
  findProfileBySubject: vi.fn(),
  bindAuth0Profile: vi.fn(),
  promoteDefaultAdmin: vi.fn(),
  recordLastLoginIfNewer: vi.fn(),
  findOwnProfileAvatar: vi.fn(),
  updateUserAuthorization: vi.fn(),
  redirect: vi.fn(),
  forbidden: vi.fn(),
}));

vi.mock("@/lib/auth0", () => ({
  auth0: { getSession: mocks.getSession, middleware: mocks.authMiddleware },
}));
vi.mock("@/database/repositories/users", () => ({
  findProfileBySubject: mocks.findProfileBySubject,
  bindAuth0Profile: mocks.bindAuth0Profile,
  promoteDefaultAdmin: mocks.promoteDefaultAdmin,
  recordLastLoginIfNewer: mocks.recordLastLoginIfNewer,
}));
vi.mock("@/database", () => ({
  findOwnProfileAvatar: mocks.findOwnProfileAvatar,
}));
vi.mock("@/database/repositories/admin-audit-logs", () => ({
  updateUserAuthorization: mocks.updateUserAuthorization,
}));
vi.mock("next/navigation", () => ({
  redirect: mocks.redirect,
  forbidden: mocks.forbidden,
}));

const actorId = "6bfa812d-9ca0-4bd8-8cb5-55add47c9178";
const targetId = "91b4972b-acef-4c19-b713-340c729bfb83";
const identity = {
  sub: "auth0|test",
  email: "test@example.com",
  email_verified: true,
};
const baseUser = {
  id: actorId,
  email: identity.email,
  fullName: "Test User",
  studentId: null,
  faculty: null,
  active: true,
  role: "student",
  lastLoginAt: null,
  hasAvatar: false,
  latestStatusChangeAt: null,
  hasRoleAuditHistory: false,
};

function signIn(
  role = "student",
  active = true,
  overrides: {
    sessionCreatedAt?: number;
    latestStatusChangeAt?: Date | null;
    hasRoleAuditHistory?: boolean;
    lastLoginAt?: Date | null;
  } = {},
) {
  mocks.getSession.mockResolvedValue({
    user: identity,
    ...(overrides.sessionCreatedAt !== undefined && {
      internal: { sid: "sid-1", createdAt: overrides.sessionCreatedAt },
    }),
  });
  mocks.findProfileBySubject.mockResolvedValue({
    ...baseUser,
    active,
    role,
    latestStatusChangeAt: overrides.latestStatusChangeAt ?? null,
    hasRoleAuditHistory: overrides.hasRoleAuditHistory ?? false,
    lastLoginAt: overrides.lastLoginAt ?? null,
  });
}

function patchRoleReq(body: unknown, id = targetId) {
  return patchRole(
    new NextRequest("http://localhost/api/admin/users/" + id + "/role", {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ id }) },
  );
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("DEFAULT_ADMIN_EMAIL", "");
  vi.stubEnv("APP_BASE_URL", "http://localhost:3000");
  mocks.getSession.mockResolvedValue(null);
  mocks.findProfileBySubject.mockResolvedValue(null);
  mocks.recordLastLoginIfNewer.mockResolvedValue(undefined);
  mocks.findOwnProfileAvatar.mockResolvedValue(null);
  mocks.authMiddleware.mockImplementation(() => NextResponse.next());
  mocks.redirect.mockImplementation((url: string) => {
    throw new Error(`redirect:${url}`);
  });
  mocks.forbidden.mockImplementation(() => {
    throw new Error("403");
  });
});

afterEach(() => vi.unstubAllEnvs());

describe("RBAC policy", () => {
  it.each([
    ["guest", "Guest", ["/events", "/calendar", "/subscriptions"], [false, false, false]],
    [
      "student",
      "Student",
      ["/events", "/calendar", "/subscriptions", "/dashboard"],
      [true, false, false],
    ],
    [
      "club_organizer",
      "Organizer",
      ["/events", "/calendar", "/subscriptions", "/dashboard", "/organizer"],
      [true, true, false],
    ],
    [
      "platform_admin",
      "Admin",
      ["/events", "/calendar", "/subscriptions", "/dashboard", "/organizer", "/admin"],
      [true, true, true],
    ],
  ] as const)(
    "applies the %s navigation and role matrix",
    (role, label, hrefs, allowed) => {
      const nav = getNavigation(role);
      expect(nav.links.map((link) => link.href)).toEqual(hrefs);
      expect(nav.showProfile).toBe(role !== "guest");
      expect(ROLE_LABELS[role]).toBe(label);
      expect(
        (["student", "club_organizer", "platform_admin"] as const).map(
          (minimum) => hasRole(role, minimum),
        ),
      ).toEqual(allowed);
    },
  );
});

describe("Auth0 account resolution, bootstrap precedence & session revocation", () => {
  it("provisions an ordinary verified identity as a student", async () => {
    mocks.getSession.mockResolvedValue({ user: identity });
    mocks.bindAuth0Profile.mockResolvedValue(baseUser);
    expect(await getAuthContext()).toMatchObject({
      status: "active",
      role: "student",
    });
    expect(mocks.bindAuth0Profile).toHaveBeenCalledWith(
      expect.objectContaining({ defaultAdmin: false }),
    );
  });

  it.each(["club_organizer", "platform_admin"])(
    "acknowledges a pre-seeded %s on first sign-in",
    async (role) => {
      mocks.getSession.mockResolvedValue({ user: identity });
      mocks.bindAuth0Profile.mockResolvedValue({ ...baseUser, role });
      expect(await getAuthContext()).toMatchObject({ status: "active", role });
    },
  );

  it("matches a verified default admin email case-insensitively", async () => {
    vi.stubEnv("DEFAULT_ADMIN_EMAIL", "TEST@EXAMPLE.COM");
    mocks.getSession.mockResolvedValue({ user: identity });
    mocks.bindAuth0Profile.mockResolvedValue({
      ...baseUser,
      role: "platform_admin",
    });
    expect(await getAuthContext()).toMatchObject({
      status: "active",
      role: "platform_admin",
    });
    expect(mocks.bindAuth0Profile).toHaveBeenCalledWith(
      expect.objectContaining({ defaultAdmin: true }),
    );
  });

  it("promotes an unaudited default admin account", async () => {
    signIn("student", true, { hasRoleAuditHistory: false });
    vi.stubEnv("DEFAULT_ADMIN_EMAIL", identity.email);
    mocks.promoteDefaultAdmin.mockResolvedValue({
      ...baseUser,
      role: "platform_admin",
    });
    expect(await getAuthContext()).toMatchObject({
      status: "active",
      role: "platform_admin",
    });
    expect(mocks.promoteDefaultAdmin).toHaveBeenCalledWith(
      identity.sub,
      identity.email,
    );
  });

  it("does NOT re-promote DEFAULT_ADMIN_EMAIL after an audited demotion", async () => {
    signIn("student", true, { hasRoleAuditHistory: true });
    vi.stubEnv("DEFAULT_ADMIN_EMAIL", identity.email);
    const context = await getAuthContext();
    expect(context).toMatchObject({ status: "active", role: "student" });
    expect(mocks.promoteDefaultAdmin).not.toHaveBeenCalled();
  });

  it("rejects an unverified or already claimed account without granting a role", async () => {
    vi.stubEnv("DEFAULT_ADMIN_EMAIL", identity.email);
    mocks.getSession.mockResolvedValue({
      user: { ...identity, email_verified: false },
    });
    expect(await getAuthContext()).toMatchObject({ status: "denied" });
    expect(mocks.bindAuth0Profile).not.toHaveBeenCalled();
    mocks.getSession.mockResolvedValue({ user: identity });
    mocks.bindAuth0Profile.mockResolvedValue(null);
    expect(await getAuthContext()).toMatchObject({ status: "denied" });
  });

  it("conservatively rejects cookies issued at or before latestStatusChangeAt, including same-second cookies", () => {
    const changeAt = new Date("2026-12-10T10:00:00.800Z"); // floor sec = 1796896800
    const changeSec = Math.floor(changeAt.getTime() / 1000);
    expect(isSessionRevoked(changeSec - 1, changeAt)).toBe(true);
    expect(isSessionRevoked(changeSec, changeAt)).toBe(true);
    expect(isSessionRevoked(null, changeAt)).toBe(true);
    expect(isSessionRevoked(changeSec + 1, changeAt)).toBe(false);
    expect(isSessionRevoked(null, null)).toBe(false);
  });

  it("keeps pre-suspension cookies invalid after reactivation and updates lastLoginAt only for newer accepted sessions", async () => {
    const reactivatedAt = new Date("2026-12-10T10:00:00.500Z");
    const changeSec = Math.floor(reactivatedAt.getTime() / 1000);

    // Pre-suspension cookie on reactivated active user -> revoked
    signIn("student", true, {
      sessionCreatedAt: changeSec,
      latestStatusChangeAt: reactivatedAt,
    });
    expect(await getAuthContext()).toMatchObject({ status: "revoked" });
    expect(mocks.recordLastLoginIfNewer).not.toHaveBeenCalled();

    // Fresh post-reactivation cookie -> active and updates lastLoginAt
    signIn("student", true, {
      sessionCreatedAt: changeSec + 5,
      latestStatusChangeAt: reactivatedAt,
      lastLoginAt: new Date((changeSec + 2) * 1000),
    });
    expect(await getAuthContext()).toMatchObject({ status: "active" });
    expect(mocks.recordLastLoginIfNewer).toHaveBeenCalledWith(
      actorId,
      new Date((changeSec + 5) * 1000),
    );

    // Older or equal lastLoginAt -> no redundant write
    mocks.recordLastLoginIfNewer.mockClear();
    signIn("student", true, {
      sessionCreatedAt: changeSec + 5,
      latestStatusChangeAt: reactivatedAt,
      lastLoginAt: new Date((changeSec + 10) * 1000),
    });
    expect(await getAuthContext()).toMatchObject({ status: "active" });
    expect(mocks.recordLastLoginIfNewer).not.toHaveBeenCalled();
  });
});

describe("page, API, profile, and logout authorization", () => {
  it("redirects signed-out page visitors and returns JSON 401 for the API", async () => {
    await expect(
      requirePageRole("club_organizer", "/organizer"),
    ).rejects.toThrow("redirect:/auth/login?returnTo=%2Forganizer");
    const api = await requireApiRole("platform_admin");
    expect(api.response?.status).toBe(401);
    expect(api.response?.headers.get("cache-control")).toBe(
      "private, no-store",
    );
  });

  it("allows organizers into Organizer and rejects them from Admin", async () => {
    signIn("club_organizer");
    expect(await requirePageRole("club_organizer", "/organizer")).toMatchObject(
      { role: "club_organizer" },
    );
    await expect(requirePageRole("platform_admin", "/admin")).rejects.toThrow(
      "403",
    );
    expect((await requireApiRole("platform_admin")).response?.status).toBe(403);
  });

  it("sends suspended and revoked browser sessions through /auth/logout to static notice pages", async () => {
    signIn("platform_admin", false);
    await expect(requirePageRole("student", "/profile")).rejects.toThrow(
      `redirect:${logoutHref("/account-suspended")}`,
    );
    expect((await requireApiRole("platform_admin")).response?.status).toBe(403);

    const revokedAt = new Date("2026-12-10T10:00:00.000Z");
    signIn("student", true, {
      sessionCreatedAt: Math.floor(revokedAt.getTime() / 1000) - 10,
      latestStatusChangeAt: revokedAt,
    });
    const context = await getAuthContext();
    expect(() => enforceBrowserSession(context)).toThrow(
      `redirect:${logoutHref("/session-expired")}`,
    );
    await expect(requirePageRole("student", "/dashboard")).rejects.toThrow(
      `redirect:${logoutHref("/session-expired")}`,
    );
  });

  it("guards /auth/profile and /api/profile/avatar against suspended and revoked sessions", async () => {
    expect((await getAuthProfile(new NextRequest("http://localhost/auth/profile"))).status).toBe(401);
    expect((await getAvatar(new NextRequest("http://localhost/api/profile/avatar"))).status).toBe(401);

    signIn("student", false);
    const suspendedProfileRes = await getAuthProfile(
      new NextRequest("http://localhost/auth/profile"),
    );
    expect(suspendedProfileRes.status).toBe(403);
    expect(await suspendedProfileRes.json()).toMatchObject({
      error: { code: "ACCOUNT_SUSPENDED" },
    });
    expect(
      (
        await getAvatar(
          new NextRequest("http://localhost/api/profile/avatar?fallback=1"),
        )
      ).status,
    ).toBe(403);

    const revokedAt = new Date("2026-12-10T10:00:00.000Z");
    signIn("student", true, {
      sessionCreatedAt: Math.floor(revokedAt.getTime() / 1000),
      latestStatusChangeAt: revokedAt,
    });
    const revokedProfileRes = await getAuthProfile(
      new NextRequest("http://localhost/auth/profile"),
    );
    expect(revokedProfileRes.status).toBe(403);
    expect(await revokedProfileRes.json()).toMatchObject({
      error: { code: "SESSION_REVOKED" },
    });

    signIn("student", true);
    const activeProfileRes = await getAuthProfile(
      new NextRequest("http://localhost/auth/profile"),
    );
    expect(activeProfileRes.status).toBe(200);
    expect(activeProfileRes.headers.get("cache-control")).toBe(
      "private, no-store",
    );
  });

  it("preserves public notice routes and routes /auth/profile past Edge Auth0 middleware", async () => {
    for (const noticePath of ["/account-suspended", "/session-expired"]) {
      const res = await middleware(
        new NextRequest(`http://localhost${noticePath}`),
      );
      expect(res.status).toBe(200);
    }

    mocks.authMiddleware.mockClear();
    await middleware(new NextRequest("http://localhost/auth/profile"));
    expect(mocks.authMiddleware).not.toHaveBeenCalled();

    const response = await middleware(
      new NextRequest("http://localhost/admin?tab=users"),
    );
    expect(response.status).toBe(307);
    expect(
      new URL(response.headers.get("location")!).searchParams.get("returnTo"),
    ).toBe("/admin?tab=users");
    const apiResponse = await middleware(
      new NextRequest(
        "http://localhost/api/admin/users/" + targetId + "/role",
        { method: "PATCH" },
      ),
    );
    expect(apiResponse.status).toBe(401);

    for (const publicPath of [
      "/subscriptions",
      "/clubs/coding-club",
      "/api/clubs",
      "/api/clubs/coding-club",
    ]) {
      const publicRes = await middleware(
        new NextRequest(`http://localhost${publicPath}`),
      );
      expect(publicRes.status).toBe(200);
    }

    const subApiRes = await middleware(
      new NextRequest("http://localhost/api/subscriptions/clubs", {
        method: "POST",
      }),
    );
    expect(subApiRes.status).toBe(401);
  });
});

describe("admin role-only endpoint delegation", () => {
  it("rejects guests, students and organizers before changing a role", async () => {
    expect((await patchRoleReq({ role: "student" })).status).toBe(401);
    for (const role of ["student", "club_organizer"]) {
      signIn(role);
      const response = await patchRoleReq({ role: "student" });
      expect(response.status).toBe(403);
      expect(await response.json()).toMatchObject({
        error: { code: "FORBIDDEN" },
      });
    }
    expect(mocks.updateUserAuthorization).not.toHaveBeenCalled();
  });

  it("rejects invalid roles, isActive on /role, unknown fields, IDs, and malformed payloads", async () => {
    signIn("platform_admin");
    expect((await patchRoleReq({ role: "super_admin" })).status).toBe(400);
    expect(
      (await patchRoleReq({ role: "student", isActive: false })).status,
    ).toBe(400);
    expect((await patchRoleReq({ role: "student" }, "invalid")).status).toBe(
      400,
    );
    const invalidJson = await patchRole(
      new NextRequest(
        "http://localhost/api/admin/users/" + targetId + "/role",
        {
          method: "PATCH",
          body: "{",
        },
      ),
      { params: Promise.resolve({ id: targetId }) },
    );
    expect(invalidJson.status).toBe(400);
    expect(mocks.updateUserAuthorization).not.toHaveBeenCalled();
  });

  it("delegates valid role updates (including platform_admin and reason) and maps repository outcomes", async () => {
    signIn("platform_admin", true, { sessionCreatedAt: 1700000000 });
    const updatedUser = { id: targetId, role: "platform_admin", isActive: true };
    const auditLog = { id: "audit-1", action: "role_changed" };
    mocks.updateUserAuthorization
      .mockResolvedValueOnce({ ok: true, user: updatedUser, auditLog })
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
      });

    const okRes = await patchRoleReq({
      role: "platform_admin",
      reason: "  Promoted for ops  ",
    });
    expect(okRes.status).toBe(200);
    expect(okRes.headers.get("cache-control")).toBe("private, no-store");
    expect(await okRes.json()).toEqual({ user: updatedUser, auditLog });
    expect(mocks.updateUserAuthorization).toHaveBeenCalledWith({
      actorId,
      targetUserId: targetId,
      role: "platform_admin",
      isActive: undefined,
      reason: "Promoted for ops",
      sessionCreatedAt: 1700000000,
    });

    expect((await patchRoleReq({ role: "student" })).status).toBe(404);

    const lastAdminRes = await patchRoleReq(
      { role: "student" },
      actorId.toUpperCase(),
    );
    expect(lastAdminRes.status).toBe(409);
    expect(await lastAdminRes.json()).toEqual({
      error: {
        code: "LAST_ADMIN_REQUIRED",
        message:
          "Cannot modify role: System requires at least one active Administrator.",
      },
    });
  });
});
