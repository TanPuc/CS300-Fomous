// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AdminFeedReviewQueue from "../admin/AdminFeedReviewQueue";
import type { FeedQueueItemDto, FeedFetchRunDto } from "@/lib/feed/types";

const time = "2026-12-28T03:00:00Z";
const item: FeedQueueItemDto = {
  id: "queue-1", title: " campus robotics seminar ", rawTitle: "Campus seminar", postUrl: "https://example.test/seminar", sourceSite: "fbb",
  isEvent: true, eventType: "Seminar", llmReason: null, bannerUrl: null, startAt: time, endAt: time,
  registrationDeadline: null, locationName: "Lab A", clubId: null, extractedTags: ["robotics"], imageCount: 1, linkCount: 2,
  reviewStatus: "pending", reviewNote: null, publishedEventId: null, editedAt: null, reviewedAt: null, createdAt: time, publishedAt: time,
  readiness: { isReady: true, issues: [], fieldErrors: {} },
};
const run: FeedFetchRunDto = { id: "run-1", clubId: null, sourceSite: "fbb", runType: "retrieve", triggeredBy: null, status: "running",
  startedAt: time, finishedAt: null, itemsFetched: 2, eventsExtracted: 0, errorMessage: null, summary: null };
const defaultCounts = { pending: 1, needsAttention: 0, approved: 0, rejected: 0, nonEvents: 0 };
const fetchApi = vi.fn<(url: string, options?: RequestInit) => Promise<Response>>();
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const respond = (data: object) => Response.json(data);

beforeEach(() => {
  fetchApi.mockReset();
  vi.stubGlobal("fetch", fetchApi);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("AdminFeedReviewQueue", () => {
  it("preserves filter and search context in the review link", async () => {
    fetchApi.mockImplementation(async (url) => url.includes("/items?")
      ? respond({ data: [item], counts: defaultCounts, meta: { total: 1, totalPages: 1 } }) : respond({ data: [] }));
    const pendingCount = vi.fn();
    render(<AdminFeedReviewQueue onStatusNotice={vi.fn()} onPendingCountChange={pendingCount} />);
    const original = await screen.findByRole("link", { name: /^Review$/ });
    expect(original.getAttribute("href")).toContain("/admin/feed-review/queue-1?status=pending");
    fireEvent.change(screen.getByLabelText(/Search/), { target: { value: " robotics " } });
    fireEvent.change(document.getElementById("feed-queue-site")!, { target: { value: "fbb" } });
    fireEvent.change(document.getElementById("feed-queue-sort")!, { target: { value: "oldest" } });
    await waitFor(() => expect(screen.getByRole("link", { name: /^Review$/ }).getAttribute("href")).toContain("sourceSite=fbb&search=robotics&sort=oldest"));
    expect(pendingCount).toHaveBeenCalledWith(1);
  });

  it("disables new runs while active and refreshes history after cancellation", async () => {
    let current = run;
    fetchApi.mockImplementation(async (url) => {
      if (url.endsWith("/cancel")) {
        current = { ...run, status: "failed", finishedAt: time, errorMessage: "Cancelled by administrator." };
        return respond({ data: current });
      }
      return respond({ data: url.includes("/runs?") ? [current] : [] });
    });
    const notice = vi.fn();
    render(<AdminFeedReviewQueue onStatusNotice={notice} onPendingCountChange={vi.fn()} />);
    expect((await screen.findByRole("button", { name: "Pipeline Running…" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(button("Stop Run"));
    await waitFor(() => expect(notice).toHaveBeenCalledWith("Stopped the active feed run."));
    expect(fetchApi).toHaveBeenCalledWith(`/api/admin/feed/runs/${run.id}/cancel`, { method: "POST" });
    expect(await screen.findByText(/Cancelled by administrator/)).toBeTruthy();
  });

  it("adds, pauses, and removes a checkpoint, then displays the fetch error details", async () => {
    let checkpoints: { id: string; fetchTime: string; isActive: boolean }[] = [];
    fetchApi.mockImplementation(async (url, options) => {
      if (url.includes("/checkpoints")) {
        if (options?.method === "POST") checkpoints = [{ id: "cp-1", fetchTime: "07:30", isActive: true }];
        if (options?.method === "PATCH") checkpoints = checkpoints.map((cp) => ({ ...cp, isActive: false }));
        if (options?.method === "DELETE") checkpoints = [];
        return respond({ data: checkpoints });
      }
      if (url.includes("/errors?")) return respond({ data: [{ id: "err-1", runId: run.id, sourceSite: "fbb", attemptedAt: time, url: item.postUrl, error: "HTTP 503" }] });
      return respond({ data: [] });
    });
    const notice = vi.fn();
    render(<AdminFeedReviewQueue onStatusNotice={notice} onPendingCountChange={vi.fn()} />);
    fireEvent.click(button(/Runs & Schedule/));
    fireEvent.change(screen.getByLabelText("Add daily time"), { target: { value: "07:30" } });
    fireEvent.click(button("Add Checkpoint"));
    fireEvent.click(await screen.findByRole("button", { name: "Pause" }));
    expect(await screen.findByText("Paused")).toBeTruthy();
    fireEvent.click(button("Remove"));
    expect(await screen.findByText("No daily checkpoints configured yet.")).toBeTruthy();
    expect(notice).toHaveBeenCalledWith("Removed checkpoint 07:30.");
    fireEvent.click(button("Fetch Errors (1)"));
    expect(screen.getByText("HTTP 503")).toBeTruthy();
  });

  it("starts the selected pipeline mode and reports an unavailable SQLite import", async () => {
    let started = false;
    fetchApi.mockImplementation(async (url, options) => {
      if (options?.method === "POST" && url.endsWith("/runs")) {
        const input = JSON.parse(String(options.body));
        if (input.action === "sqlite_import") {
          return Response.json({ error: { message: "SQLite staging file not found." } }, { status: 404 });
        }
        started = true;
        return respond({ data: { ...run, runType: "extract", status: "succeeded" } });
      }
      return respond({ data: started && url.includes("/runs?") ? [{ ...run, runType: "extract", status: "succeeded" }] : [] });
    });
    const notice = vi.fn();
    render(<AdminFeedReviewQueue onStatusNotice={notice} onPendingCountChange={vi.fn()} />);
    fireEvent.change(screen.getByLabelText("Source Website"), { target: { value: "fbb" } });
    fireEvent.change(screen.getByLabelText("Pipeline Mode"), { target: { value: "extract" } });
    fireEvent.change(screen.getByLabelText("Limit"), { target: { value: "8" } });
    fireEvent.click(button("Run"));
    await waitFor(() => expect(notice).toHaveBeenCalledWith('Started extract extraction run for "fbb".'));
    expect(fetchApi).toHaveBeenCalledWith("/api/admin/feed/runs", expect.objectContaining({
      method: "POST", body: JSON.stringify({ site: "fbb", mode: "extract", limit: 8 }),
    }));
    expect(await screen.findByText(/Last run \(fbb · extract\)/)).toBeTruthy();
    fireEvent.click(button("Import SQLite"));
    await waitFor(() => expect(notice).toHaveBeenLastCalledWith("SQLite staging file not found."));
    expect(fetchApi).toHaveBeenCalledWith("/api/admin/feed/runs", expect.objectContaining({
      method: "POST", body: JSON.stringify({ action: "sqlite_import" }),
    }));
  });

  it("recovers from a failed queue request and resets pagination when the review bucket changes", async () => {
    const incomplete = { ...item, title: null, endAt: null, readiness: { isReady: false, issues: [], fieldErrors: {} } };
    let attempts = 0;
    fetchApi.mockImplementation(async (url) => {
      if (!url.includes("/items?")) return respond({ data: [] });
      if (attempts++ === 0) return Response.json({ error: { message: "Queue unavailable" } }, { status: 503 });
      return respond({ data: [incomplete], counts: { ...defaultCounts, needsAttention: 1 }, meta: { total: 20, totalPages: 2 } });
    });
    render(<AdminFeedReviewQueue onStatusNotice={vi.fn()} onPendingCountChange={vi.fn()} />);
    expect(await screen.findByText("Queue unavailable")).toBeTruthy();
    fireEvent.click(button("Retry"));
    expect(await screen.findByText(/Page 1 of 2/)).toBeTruthy();
    fireEvent.click(button(/^Next/));
    await waitFor(() => expect(fetchApi.mock.calls.some(([url]) => url.includes("/items?") && url.includes("page=2"))).toBe(true));
    fireEvent.click(button(/^Needs Attention/i));
    await waitFor(() => expect(screen.getByRole("link", { name: "Review" }).getAttribute("href")).toContain("status=needs_attention"));
    expect(screen.getByText(/Page 1 of 2/)).toBeTruthy();
  });
});
