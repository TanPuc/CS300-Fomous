import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FeedFetchRun } from "@/database/schema";
import { FeedPipelineService } from "../feedPipelineService";

const mocks = vi.hoisted(() => ({
  fsExists: vi.fn(), spawn: vi.fn(), spawnSync: vi.fn(),
  createFeedFetchCheckpoint: vi.fn(), createFeedFetchRun: vi.fn(), failFeedFetchRun: vi.fn(),
  findActiveFeedFetchRunBySite: vi.fn(), findFeedFetchCheckpointById: vi.fn(),
  findFeedFetchCheckpointByTime: vi.fn(), findFeedFetchRunById: vi.fn(),
  hardDeleteFeedFetchCheckpoint: vi.fn(), listFeedFetchCheckpoints: vi.fn(),
  listFeedFetchErrors: vi.fn(), listFeedFetchRuns: vi.fn(), updateFeedFetchCheckpoint: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("node:child_process", () => ({ spawn: mocks.spawn, spawnSync: mocks.spawnSync }));
vi.mock("node:fs", () => ({ default: { existsSync: mocks.fsExists } }));
vi.mock("@/database", () => mocks);
vi.mock("../feedReviewService", () => ({
  FeedStateError: class extends Error {
    constructor(public code: string, message: string) { super(message); }
  },
  FeedValidationError: class extends Error {},
}));

const actor = { id: "admin-1" };
const date = new Date("2026-12-20T00:00:00Z");
const run: FeedFetchRun = {
  id: "run-1", clubId: null, sourceSite: "fbb", runType: "full", status: "queued", triggeredBy: actor.id,
  scheduledAt: null, startedAt: date, finishedAt: null, itemsFetched: 0, eventsExtracted: 0, errorMessage: null, summary: null,
};
const checkpoint = { id: "checkpoint-1", fetchTime: "07:00:00", isActive: true, createdAt: date, updatedAt: date };
function childProcess() {
  return Object.assign(new EventEmitter(), { stdout: new PassThrough(), stderr: new PassThrough(), kill: vi.fn() });
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("PIPELINE_PYTHON", "fixture-python");
  mocks.spawnSync.mockReturnValue({ status: 0 });
  mocks.createFeedFetchRun.mockResolvedValue(run);
  mocks.failFeedFetchRun.mockResolvedValue(null);
});
afterEach(() => vi.unstubAllEnvs());

describe("FeedPipelineService", () => {
  it("clamps an oversized request, starts a tracked process, and cancels it", async () => {
    const child = childProcess();
    mocks.spawn.mockReturnValue(child);
    mocks.findFeedFetchRunById.mockResolvedValue(run);
    mocks.failFeedFetchRun.mockResolvedValue({ ...run, status: "failed", finishedAt: date, errorMessage: "Cancelled by administrator." });
    await expect(FeedPipelineService.triggerRun(actor, { site: " fbb ", mode: " full ", limit: 1000 })).resolves.toMatchObject({
      id: run.id, status: "queued", startedAt: date.toISOString(),
    });
    expect(mocks.spawn).toHaveBeenCalledWith("fixture-python", ["-m", "run_feed", "--site", "fbb", "--mode", "full", "--limit", "100", "--run-id", run.id], expect.objectContaining({ env: expect.objectContaining({ PYTHONUTF8: "1" }) }));
    await expect(FeedPipelineService.triggerRun(actor, { site: "bogus" })).rejects.toThrow("Unsupported feed source site.");
    await expect(FeedPipelineService.triggerRun(actor, { mode: "bogus" })).rejects.toThrow("Unsupported pipeline mode.");
    await expect(FeedPipelineService.cancelRun(run.id)).resolves.toMatchObject({ status: "failed", finishedAt: date.toISOString() });
    expect(child.kill).toHaveBeenCalledWith("SIGTERM");
  });

  it("reclaims an orphaned old run, then records a spawned process failure with stderr", async () => {
    mocks.findActiveFeedFetchRunBySite.mockResolvedValue({ ...run, id: "orphan", startedAt: new Date(Date.now() - 120_000) });
    mocks.findFeedFetchRunById.mockResolvedValue(run);
    const child = childProcess();
    mocks.spawn.mockReturnValue(child);
    await FeedPipelineService.triggerRun(actor, { limit: Number.NaN });
    expect(mocks.failFeedFetchRun).toHaveBeenCalledWith("orphan", expect.stringContaining("server restarted"));
    expect(mocks.spawn.mock.lastCall?.[1]).toEqual(expect.arrayContaining(["--limit", "20"]));
    child.stderr.write("source unavailable\nsource timed out\n");
    child.emit("close", 1, null);
    await vi.waitFor(() => expect(mocks.failFeedFetchRun).toHaveBeenCalledWith(run.id, expect.stringContaining("source unavailable | source timed out")));
  });

  it("rejects overlapping runs before probing Python and reports missing packages without queuing", async () => {
    mocks.findActiveFeedFetchRunBySite.mockResolvedValueOnce({ ...run, startedAt: new Date() });
    await expect(FeedPipelineService.triggerRun(actor, { site: "fbb" })).rejects.toMatchObject({ code: "RUN_IN_PROGRESS" });
    expect(mocks.spawnSync).not.toHaveBeenCalled();
    mocks.spawnSync.mockImplementation((_cmd, args: string[]) => args.includes("--version")
      ? { status: 0 } : { status: 1, stderr: "ModuleNotFoundError: requests" });
    await expect(FeedPipelineService.triggerRun(actor, { site: "fbb" })).rejects.toThrow(/missing required pipeline packages/);
    expect(mocks.createFeedFetchRun).not.toHaveBeenCalled();
  });

  it("starts SQLite import only when staging exists and records launch errors", async () => {
    await expect(FeedPipelineService.triggerRun(actor, { action: "sqlite_import" })).rejects.toThrow("No local SQLite file");
    mocks.fsExists.mockReturnValue(true);
    mocks.createFeedFetchRun.mockResolvedValue({ ...run, sourceSite: "sqlite_import", runType: "sqlite_import" });
    const child = childProcess();
    mocks.spawn.mockReturnValue(child);
    await expect(FeedPipelineService.triggerRun(actor, { action: "sqlite_import" })).resolves.toMatchObject({ runType: "sqlite_import" });
    expect(mocks.spawn.mock.lastCall?.[1]).toEqual(["-m", "sync_sqlite", "--sqlite", "data/retrieval.db", "--run-id", run.id]);
    child.emit("error", new Error("fixture launch failed"));
    await vi.waitFor(() => expect(mocks.failFeedFetchRun).toHaveBeenCalledWith(run.id, expect.stringContaining("fixture launch failed")));
  });

  it("maps pagination and dates for run and error history", async () => {
    const page = { page: 2, limit: 10, total: 20, totalPages: 2 };
    mocks.listFeedFetchRuns.mockResolvedValue({ ...page, items: [{ ...run, status: "succeeded", finishedAt: date }] });
    mocks.listFeedFetchErrors.mockResolvedValue({ ...page, items: [{ id: "error-1", runId: run.id, sourceSite: "fbb", url: "https://example.test/feed", error: "timeout", attemptedAt: date }] });
    await expect(FeedPipelineService.listRuns({ sourceSite: "all", page: 2, limit: 10 })).resolves.toMatchObject({
      data: [{ status: "succeeded", finishedAt: date.toISOString() }], meta: page,
    });
    expect(mocks.listFeedFetchRuns).toHaveBeenCalledWith({ sourceSite: undefined, page: 2, limit: 10 });
    await expect(FeedPipelineService.listErrors({ sourceSite: "fbb", page: 2, limit: 10 })).resolves.toMatchObject({
      data: [{ error: "timeout", attemptedAt: date.toISOString() }], meta: page,
    });
  });

  it("validates, round-trips, and removes checkpoint settings", async () => {
    await expect(FeedPipelineService.createCheckpoint(actor, "24:00")).rejects.toThrow("Enter a valid 24-hour time");
    mocks.findFeedFetchCheckpointByTime.mockResolvedValueOnce(checkpoint);
    await expect(FeedPipelineService.createCheckpoint(actor, "07:00")).rejects.toMatchObject({ code: "CHECKPOINT_EXISTS" });
    mocks.createFeedFetchCheckpoint.mockResolvedValue(checkpoint);
    await expect(FeedPipelineService.createCheckpoint(actor, " 07:00 ")).resolves.toMatchObject({ fetchTime: "07:00", isActive: true });
    expect(mocks.createFeedFetchCheckpoint).toHaveBeenCalledWith({ fetchTime: "07:00:00", isActive: true, createdBy: actor.id });
    mocks.findFeedFetchCheckpointById.mockResolvedValue(checkpoint);
    mocks.updateFeedFetchCheckpoint.mockResolvedValue({ ...checkpoint, fetchTime: "23:59:00", isActive: false });
    await expect(FeedPipelineService.updateCheckpoint(checkpoint.id, { fetchTime: "23:59", isActive: false })).resolves.toMatchObject({ fetchTime: "23:59", isActive: false });
    expect(mocks.updateFeedFetchCheckpoint).toHaveBeenCalledWith(checkpoint.id, { fetchTime: "23:59:00", isActive: false });
    mocks.listFeedFetchCheckpoints.mockResolvedValue({ items: [checkpoint] });
    await expect(FeedPipelineService.listCheckpoints()).resolves.toMatchObject([{ fetchTime: "07:00" }]);
    await expect(FeedPipelineService.deleteCheckpoint(checkpoint.id)).rejects.toMatchObject({ code: "CHECKPOINT_NOT_FOUND" });
    mocks.hardDeleteFeedFetchCheckpoint.mockResolvedValue(checkpoint);
    await expect(FeedPipelineService.deleteCheckpoint(checkpoint.id)).resolves.toBeUndefined();
  });
});
