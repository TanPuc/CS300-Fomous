import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";
import { getNavigation, hasRole, ROLE_LABELS } from "@/lib/rbac";
import { getAuthContext } from "@/lib/current-user";
import { requireApiRole, requirePageRole } from "@/server/authorization";
import { PATCH } from "@/app/api/admin/users/[id]/role/route";
import { middleware } from "@/middleware";

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  authMiddleware: vi.fn(),
  findProfileBySubject: vi.fn(),
  bindAuth0Profile: vi.fn(),
  promoteDefaultAdmin: vi.fn(),
  updateUser: vi.fn(),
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
  updateUser: mocks.updateUser,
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
const user = {
  id: actorId,
  email: identity.email,
  active: true,
  role: "student",
};

function signIn(role = "student", active = true) {
  mocks.getSession.mockResolvedValue({ user: identity });
  mocks.findProfileBySubject.mockResolvedValue({ ...user, active, role });
}

function patch(role: unknown, id = targetId) {
  return PATCH(
    new Request("http://localhost/api/admin/users/" + id + "/role", {
      method: "PATCH",
      body: JSON.stringify({ role }),
    }),
    { params: Promise.resolve({ id }) },
  );
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("DEFAULT_ADMIN_EMAIL", "");
  mocks.getSession.mockResolvedValue(null);
  mocks.findProfileBySubject.mockResolvedValue(null);
  mocks.authMiddleware.mockImplementation(() => NextResponse.next());
  mocks.redirect.mockImplementation(() => {
    throw new Error("redirect");
  });
  mocks.forbidden.mockImplementation(() => {
    throw new Error("403");
  });
});

afterEach(() => vi.unstubAllEnvs());

describe("RBAC policy", () => {
  it.each([
    ["guest", "Guest", ["/events", "/calendar"], [false, false, false]],
    [
      "student",
      "Student",
      ["/events", "/calendar", "/dashboard"],
      [true, false, false],
    ],
    [
      "club_organizer",
      "Organizer",
      ["/events", "/calendar", "/dashboard", "/organizer"],
      [true, true, false],
    ],
    [
      "platform_admin",
      "Admin",
      ["/events", "/calendar", "/dashboard", "/organizer", "/admin"],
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

describe("Auth0 account resolution", () => {
  it("provisions an ordinary verified identity as a student", async () => {
    mocks.getSession.mockResolvedValue({ user: identity });
    mocks.bindAuth0Profile.mockResolvedValue(user);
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
      mocks.bindAuth0Profile.mockResolvedValue({ ...user, role });
      expect(await getAuthContext()).toMatchObject({ status: "active", role });
    },
  );

  it("matches a verified default admin email case-insensitively", async () => {
    vi.stubEnv("DEFAULT_ADMIN_EMAIL", "TEST@EXAMPLE.COM");
    mocks.getSession.mockResolvedValue({ user: identity });
    mocks.bindAuth0Profile.mockResolvedValue({
      ...user,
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

  it("promotes the bound default admin account", async () => {
    signIn();
    vi.stubEnv("DEFAULT_ADMIN_EMAIL", identity.email);
    mocks.promoteDefaultAdmin.mockResolvedValue({
      ...user,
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
});

describe("page and API authorization", () => {
  it("redirects signed-out page visitors and returns JSON 401 for the API", async () => {
    await expect(
      requirePageRole("club_organizer", "/organizer"),
    ).rejects.toThrow("redirect");
    expect(mocks.redirect).toHaveBeenCalledWith(
      "/auth/login?returnTo=%2Forganizer",
    );
    expect((await requireApiRole("platform_admin")).response?.status).toBe(401);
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

  it("rejects inactive users even with the admin role", async () => {
    signIn("platform_admin", false);
    await expect(requirePageRole("student", "/profile")).rejects.toThrow("403");
    expect((await requireApiRole("platform_admin")).response?.status).toBe(403);
  });

  it("preserves the requested page in the middleware login redirect", async () => {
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
  });
});

describe("admin role assignment", () => {
  it("rejects guests, students and organizers before changing a role", async () => {
    expect((await patch("student")).status).toBe(401);
    for (const role of ["student", "club_organizer"]) {
      signIn(role);
      const response = await patch("student");
      expect(response.status).toBe(403);
      expect(await response.json()).toMatchObject({
        error: { code: "FORBIDDEN" },
      });
    }
    expect(mocks.updateUser).not.toHaveBeenCalled();
  });

  it("rejects invalid roles, IDs, malformed payloads and self-demotion", async () => {
    signIn("platform_admin");
    expect((await patch("platform_admin")).status).toBe(400);
    expect((await patch("student", "invalid")).status).toBe(400);
    expect((await patch("student", actorId.toUpperCase())).status).toBe(400);
    const invalid = await PATCH(
      new Request("http://localhost/api/admin/users/" + targetId + "/role", {
        method: "PATCH",
        body: "{",
      }),
      {
        params: Promise.resolve({ id: targetId }),
      },
    );
    expect(invalid.status).toBe(400);
    expect(mocks.updateUser).not.toHaveBeenCalled();
  });

  it("updates another user's role and returns the safe record, or 404 if missing", async () => {
    signIn("platform_admin");
    mocks.updateUser
      .mockResolvedValueOnce({ id: targetId, role: "club_organizer" })
      .mockResolvedValueOnce(null);
    const updated = await patch("club_organizer");
    expect(updated.status).toBe(200);
    expect(await updated.json()).toEqual({
      id: targetId,
      role: "club_organizer",
    });
    expect(mocks.updateUser).toHaveBeenCalledWith(targetId, {
      role: "club_organizer",
    });
    expect((await patch("student")).status).toBe(404);
  });
});
