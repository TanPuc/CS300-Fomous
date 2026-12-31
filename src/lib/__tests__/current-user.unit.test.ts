import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getAuthContext, getPublicViewer, requireCurrentDbUser } from "../current-user";

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(), findProfile: vi.fn(), bindProfile: vi.fn(), promote: vi.fn(), lastLogin: vi.fn(),
}));
vi.mock("@/lib/auth0", () => ({ auth0: { getSession: mocks.getSession } }));
vi.mock("@/database/repositories/users", () => ({
  findProfileBySubject: mocks.findProfile, bindAuth0Profile: mocks.bindProfile,
  promoteDefaultAdmin: mocks.promote, recordLastLoginIfNewer: mocks.lastLogin,
}));

const email = "admin@example.test";
const identity = { sub: "auth0|fixture", email, email_verified: true, name: " Test User " };
const loginAt = new Date("2026-12-29T01:00:00Z");
const session = { user: identity, internal: { createdAt: loginAt.getTime() / 1000 } };
const student = { id: "student-1", email, role: "student", active: true, hasRoleAuditHistory: false };
const request = new NextRequest("https://example.test/api/profile/me");

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("DEFAULT_ADMIN_EMAIL", email);
  mocks.getSession.mockResolvedValue(session);
  mocks.findProfile.mockResolvedValue(student);
  mocks.promote.mockResolvedValue({ ...student, role: "platform_admin" });
});
afterEach(() => vi.unstubAllEnvs());

describe("current user resolution", () => {
  it("reports guest sessions and rejects sign-in identities without a verified email", async () => {
    mocks.getSession.mockResolvedValueOnce(null);
    await expect(requireCurrentDbUser(request)).rejects.toThrow("UNAUTHENTICATED");
    mocks.getSession.mockResolvedValueOnce({ user: { ...identity, email_verified: false } });
    mocks.findProfile.mockResolvedValueOnce(null);
    await expect(getAuthContext()).resolves.toEqual({ status: "denied", role: "guest" });
    expect(mocks.bindProfile).not.toHaveBeenCalled();
  });

  it("binds an eligible first sign-in and records its login time", async () => {
    mocks.findProfile.mockResolvedValueOnce(null);
    mocks.bindProfile.mockResolvedValueOnce(student);
    await expect(getAuthContext(request)).resolves.toMatchObject({ status: "active", user: student, identity });
    expect(mocks.getSession).toHaveBeenCalledWith(request);
    expect(mocks.bindProfile).toHaveBeenCalledWith({
      subject: identity.sub, email, fullName: "Test User", defaultAdmin: true,
    });
    expect(mocks.lastLogin).toHaveBeenCalledWith(student.id, loginAt);
  });

  it("preserves a recorded role decision and avoids rewriting a newer login timestamp", async () => {
    const profile = { ...student, hasRoleAuditHistory: true, lastLoginAt: "2026-12-29T01:01:00Z" };
    mocks.findProfile.mockResolvedValue(profile);
    await expect(requireCurrentDbUser(request)).resolves.toEqual(profile);
    expect(mocks.promote).not.toHaveBeenCalled();
    expect(mocks.lastLogin).not.toHaveBeenCalled();
  });

  it("promotes the configured account only if its role has no prior decision", async () => {
    await expect(getAuthContext()).resolves.toMatchObject({ status: "active", role: "platform_admin" });
    expect(mocks.promote).toHaveBeenCalledWith(identity.sub, email);
  });

  it("rejects suspended accounts and sessions issued before an account status change", async () => {
    mocks.findProfile.mockResolvedValueOnce({ ...student, active: false });
    await expect(requireCurrentDbUser(request)).rejects.toThrow("FORBIDDEN");
    mocks.findProfile.mockResolvedValueOnce({
      ...student, hasRoleAuditHistory: true, latestStatusChangeAt: "2026-12-29T01:10:00Z",
    });
    await expect(getAuthContext()).resolves.toEqual({ status: "revoked", role: "guest" });
    expect(mocks.lastLogin).not.toHaveBeenCalled();
  });

  it("gives public routes a guest viewer when profile data is unavailable", async () => {
    mocks.findProfile.mockRejectedValue(new Error("Database unavailable"));
    await expect(getPublicViewer()).resolves.toEqual({ status: "denied", role: "guest" });
  });
});
