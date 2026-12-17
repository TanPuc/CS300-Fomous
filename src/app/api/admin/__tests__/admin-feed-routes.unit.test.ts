import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET as getQueueRoute } from "@/app/api/admin/feed/items/route";
import { GET as getItemRoute, PATCH as patchItemRoute } from "@/app/api/admin/feed/items/[id]/route";
import { POST as approveItemRoute } from "@/app/api/admin/feed/items/[id]/approve/route";
import { POST as runsPostRoute } from "@/app/api/admin/feed/runs/route";
import { POST as checkpointsPostRoute } from "@/app/api/admin/feed/checkpoints/route";

const mocks = vi.hoisted(() => ({
  getAuthContext: vi.fn(),
  listQueue: vi.fn(),
  getReviewDetail: vi.fn(),
  saveEdits: vi.fn(),
  approveItem: vi.fn(),
  triggerRun: vi.fn(),
  createCheckpoint: vi.fn(),
}));

vi.mock("@/lib/current-user", () => ({
  getAuthContext: mocks.getAuthContext,
}));

vi.mock("@/server/feed/feedReviewService", () => ({
  FeedReviewService: {
    listQueue: mocks.listQueue,
    getReviewDetail: mocks.getReviewDetail,
    saveEdits: mocks.saveEdits,
    approveItem: mocks.approveItem,
  },
  FeedNotFoundError: class extends Error {},
  FeedValidationError: class extends Error {},
  FeedStateError: class extends Error {},
}));

vi.mock("@/server/feed/feedPipelineService", () => ({
  FeedPipelineService: {
    triggerRun: mocks.triggerRun,
    createCheckpoint: mocks.createCheckpoint,
  },
}));

const itemId = "91b4972b-acef-4c19-b713-340c729bfb83";
const adminId = "6bfa812d-9ca0-4bd8-8cb5-55add47c9178";

function asAdmin() {
  mocks.getAuthContext.mockResolvedValue({
    status: "active",
    role: "platform_admin",
    user: { id: adminId, role: "platform_admin", fullName: "Admin", email: "a@hcmus.edu.vn", active: true },
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.getAuthContext.mockResolvedValue({ status: "guest", role: "guest" });
});

describe("Admin feed API routes", () => {
  it("enforces platform_admin RBAC on queue and trigger endpoints", async () => {
    const guestRes = await getQueueRoute(
      new NextRequest("http://localhost/api/admin/feed/items"),
    );
    expect(guestRes.status).toBe(401);

    mocks.getAuthContext.mockResolvedValueOnce({
      status: "active",
      role: "student",
      user: { id: adminId },
    });
    const studentRes = await runsPostRoute(
      new NextRequest("http://localhost/api/admin/feed/runs", {
        method: "POST",
        body: JSON.stringify({ site: "fbb", mode: "full" }),
      }),
    );
    expect(studentRes.status).toBe(403);
    expect(mocks.triggerRun).not.toHaveBeenCalled();
  });

  it("validates UUID on item endpoints and forwards valid payloads", async () => {
    asAdmin();

    const badRes = await getItemRoute(
      new NextRequest("http://localhost/api/admin/feed/items/not-a-uuid"),
      { params: Promise.resolve({ id: "not-a-uuid" }) },
    );
    expect(badRes.status).toBe(400);

    mocks.listQueue.mockResolvedValueOnce({ data: [], counts: {}, meta: { total: 0, page: 1, limit: 15, totalPages: 0 } });
    const listRes = await getQueueRoute(
      new NextRequest("http://localhost/api/admin/feed/items?status=needs_attention&sourceSite=fbb"),
    );
    expect(listRes.status).toBe(200);
    expect(mocks.listQueue).toHaveBeenCalledWith(
      expect.objectContaining({ status: "needs_attention", sourceSite: "fbb" }),
    );

    mocks.saveEdits.mockResolvedValueOnce({ id: itemId });
    const patchRes = await patchItemRoute(
      new NextRequest(`http://localhost/api/admin/feed/items/${itemId}`, {
        method: "PATCH",
        body: JSON.stringify({ title: "Updated Title" }),
      }),
      { params: Promise.resolve({ id: itemId }) },
    );
    expect(patchRes.status).toBe(200);

    mocks.approveItem.mockResolvedValueOnce({
      detail: { id: itemId },
      eventId: "evt-1",
      eventSlug: "updated-title",
    });
    const approveRes = await approveItemRoute(
      new NextRequest(`http://localhost/api/admin/feed/items/${itemId}/approve`, {
        method: "POST",
        body: JSON.stringify({ mode: "draft" }),
      }),
      { params: Promise.resolve({ id: itemId }) },
    );
    expect(approveRes.status).toBe(200);
    expect(mocks.approveItem).toHaveBeenCalledWith(
      itemId,
      expect.objectContaining({ id: adminId }),
      expect.objectContaining({ mode: "draft" }),
    );
  });

  it("returns 201 when creating checkpoint and 202 when triggering run", async () => {
    asAdmin();

    mocks.triggerRun.mockResolvedValueOnce({ id: "run-1", status: "queued" });
    const runRes = await runsPostRoute(
      new NextRequest("http://localhost/api/admin/feed/runs", {
        method: "POST",
        body: JSON.stringify({ site: "fbb", mode: "full", limit: 10 }),
      }),
    );
    expect(runRes.status).toBe(202);

    mocks.createCheckpoint.mockResolvedValueOnce({ id: "cp-1", fetchTime: "08:00" });
    const cpRes = await checkpointsPostRoute(
      new NextRequest("http://localhost/api/admin/feed/checkpoints", {
        method: "POST",
        body: JSON.stringify({ fetchTime: "08:00" }),
      }),
    );
    expect(cpRes.status).toBe(201);
  });
});
