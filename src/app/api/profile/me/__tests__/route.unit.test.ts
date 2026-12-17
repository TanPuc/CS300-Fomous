import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET } from "../route";

const mocks = vi.hoisted(() => ({
  getAuthContext: vi.fn(),
}));

vi.mock("@/lib/current-user", () => ({
  getAuthContext: mocks.getAuthContext,
}));

describe("GET /api/profile/me", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("returns 401 for unauthenticated visitors", async () => {
    mocks.getAuthContext.mockResolvedValue({ status: "guest", role: "guest" });
    const res = await GET(new NextRequest("http://localhost/api/profile/me"));
    expect(res.status).toBe(401);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
  });

  it("returns 403 for suspended sessions", async () => {
    mocks.getAuthContext.mockResolvedValue({
      status: "suspended",
      role: "guest",
    });
    const res = await GET(new NextRequest("http://localhost/api/profile/me"));
    expect(res.status).toBe(403);
    expect(await res.json()).toMatchObject({
      error: { code: "ACCOUNT_SUSPENDED" },
    });
  });

  it("returns compact profile summary for active users", async () => {
    mocks.getAuthContext.mockResolvedValue({
      status: "active",
      role: "club_organizer",
      identity: {
        sub: "auth0|123",
        email: "organizer@hcmus.edu.vn",
        email_verified: true,
      },
      user: {
        id: "user-1",
        fullName: "Nguyen Van A",
        email: "organizer@hcmus.edu.vn",
        studentId: "22120001",
        faculty: "Information Technology",
        hasAvatar: true,
      },
    });

    const res = await GET(new NextRequest("http://localhost/api/profile/me"));
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(await res.json()).toEqual({
      data: {
        id: "user-1",
        fullName: "Nguyen Van A",
        email: "organizer@hcmus.edu.vn",
        role: "club_organizer",
        studentId: "22120001",
        faculty: "Information Technology",
        hasAvatar: true,
      },
    });
  });
});
