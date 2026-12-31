import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Tag } from "@/database/schema";
import { createAdminTag, deleteOrDeactivateAdminTag, listAdminTags, SYSTEM_DRL_COLOR, updateAdminTag } from "../admin-tags";

const mocks = vi.hoisted(() => ({ select: vi.fn(), insert: vi.fn(), update: vi.fn(), remove: vi.fn(), findTagById: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/database", async () => ({ ...(await import("@/database/schema")), findTagById: mocks.findTagById, hardDeleteTag: mocks.remove }));
vi.mock("@/server/db", () => ({ db: { select: mocks.select, insert: mocks.insert, update: mocks.update, delete: mocks.remove } }));

const time = new Date("2026-12-28T00:00:00Z");
const custom: Tag = { id: "tag-1", slug: "robotics", name: "Robotics", color: "#123456", description: null, isActive: true,
  isSystem: false, createdBy: "admin", createdAt: time, updatedAt: time };

function selectRows(rows: object[]) {
  const result = Promise.resolve(rows);
  return Object.assign(result, {
    from: () => result, where: () => result, limit: () => result,
    orderBy: () => result, groupBy: () => result, innerJoin: () => result,
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.findTagById.mockResolvedValue(custom);
  mocks.select.mockImplementation(() => selectRows([]));
});

describe("admin tag taxonomy service", () => {
  it("prioritizes the system tag and reports active usage without leaking the stored system color", async () => {
    mocks.select.mockReturnValueOnce(selectRows([custom, { ...custom, id: "drl", slug: "drl", name: "DRL" }]));
    mocks.select.mockReturnValueOnce(selectRows([{ tagId: custom.id, value: "2" }]));
    mocks.select.mockReturnValueOnce(selectRows([{ tagId: custom.id, value: "3" }]));
    await expect(listAdminTags()).resolves.toMatchObject([
      { id: "drl", isSystem: true, color: SYSTEM_DRL_COLOR },
      { id: custom.id, isSystem: false, eventCount: 2, subscriberCount: 3, updatedAt: time.toISOString() },
    ]);
  });

  it("normalizes name, slug, color, and description before inserting a custom tag", async () => {
    const values = vi.fn(() => ({ returning: async () => [custom] }));
    mocks.insert.mockReturnValue({ values });
    await expect(createAdminTag("admin", { name: "  Robotics  ", description: "   ", color: "#123abc" })).resolves.toMatchObject({ name: "Robotics" });
    expect(values).toHaveBeenCalledWith({ name: "Robotics", slug: "robotics", description: null, color: "#123ABC", isActive: true, isSystem: false, createdBy: "admin" });
  });

  it("rejects invalid input and name collisions before writing", async () => {
    await expect(createAdminTag("admin", { name: "", color: "red", description: "x".repeat(301) })).rejects.toMatchObject({
      code: "VALIDATION_ERROR", fieldErrors: expect.objectContaining({ name: expect.any(String), color: expect.any(String), description: expect.any(String) }),
    });
    mocks.select.mockReturnValueOnce(selectRows([custom]));
    await expect(createAdminTag("admin", { name: "robotics" })).rejects.toMatchObject({ code: "TAG_EXISTS" });
    expect(mocks.insert).not.toHaveBeenCalled();
  });

  it("protects the fixed system tag and rejects missing IDs", async () => {
    mocks.findTagById.mockResolvedValueOnce({ ...custom, isSystem: true }).mockResolvedValueOnce({ ...custom, slug: "drl" }).mockResolvedValueOnce(null);
    await expect(updateAdminTag(custom.id, { isActive: false })).rejects.toMatchObject({ code: "SYSTEM_TAG_PROTECTED" });
    await expect(deleteOrDeactivateAdminTag(custom.id)).rejects.toMatchObject({ code: "SYSTEM_TAG_PROTECTED" });
    await expect(updateAdminTag("missing", { name: "Other" })).rejects.toMatchObject({ code: "TAG_NOT_FOUND" });
    expect(mocks.update).not.toHaveBeenCalled();
    expect(mocks.remove).not.toHaveBeenCalled();
  });

  it("updates valid editable fields while preserving the published slug", async () => {
    const updated = { ...custom, name: "Engineering", color: null, isActive: false };
    const set = vi.fn(() => ({ where: () => ({ returning: async () => [updated] }) }));
    mocks.update.mockReturnValue({ set });
    await expect(updateAdminTag(custom.id, { name: " Engineering ", color: null, isActive: false })).resolves.toMatchObject({
      name: "Engineering", slug: custom.slug, isActive: false,
    });
    expect(set).toHaveBeenCalledWith({ name: "Engineering", color: null, isActive: false });
  });

  it.each([true, false])("deactivates referenced tags and deletes unreferenced tags (%s)", async (inUse) => {
    mocks.select.mockReturnValueOnce(selectRows(inUse ? [{ tagId: custom.id, value: 1 }] : []));
    mocks.select.mockReturnValueOnce(selectRows([]));
    mocks.select.mockReturnValueOnce(selectRows([{ value: inUse ? 1 : 0 }]));
    const set = vi.fn(() => ({ where: () => ({ returning: async () => [{ ...custom, isActive: false }] }) }));
    mocks.update.mockReturnValue({ set });
    mocks.remove.mockResolvedValue(custom);
    await expect(deleteOrDeactivateAdminTag(custom.id)).resolves.toMatchObject({
      action: inUse ? "deactivated" : "deleted", affectedEventCount: inUse ? 1 : 0, affectedSubscriberCount: 0,
    });
    if (inUse) expect(set).toHaveBeenCalledWith({ isActive: false });
    else expect(mocks.remove).toHaveBeenCalledOnce();
  });
});
