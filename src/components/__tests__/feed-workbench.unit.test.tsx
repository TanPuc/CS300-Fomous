// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FeedReviewDetailDto } from "@/lib/feed/types";
import { club, tag } from "../../../tests/unit/event-fixtures";
import FeedReviewWorkbench from "../admin/FeedReviewWorkbench";
import "../../../tests/unit/dialog";

const router = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router, useSearchParams: () => new URLSearchParams("status=pending&sourceSite=fbb") }));

const url = "https://example.test/workshop";
const time = "2026-12-28T00:00:00Z";
const pending: FeedReviewDetailDto = {
  id: "pending-1", postUrl: url, contentHash: "hash", promptVersion: "v2", isEvent: true, llmReason: "Workshop announcement", eventType: "workshop",
  title: "Campus workshop", description: "Bring a laptop", bannerUrl: null, startAt: "2099-01-02T02:00:00Z", endAt: "2099-01-02T03:00:00Z",
  registrationDeadline: null, locationName: "Lab A", locationAddress: null, meetingUrl: null, registrationUrl: null,
  extractedTags: ["robotics"], clubId: club.id, tagIds: [], suggestedTagIds: [tag.id], capacity: 30, drlPoints: null, drlCategory: null,
  reviewStatus: "pending", reviewedBy: null, reviewedAt: null, reviewNote: null, publishedEventId: null, publishedEventSlug: null, publishedEventStatus: null,
  editedBy: null, editedAt: null, createdAt: time, updatedAt: time,
  rawPost: { url, sourceSite: "fbb", title: "Original workshop", publishedRaw: null, publishedAt: null, bodyText: "Host: Robotics Club", bodyHtml: null,
    imageUrls: [], outboundLinks: ["https://example.test/signup"], sourceNote: "Faculty news", tags: ["workshop"], sitemapLastmod: null, contentHash: "hash", fetchedAt: time },
  readiness: { isReady: true, fieldErrors: {}, issues: [] }, duplicates: [], neighbors: { index: 2, total: 4, prevId: "prev-1", nextId: "next-1" },
  clubs: [club], tags: [tag],
};
const fetchApi = vi.fn<(url: string, options?: RequestInit) => Promise<Response>>();
const response = (data: FeedReviewDetailDto) => Response.json({ data });
const error = (message: string) => Response.json({ error: { message } }, { status: 409 });
const button = (name: string) => screen.getByRole("button", { name });

beforeEach(() => {
  fetchApi.mockReset();
  router.push.mockReset();
  vi.stubGlobal("fetch", fetchApi);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("FeedReviewWorkbench", () => {
  it("shows the original source, validates edits, and saves normalized draft fields before approval", async () => {
    const updated = { ...pending, title: "Updated workshop", locationName: "Lab C" };
    let saves = 0;
    fetchApi.mockImplementation(async (path, options) => {
      if (path.endsWith("/approve")) return response({ ...updated, reviewStatus: "approved", publishedEventId: "event-1", publishedEventStatus: "draft" });
      if (options?.method === "PATCH") return saves++ === 0 ? error("A newer version exists") : response(updated);
      return response(pending);
    });
    render(<FeedReviewWorkbench itemId={pending.id} />);
    const raw = await screen.findByRole("region", { name: "Raw scraped information" });
    expect(within(raw).getByText("Original workshop")).toBeTruthy();
    fireEvent.click(button("Compact Preview"));
    fireEvent.click(button("Edit Fields"));
    fireEvent.change(document.getElementById("feed-edit-title")!, { target: { value: "  Updated workshop  " } });
    fireEvent.change(document.getElementById("feed-edit-loc-name")!, { target: { value: "  Lab C  " } });
    fireEvent.click(button("Save Edits"));
    expect(await screen.findByText("A newer version exists")).toBeTruthy();
    fireEvent.click(button("Save Edits"));
    expect(await screen.findByText("Edits saved to staging.")).toBeTruthy();
    const save = fetchApi.mock.lastCall?.[1];
    expect(JSON.parse(String(save?.body))).toMatchObject({ title: "Updated workshop", locationName: "Lab C", tagIds: [tag.id], capacity: 30 });
    fireEvent.click(button("Approve as Draft"));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/admin/feed-review/next-1?status=pending&sourceSite=fbb"));
    expect(fetchApi).toHaveBeenLastCalledWith(`/api/admin/feed/items/${pending.id}/approve`, expect.objectContaining({
      method: "POST", body: expect.stringContaining('"mode":"draft"'),
    }));
  });

  it("records an optional disapproval note and can restore an item to pending review", async () => {
    const reviewNote = "Not a student event";
    fetchApi.mockImplementation(async (path) => path.endsWith("/reject")
      ? response({ ...pending, reviewStatus: "rejected", reviewNote, neighbors: { ...pending.neighbors, nextId: null } })
      : response({ ...pending, neighbors: { ...pending.neighbors, nextId: null } }));
    render(<FeedReviewWorkbench itemId={pending.id} />);
    fireEvent.click(await screen.findByRole("button", { name: "Disapprove" }));
    const dialog = within(screen.getByRole("dialog", { name: "Disapprove extracted item" }));
    const confirm = dialog.getByRole("button", { name: "Confirm Disapprove" });
    fireEvent.click(dialog.getByRole("button", { name: "Not an event announcement" }));
    expect((dialog.getByLabelText("Reason (optional)") as HTMLTextAreaElement).value).toBe("Not an event announcement");
    fireEvent.change(document.getElementById("feed-reject-reason")!, { target: { value: reviewNote } });
    fireEvent.click(confirm);
    expect(await screen.findByText("Item marked as disapproved.")).toBeTruthy();
    expect(fetchApi).toHaveBeenLastCalledWith(`/api/admin/feed/items/${pending.id}/reject`, expect.objectContaining({ method: "POST", body: JSON.stringify({ reason: reviewNote }) }));
    fireEvent.click(button("Restore to Pending"));
    expect(await screen.findByText("Restored item to pending review.")).toBeTruthy();
    expect(router.push).not.toHaveBeenCalled();
  });

  it("repairs a missing schedule and saves event details prepared in the preview editor", async () => {
    const incomplete = { ...pending, startAt: null, endAt: null };
    fetchApi.mockImplementation(async (_path, options) => options?.method === "PATCH" ? response(pending) : response(incomplete));
    render(<FeedReviewWorkbench itemId={pending.id} />);
    fireEvent.click(await screen.findByRole("button", { name: "Fix in Edit Fields" }));
    const updateField = (id: string, value: string) => fireEvent.change(
      document.getElementById(`feed-edit-${id}`)!, { target: { value } },
    );
    const end = () => (document.getElementById("feed-edit-end") as HTMLInputElement).value;
    updateField("start", "2099-01-02T10:00");
    fireEvent.click(button("+2h"));
    expect(end()).toBe("2099-01-02T12:00");
    fireEvent.click(button("+3h"));
    expect(end()).toBe("2099-01-02T13:00");
    fireEvent.click(button("End of day"));
    expect(end()).toBe("2099-01-02T23:59");
    updateField("description", "Hands-on robotics practice");
    updateField("deadline", "2099-01-02T09:00");
    updateField("capacity", "42");
    updateField("loc-addr", "Campus North");
    updateField("meet-url", "https://example.test/meeting");
    updateField("reg-url", "https://example.test/register");
    updateField("banner", "https://example.test/banner.png");
    fireEvent.click(button(tag.name));
    expect(button(tag.name).getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(button(tag.name));
    fireEvent.click(button("Save Edits"));
    expect(await screen.findByText("Edits saved to staging.")).toBeTruthy();
    const payload = JSON.parse(String(fetchApi.mock.lastCall?.[1]?.body));
    expect(payload).toMatchObject({
      description: "Hands-on robotics practice", startAt: "2099-01-02T03:00:00.000Z", endAt: "2099-01-02T16:59:00.000Z",
      registrationDeadline: "2099-01-02T02:00:00.000Z", capacity: 42,
      locationAddress: "Campus North", meetingUrl: "https://example.test/meeting",
      registrationUrl: "https://example.test/register", bannerUrl: "https://example.test/banner.png", tagIds: [tag.id],
    });
  });

  it("protects unsaved edits when navigating by button or keyboard shortcut", async () => {
    fetchApi.mockImplementation(async () => response(pending));
    const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    render(<FeedReviewWorkbench itemId={pending.id} />);
    fireEvent.click(await screen.findByRole("button", { name: "Edit Fields" }));
    fireEvent.change(document.getElementById("feed-edit-title")!, { target: { value: "Unsaved workshop title" } });
    fireEvent.click(button("‹ Prev"));
    expect(confirm).toHaveBeenCalledOnce();
    expect(router.push).not.toHaveBeenCalled();
    fireEvent.keyDown(window, { key: "]", altKey: true });
    expect(router.push).toHaveBeenCalledWith("/admin/feed-review/next-1?status=pending&sourceSite=fbb");
    expect(fetchApi.mock.calls.some(([, request]) => request?.method === "PATCH")).toBe(false);
  });

  it("promotes a non-event using the source title, poster, and outbound registration link", async () => {
    const poster = "https://example.test/poster.png";
    const source = { ...pending.rawPost, imageUrls: [poster], bodyHtml: "<p>Bring a laptop.</p>" };
    const incomplete = { ...pending, title: null, isEvent: false, rawPost: source };
    fetchApi.mockImplementation(async (_url, request) => request?.method === "PATCH"
      ? response({ ...pending, title: source.title, bannerUrl: poster })
      : response(incomplete));
    render(<FeedReviewWorkbench itemId={pending.id} />);
    fireEvent.click(await screen.findByRole("button", { name: "Promote to Event" }));
    expect((document.getElementById("feed-edit-title") as HTMLInputElement).value).toBe(source.title);
    fireEvent.click(button("Raw HTML"));
    expect(screen.getByText("<p>Bring a laptop.</p>")).toBeTruthy();
    fireEvent.click(button("Zoom"));
    const lightbox = within(screen.getByRole("dialog", { name: "Poster full-resolution preview" }));
    expect(lightbox.getByRole("link", { name: /Open image/ }).getAttribute("href")).toBe(poster);
    fireEvent.click(lightbox.getByRole("button", { name: "Set as Event Banner" }));
    expect(button("Active Banner")).toBeTruthy();
    fireEvent.click(button("→ Use as Reg URL"));
    fireEvent.click(button("→ Use as Meet URL"));
    fireEvent.click(button("Save Edits"));
    expect(await screen.findByText("Edits saved to staging.")).toBeTruthy();
    expect(JSON.parse(String(fetchApi.mock.lastCall?.[1]?.body))).toMatchObject({
      isEvent: true, title: source.title, bannerUrl: poster,
      registrationUrl: source.outboundLinks[0], meetingUrl: source.outboundLinks[0],
    });
  });
});
