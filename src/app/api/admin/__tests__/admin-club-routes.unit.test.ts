import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { privateJsonError } from "@/server/http";
import { ClubNotFoundError, ClubPermissionError, ClubValidationError } from "@/server/clubs/clubManagementService";
import { GET as list, POST as create } from "../clubs/route";
import { GET as get, PATCH as update } from "../clubs/[id]/route";
import { POST as assign, DELETE as remove } from "../clubs/[id]/organizers/route";

const { authorize, service } = vi.hoisted(() => ({
  authorize: vi.fn(),
  service: {
    listAdminClubs: vi.fn(), createClubAsAdmin: vi.fn(), getAdminClubById: vi.fn(),
    updateClubAsAdmin: vi.fn(), moderateClubStatus: vi.fn(), assignClubOrganizer: vi.fn(), removeClubOrganizer: vi.fn(),
  },
}));
vi.mock("server-only", () => ({}));
vi.mock("@/server/authorization", () => ({ requireApiRole: authorize }));
vi.mock("@/server/clubs/clubManagementService", async (original) => ({
  ...(await original<typeof import("@/server/clubs/clubManagementService")>()),
  ClubManagementService: service,
}));

const id = "11111111-1111-4111-8111-111111111111";
const userId = "22222222-2222-4222-8222-222222222222";
const club = { id, name: "Robotics" };
const admin = { id: "admin-1", role: "platform_admin" };
const sessionCreatedAt = 1790000000;
const context = (clubId = id) => ({ params: Promise.resolve({ id: clubId }) });
const request = (method: string, suffix = "", body?: string) =>
  new NextRequest(`http://example.test/api/admin/clubs${suffix}`, { method, body });

beforeEach(() => {
  vi.resetAllMocks();
  authorize.mockResolvedValue({ context: { user: admin, sessionCreatedAt } });
});

describe("administrative club routes", () => {
  it("passes directory filters and clamps the result limit", async () => {
    const page = { data: [club], meta: { total: 1 } };
    service.listAdminClubs.mockResolvedValue(page);
    const response = await list(request("GET", "?status=verified&category=technical&search=robot&page=2&limit=500"));
    expect(await response.json()).toEqual(page);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(service.listAdminClubs).toHaveBeenCalledWith({
      status: "verified", category: "technical", search: "robot", page: 2, limit: 100,
    });
  });

  it.each(["?status=removed", "?page=0", "?limit=invalid"])("rejects invalid directory query %s", async (suffix) => {
    expect((await list(request("GET", suffix))).status).toBe(400);
    expect(service.listAdminClubs).not.toHaveBeenCalled();
  });

  it("creates a pending club, forwards valid organizers and preserves the session timestamp", async () => {
    service.createClubAsAdmin.mockResolvedValue(club);
    const response = await create(request("POST", "", JSON.stringify({
      name: club.name, initialStatus: "pending", organizerIds: [userId, false], elevateStudentsToOrganizer: true,
    })));
    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ data: club });
    expect(service.createClubAsAdmin).toHaveBeenCalledWith(admin, expect.objectContaining({
      name: club.name, initialStatus: "pending", organizerIds: [userId], elevateStudentsToOrganizer: true, sessionCreatedAt,
    }));
  });

  it("separates profile edits from governance changes and returns delivery results", async () => {
    const emailDelivery = { recipientCount: 2 };
    service.getAdminClubById.mockResolvedValue(club);
    service.updateClubAsAdmin.mockResolvedValue({ ...club, name: "Workshop Club" });
    service.moderateClubStatus.mockResolvedValue({ club: { ...club, status: "suspended" }, emailDelivery });
    expect(await (await get(request("GET"), context())).json()).toEqual({ data: club });
    const edited = await update(request("PATCH", "", '{"name":"Workshop Club","websiteUrl":"https://example.test"}'), context());
    expect(await edited.json()).toMatchObject({ data: { name: "Workshop Club" } });
    expect(service.updateClubAsAdmin).toHaveBeenCalledWith(admin, id, expect.objectContaining({
      name: "Workshop Club", websiteUrl: "https://example.test",
    }));
    const suspended = await update(request("PATCH", "", '{"action":"suspend","reason":"Verification expired"}'), context());
    expect(await suspended.json()).toMatchObject({ data: { status: "suspended" }, emailDelivery });
    expect(service.moderateClubStatus).toHaveBeenCalledWith(admin, id, { action: "suspend", reason: "Verification expired" });
  });

  it("assigns an organizer and accepts removal identifiers in the query or JSON body", async () => {
    service.assignClubOrganizer.mockResolvedValue(club);
    service.removeClubOrganizer.mockResolvedValue(club);
    expect((await assign(request("POST", "", JSON.stringify({ userId, elevateIfStudent: true })), context())).status).toBe(200);
    expect(service.assignClubOrganizer).toHaveBeenCalledWith(admin, id, { userId, elevateIfStudent: true, sessionCreatedAt });
    expect((await remove(request("DELETE", `?userId=${userId}`), context())).status).toBe(200);
    expect((await remove(request("DELETE", "", JSON.stringify({ userId })), context())).status).toBe(200);
    expect(service.removeClubOrganizer).toHaveBeenCalledTimes(2);
    expect(service.removeClubOrganizer).toHaveBeenLastCalledWith(admin, id, userId);
  });

  it("rejects invalid identifiers, unsupported actions and malformed mutation payloads", async () => {
    const invalid = context("unknown");
    const responses = await Promise.all([
      get(request("GET"), invalid), update(request("PATCH", "", "{}"), invalid),
      assign(request("POST", "", "{}"), invalid), remove(request("DELETE"), invalid),
      create(request("POST", "", "[")), update(request("PATCH", "", "["), context()),
      assign(request("POST", "", "["), context()), assign(request("POST", "", "{}"), context()),
      remove(request("DELETE", "", "["), context()),
      update(request("PATCH", "", '{"action":"archive"}'), context()),
    ]);
    expect(responses.map(({ status }) => status)).toEqual(Array(10).fill(400));
    for (const method of Object.values(service)) expect(method).not.toHaveBeenCalled();
  });

  it("returns permissions and validation failures with stable HTTP status and field messages", async () => {
    service.getAdminClubById.mockRejectedValue(new ClubNotFoundError());
    service.createClubAsAdmin.mockRejectedValue(new ClubValidationError("Check club details", { name: "Required" }));
    service.removeClubOrganizer.mockRejectedValue(new ClubPermissionError("Removal denied"));
    expect((await get(request("GET"), context())).status).toBe(404);
    const invalid = await create(request("POST", "", "{}"));
    expect(invalid.status).toBe(400);
    expect(await invalid.json()).toMatchObject({ error: { fieldErrors: { name: "Required" } } });
    expect((await remove(request("DELETE", `?userId=${userId}`), context())).status).toBe(403);
  });

  it("returns an authorization failure before processing requests", async () => {
    authorize.mockResolvedValue({ response: privateJsonError(403, "FORBIDDEN", "Administrator required") });
    const responses = await Promise.all([
      list(request("GET")), create(request("POST")), get(request("GET"), context()),
      update(request("PATCH"), context()), assign(request("POST"), context()), remove(request("DELETE"), context()),
    ]);
    expect(responses.map(({ status }) => status)).toEqual(Array(6).fill(403));
    for (const method of Object.values(service)) expect(method).not.toHaveBeenCalled();
  });
});
