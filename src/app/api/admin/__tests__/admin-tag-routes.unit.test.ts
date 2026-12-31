import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TagTaxonomyError } from "@/server/admin-tags";
import { GET, POST } from "../tags/route";
import { PATCH, DELETE } from "../tags/[id]/route";
import { privateJsonError } from "@/server/http";

vi.mock("server-only", () => ({}));
const mocks = vi.hoisted(() => ({
  authorize: vi.fn(), list: vi.fn(), create: vi.fn(), update: vi.fn(), remove: vi.fn(),
}));
vi.mock("@/server/authorization", () => ({ requireApiRole: mocks.authorize }));
vi.mock("@/server/admin-tags", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/server/admin-tags")>()),
  listAdminTags: mocks.list, createAdminTag: mocks.create, updateAdminTag: mocks.update,
  deleteOrDeactivateAdminTag: mocks.remove,
}));

const id = "11111111-1111-4111-8111-111111111111";
const tag = { id, name: "Robotics", slug: "robotics", isActive: true };
const context = (tagId = id) => ({ params: Promise.resolve({ id: tagId }) });
const request = (method: string, body?: string) => new NextRequest("https://example.test/api/admin/tags", { method, body });

beforeEach(() => {
  vi.resetAllMocks();
  mocks.authorize.mockResolvedValue({ context: { user: { id: "admin-1" } } });
});
afterEach(() => vi.restoreAllMocks());

describe("admin taxonomy routes", () => {
  it("lists, creates, and updates taxonomy entries with private cache headers", async () => {
    mocks.list.mockResolvedValue([tag]);
    mocks.create.mockResolvedValue(tag);
    mocks.update.mockResolvedValue({ ...tag, name: "Engineering" });
    const listed = await GET(request("GET"));
    expect(listed.headers.get("cache-control")).toBe("private, no-store");
    expect(await listed.json()).toEqual({ data: [tag] });
    const created = await POST(request("POST", JSON.stringify({ name: tag.name, color: "#123ABC" })));
    expect(created.status).toBe(201);
    expect(mocks.create).toHaveBeenCalledWith("admin-1", { name: tag.name, color: "#123ABC" });
    const changed = await PATCH(request("PATCH", JSON.stringify({ name: "Engineering" })), context());
    expect(await changed.json()).toMatchObject({ data: { slug: "robotics", name: "Engineering" } });
    expect(mocks.update).toHaveBeenCalledWith(id, { name: "Engineering" });
  });

  it.each(["deleted", "deactivated"] as const)("uses the correct notice when a tag is %s", async (action) => {
    mocks.remove.mockResolvedValue({ tag, action });
    const response = await DELETE(request("DELETE"), context());
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ data: { action }, message: expect.stringContaining(`"${tag.name}" ${action}`) });
  });

  it("rejects invalid identifiers and malformed mutation payloads before calling the service", async () => {
    expect((await PATCH(request("PATCH", "{}"), context("not-a-uuid"))).status).toBe(400);
    expect((await DELETE(request("DELETE"), context("not-a-uuid"))).status).toBe(400);
    expect((await PATCH(request("PATCH", "bad JSON"), context())).status).toBe(400);
    expect((await POST(request("POST", "bad JSON"))).status).toBe(400);
    expect(mocks.update).not.toHaveBeenCalled();
    expect(mocks.remove).not.toHaveBeenCalled();
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it("preserves taxonomy conflict codes and refuses changes to a protected system tag", async () => {
    mocks.create.mockRejectedValue(new TagTaxonomyError(409, "TAG_EXISTS", "Name already exists."));
    mocks.remove.mockRejectedValue(new TagTaxonomyError(409, "SYSTEM_TAG_PROTECTED", "The system tag cannot be deleted."));
    const duplicate = await POST(request("POST", JSON.stringify({ name: "Robotics" })));
    expect(duplicate.status).toBe(409);
    expect(await duplicate.json()).toMatchObject({ error: { code: "TAG_EXISTS" } });
    const denied = await DELETE(request("DELETE"), context());
    expect(denied.status).toBe(409);
    expect(await denied.json()).toMatchObject({ error: { code: "SYSTEM_TAG_PROTECTED" } });
  });

  it("returns authorization failures before accepting listing or mutation requests", async () => {
    mocks.authorize.mockImplementation(async () => ({ response: privateJsonError(403, "FORBIDDEN", "Administrator required.") }));
    const responses = await Promise.all([
      GET(request("GET")), POST(request("POST", "{}")), PATCH(request("PATCH", "{}"), context()), DELETE(request("DELETE"), context()),
    ]);
    expect(responses.map((response) => response.status)).toEqual([403, 403, 403, 403]);
    for (const service of [mocks.list, mocks.create, mocks.update, mocks.remove]) expect(service).not.toHaveBeenCalled();
  });
});
