import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { privateJsonError } from "@/server/http";
import { FeedNotFoundError, FeedStateError, FeedValidationError } from "@/server/feed/feedReviewService";
import { GET as listCheckpoints, POST as createCheckpoint } from "../feed/checkpoints/route";
import { PATCH as updateCheckpoint, DELETE as deleteCheckpoint } from "../feed/checkpoints/[id]/route";
import { GET as listErrors } from "../feed/errors/route";
import { POST as cancelRun } from "../feed/runs/[id]/cancel/route";
import { POST as reject } from "../feed/items/[id]/reject/route";
import { POST as restore } from "../feed/items/[id]/restore/route";

const { authorize, pipeline, review } = vi.hoisted(() => ({
  authorize: vi.fn(),
  pipeline: {
    listCheckpoints: vi.fn(), createCheckpoint: vi.fn(), updateCheckpoint: vi.fn(),
    deleteCheckpoint: vi.fn(), listErrors: vi.fn(), cancelRun: vi.fn(),
  },
  review: { rejectItem: vi.fn(), restoreItem: vi.fn() },
}));
vi.mock("server-only", () => ({}));
vi.mock("@/server/authorization", () => ({ requireApiRole: authorize }));
vi.mock("@/server/feed/feedPipelineService", () => ({ FeedPipelineService: pipeline }));
vi.mock("@/server/feed/feedReviewService", async (original) => ({
  ...(await original<typeof import("@/server/feed/feedReviewService")>()),
  FeedReviewService: review,
}));

const id = "11111111-1111-4111-8111-111111111111";
const admin = { id: "admin-1", role: "platform_admin" };
const context = (value = id) => ({ params: Promise.resolve({ id: value }) });
const request = (method: string, suffix = "", body?: string) =>
  new NextRequest(`http://example.test/api/admin/feed${suffix}`, { method, body });

beforeEach(() => {
  vi.resetAllMocks();
  authorize.mockResolvedValue({ context: { user: admin } });
});

describe("administrative feed routes", () => {
  it("lists and creates checkpoints and passes an exact schedule update to the service", async () => {
    const checkpoint = { id, fetchTime: "07:45", isActive: true };
    pipeline.listCheckpoints.mockResolvedValue([checkpoint]);
    pipeline.createCheckpoint.mockResolvedValue(checkpoint);
    pipeline.updateCheckpoint.mockResolvedValue({ ...checkpoint, isActive: false });
    const listed = await listCheckpoints(request("GET"));
    expect(listed.headers.get("cache-control")).toBe("private, no-store");
    expect(await listed.json()).toEqual({ data: [checkpoint] });
    const created = await createCheckpoint(request("POST", "", '{"fetchTime":"07:45"}'));
    expect(created.status).toBe(201);
    expect(await created.json()).toEqual({ data: checkpoint });
    expect(pipeline.createCheckpoint).toHaveBeenCalledWith(admin, "07:45");
    const changed = await updateCheckpoint(request("PATCH", "", '{"isActive":false}'), context());
    expect(await changed.json()).toMatchObject({ data: { id, isActive: false } });
    expect(pipeline.updateCheckpoint).toHaveBeenCalledWith(id, { isActive: false });
    expect(await (await deleteCheckpoint(request("DELETE"), context())).json()).toEqual({ deleted: true });
    expect(pipeline.deleteCheckpoint).toHaveBeenCalledWith(id);
  });

  it("paginates feed errors using a bounded page size and sensible defaults", async () => {
    const result = { data: [{ id, error: "HTTP 503" }], meta: { total: 1 } };
    pipeline.listErrors.mockResolvedValue(result);
    const response = await listErrors(request("GET", "?sourceSite=fbb&limit=100&page=2"));
    expect(await response.json()).toEqual(result);
    expect(pipeline.listErrors).toHaveBeenLastCalledWith({ sourceSite: "fbb", limit: 50, page: 2 });
    await listErrors(request("GET", "?limit=invalid&page=0"));
    expect(pipeline.listErrors).toHaveBeenLastCalledWith({ sourceSite: undefined, limit: 20, page: 1 });
  });

  it("cancels a queued run and records a rejection reason before restoring a review candidate", async () => {
    pipeline.cancelRun.mockResolvedValue({ id, status: "cancelled" });
    review.rejectItem.mockResolvedValue({ id, reviewStatus: "rejected" });
    review.restoreItem.mockResolvedValue({ id, reviewStatus: "pending" });
    const stopped = await cancelRun(request("POST"), context());
    expect(await stopped.json()).toEqual({ data: { id, status: "cancelled" } });
    expect(pipeline.cancelRun).toHaveBeenCalledWith(id);
    const rejected = await reject(request("POST", "", '{"reason":"Outside campus scope"}'), context());
    expect(await rejected.json()).toEqual({ data: { id, reviewStatus: "rejected" } });
    expect(review.rejectItem).toHaveBeenCalledWith(id, admin, "Outside campus scope");
    await reject(request("POST"), context());
    expect(review.rejectItem).toHaveBeenLastCalledWith(id, admin, undefined);
    expect(await (await restore(request("POST"), context())).json()).toEqual({ data: { id, reviewStatus: "pending" } });
    expect(review.restoreItem).toHaveBeenCalledWith(id, admin);
  });

  it("rejects malformed checkpoint payloads and identifiers before performing mutations", async () => {
    const invalid = context("bad-id");
    const requests = await Promise.all([
      updateCheckpoint(request("PATCH", "", "{}"), invalid), deleteCheckpoint(request("DELETE"), invalid),
      createCheckpoint(request("POST", "", "{")), updateCheckpoint(request("PATCH", "", "{"), context()),
      cancelRun(request("POST"), invalid), reject(request("POST"), invalid), restore(request("POST"), invalid),
    ]);
    expect(requests.map(({ status }) => status)).toEqual(Array(7).fill(400));
    for (const method of [...Object.values(pipeline), ...Object.values(review)]) expect(method).not.toHaveBeenCalled();
  });

  it("maps missing items, invalid schedules, and run conflicts to their API responses", async () => {
    review.restoreItem.mockRejectedValue(new FeedNotFoundError());
    review.rejectItem.mockRejectedValue(new FeedStateError("ALREADY_PROMOTED", "Already promoted"));
    pipeline.createCheckpoint.mockRejectedValue(new FeedValidationError("Check timing", { fetchTime: "Invalid" }));
    pipeline.updateCheckpoint.mockRejectedValue(new FeedStateError("CHECKPOINT_NOT_FOUND", "Unknown schedule"));
    pipeline.deleteCheckpoint.mockRejectedValue(new FeedStateError("CHECKPOINT_NOT_FOUND", "Unknown schedule"));
    pipeline.cancelRun.mockRejectedValue(new FeedStateError("RUN_NOT_FOUND", "Unknown run"));
    pipeline.listCheckpoints.mockRejectedValue(new FeedStateError("PYTHON_UNAVAILABLE", "Runtime missing"));
    pipeline.listErrors.mockRejectedValue(new FeedStateError("PYTHON_UNAVAILABLE", "Runtime missing"));
    expect((await restore(request("POST"), context())).status).toBe(404);
    expect((await reject(request("POST"), context())).status).toBe(409);
    const invalid = await createCheckpoint(request("POST", "", "{}"));
    expect(invalid.status).toBe(400);
    expect(await invalid.json()).toMatchObject({ error: { fieldErrors: { fetchTime: "Invalid" } } });
    expect((await updateCheckpoint(request("PATCH", "", "{}"), context())).status).toBe(404);
    expect((await deleteCheckpoint(request("DELETE"), context())).status).toBe(404);
    expect((await cancelRun(request("POST"), context())).status).toBe(404);
    expect((await listCheckpoints(request("GET"))).status).toBe(503);
    expect((await listErrors(request("GET"))).status).toBe(503);
  });

  it("refuses anonymous reads and mutations", async () => {
    authorize.mockResolvedValue({ response: privateJsonError(401, "UNAUTHENTICATED", "Sign in required") });
    const responses = await Promise.all([
      listCheckpoints(request("GET")), createCheckpoint(request("POST")), listErrors(request("GET")),
      updateCheckpoint(request("PATCH"), context()), deleteCheckpoint(request("DELETE"), context()),
      cancelRun(request("POST"), context()), reject(request("POST"), context()), restore(request("POST"), context()),
    ]);
    expect(responses.map(({ status }) => status)).toEqual(Array(8).fill(401));
    for (const method of [...Object.values(pipeline), ...Object.values(review)]) expect(method).not.toHaveBeenCalled();
  });
});
