import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FeedExtractedEvent, FeedPost } from "@/database/schema";
import type { FeedActor } from "../feedReviewService";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({
  findFeedExtractedEventById: vi.fn(),
  countPendingFeedEvents: vi.fn(),
  countFeedReviewBuckets: vi.fn(),
  listFeedExtractedEventsWithPosts: vi.fn(),
  updateFeedExtractedEvent: vi.fn(),
  listClubs: vi.fn(),
  listTags: vi.fn(),
  findQueueNeighbors: vi.fn(),
  findEventById: vi.fn(),
  findEventBySlug: vi.fn(),
  findClubById: vi.fn(),
  findTagBySlug: vi.fn(),
  notifyClubEventPublished: vi.fn(),
  duplicateRows: [] as Array<{
    id: string;
    slug: string;
    title: string;
    startAt: Date | null;
    publicationStatus: "draft" | "published" | "cancelled";
  }>,
  txInsertCalls: [] as Array<{ table: unknown; values: unknown }>,
  txUpdateCalls: [] as Array<{ table: unknown; values: unknown }>,
  insertedEventRow: null as Record<string, unknown> | null,
}));

vi.mock("@/server/db", () => {
  const selectChain = {
    from: () => selectChain,
    where: () => selectChain,
    orderBy: () => selectChain,
    limit: () => Promise.resolve(mocks.duplicateRows),
  };

  return {
    db: {
      select: () => selectChain,
      transaction: async (fn: (tx: unknown) => Promise<unknown>) => {
        const tx = {
          insert: (table: unknown) => ({
            values: (values: unknown) => {
              mocks.txInsertCalls.push({ table, values });
              return {
                returning: () =>
                  Promise.resolve([
                    mocks.insertedEventRow ?? {
                      id: "evt-1",
                      slug: "ai-seminar",
                      ...(values as Record<string, unknown>),
                    },
                  ]),
                onConflictDoNothing: () => Promise.resolve([]),
              };
            },
          }),
          update: (table: unknown) => ({
            set: (values: unknown) => ({
              where: () => {
                mocks.txUpdateCalls.push({ table, values });
                return Promise.resolve([]);
              },
            }),
          }),
        };
        return fn(tx);
      },
    },
  };
});

vi.mock("@/database", async () => {
  const schema = await import("@/database/schema");
  return {
    ...schema,
    countPendingFeedEvents: mocks.countPendingFeedEvents,
    countFeedReviewBuckets: mocks.countFeedReviewBuckets,
    listFeedExtractedEventsWithPosts: mocks.listFeedExtractedEventsWithPosts,
    findFeedExtractedEventById: mocks.findFeedExtractedEventById,
    updateFeedExtractedEvent: mocks.updateFeedExtractedEvent,
    listClubs: mocks.listClubs,
    listTags: mocks.listTags,
    findQueueNeighbors: mocks.findQueueNeighbors,
    findEventById: mocks.findEventById,
    findEventBySlug: mocks.findEventBySlug,
    findClubById: mocks.findClubById,
    findTagBySlug: mocks.findTagBySlug,
  };
});

vi.mock("@/server/notifications/notificationService", () => ({
  NotificationService: {
    notifyClubEventPublished: mocks.notifyClubEventPublished,
  },
}));

import {
  FeedReviewService,
  FeedStateError,
  FeedValidationError,
} from "../feedReviewService";

const adminUser: FeedActor = {
  id: "admin-1",
  email: "admin@hcmus.edu.vn",
  fullName: "Admin User",
  role: "platform_admin",
};

function makeExtracted(overrides: Partial<FeedExtractedEvent> = {}): FeedExtractedEvent {
  return {
    id: "ext-1",
    postUrl: "https://fbb.hcmus.edu.vn/ai-seminar",
    contentHash: "hash-1",
    promptVersion: "v1",
    isEvent: true,
    llmReason: "Announces an upcoming seminar.",
    eventType: "seminar",
    title: "AI Seminar",
    description: "Seminar details",
    bannerUrl: "https://fbb.hcmus.edu.vn/poster.png",
    startAt: new Date("2026-12-24T02:00:00Z"),
    endAt: new Date("2026-12-24T04:00:00Z"),
    registrationDeadline: null,
    locationName: "Hall I",
    locationAddress: null,
    meetingUrl: null,
    registrationUrl: "https://forms.gle/test",
    extractedTags: ["seminar"],
    clubId: null,
    tagIds: [],
    capacity: null,
    drlPoints: null,
    drlCategory: null,
    reviewStatus: "pending",
    reviewedBy: null,
    reviewedAt: null,
    reviewNote: null,
    publishedEventId: null,
    editedBy: null,
    editedAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

function makePost(): FeedPost {
  return {
    url: "https://fbb.hcmus.edu.vn/ai-seminar",
    sourceSite: "fbb",
    status: "ok",
    title: "Thông báo AI Seminar",
    publishedRaw: "16/12/2026",
    publishedAt: new Date("2026-12-16T01:00:00Z"),
    bodyText: "Chi tiết hội thảo",
    bodyHtml: "<p>Chi tiết hội thảo</p>",
    imageUrls: ["https://fbb.hcmus.edu.vn/poster.png"],
    outboundLinks: ["https://forms.gle/test"],
    sourceNote: "FBB",
    tags: ["seminar"],
    sitemapLastmod: "2026-12-16",
    contentHash: "hash-1",
    fetchedAt: new Date(),
    updatedAt: new Date(),
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.txInsertCalls = [];
  mocks.txUpdateCalls = [];
  mocks.insertedEventRow = null;
  mocks.duplicateRows = [];
  mocks.listClubs.mockResolvedValue({ items: [], total: 0, page: 1, limit: 100, totalPages: 0 });
  mocks.listTags.mockResolvedValue({ items: [], total: 0, page: 1, limit: 100, totalPages: 0 });
  mocks.findQueueNeighbors.mockResolvedValue({ prevId: null, nextId: null, index: 1, total: 1 });
  mocks.findEventBySlug.mockResolvedValue(null);
  mocks.findTagBySlug.mockResolvedValue(null);
});

describe("FeedReviewService", () => {
  it("preserves queue filters, review bucket totals, and source context", async () => {
    const extracted = makeExtracted({ title: "AI Seminar", endAt: null });
    const post = makePost();
    const counts = { pending: 9, needsAttention: 3, approved: 2, rejected: 1, nonEvents: 5 };
    mocks.listFeedExtractedEventsWithPosts.mockResolvedValue({ items: [{ extracted, post }], total: 3, page: 1, limit: 2, totalPages: 2 });
    mocks.countFeedReviewBuckets.mockResolvedValue(counts);
    mocks.countPendingFeedEvents.mockResolvedValue(9);
    const filters = { status: "needs_attention", sourceSite: "fbb", search: "seminar", sort: "oldest", page: 1, limit: 2 } as const;
    const queue = await FeedReviewService.listQueue(filters);
    expect(queue).toMatchObject({
      counts, meta: { total: 3, page: 1, limit: 2, totalPages: 2 },
      data: [{ id: extracted.id, title: "AI Seminar", sourceSite: "fbb", postUrl: post.url, endAt: null }],
    });
    expect(mocks.listFeedExtractedEventsWithPosts).toHaveBeenCalledWith(filters);
    expect(mocks.countFeedReviewBuckets).toHaveBeenCalledWith("fbb");
    await expect(FeedReviewService.getPendingCount()).resolves.toBe(9);
  });

  it("normalizes staged edits and keeps cleared optional fields distinct from omitted fields", async () => {
    const extracted = makeExtracted();
    mocks.findFeedExtractedEventById.mockResolvedValue({ extracted, post: makePost() });
    await FeedReviewService.saveEdits(extracted.id, adminUser, {
      eventType: " workshop ", description: " Hands-on workshop ", bannerUrl: " https://example.test/banner.png ",
      startAt: "2099-01-02T03:00:00Z", endAt: "2099-01-02T05:00:00Z", registrationDeadline: null,
      locationName: " New lab ", locationAddress: " North Campus ", meetingUrl: " https://example.test/join ",
      registrationUrl: " https://example.test/register ", clubId: null, tagIds: [" tag-1 ", "tag-1", ""],
      capacity: 32, drlCategory: "3.1", drlPoints: 2,
    });
    expect(mocks.updateFeedExtractedEvent).toHaveBeenCalledWith(extracted.id, {
      editedBy: adminUser.id, editedAt: expect.any(Date), eventType: "workshop", description: "Hands-on workshop",
      bannerUrl: "https://example.test/banner.png", startAt: new Date("2099-01-02T03:00:00Z"), endAt: new Date("2099-01-02T05:00:00Z"),
      registrationDeadline: null, locationName: "New lab", locationAddress: "North Campus", meetingUrl: "https://example.test/join",
      registrationUrl: "https://example.test/register", clubId: null, tagIds: ["tag-1"], capacity: 32, drlCategory: "3.1", drlPoints: 2,
    });
    expect(mocks.findClubById).not.toHaveBeenCalled();
  });

  it("rejects an invalid club or an oversized moderation note without updating the staged item", async () => {
    const extracted = makeExtracted();
    mocks.findFeedExtractedEventById.mockResolvedValue({ extracted, post: makePost() });
    mocks.findClubById.mockResolvedValue({ status: "pending", deletedAt: null });
    await expect(FeedReviewService.saveEdits(extracted.id, adminUser, { clubId: "pending-club" }))
      .rejects.toThrow("Invalid club selected.");
    await expect(FeedReviewService.rejectItem(extracted.id, adminUser, "a".repeat(501)))
      .rejects.toThrow("Rejection note must be 500 characters or fewer.");
    expect(mocks.updateFeedExtractedEvent).not.toHaveBeenCalled();
  });

  it("returns possible duplicates with missing event schedules", async () => {
    mocks.findFeedExtractedEventById.mockResolvedValue({
      extracted: makeExtracted(),
      post: makePost(),
    });
    mocks.duplicateRows = [
      {
        id: "unscheduled",
        slug: "unscheduled-ai-seminar",
        title: "AI Seminar",
        startAt: null,
        publicationStatus: "draft",
      },
      {
        id: "scheduled",
        slug: "scheduled-ai-seminar",
        title: "AI Seminar",
        startAt: new Date("2026-12-24T02:00:00Z"),
        publicationStatus: "published",
      },
    ];

    const detail = await FeedReviewService.getReviewDetail("ext-1");

    expect(detail.duplicates).toEqual([
      { ...mocks.duplicateRows[0], startAt: null },
      { ...mocks.duplicateRows[1], startAt: "2026-12-24T02:00:00.000Z" },
    ]);
  });

  it("blocks approval when endAt is missing", async () => {
    mocks.findFeedExtractedEventById.mockResolvedValue({
      extracted: makeExtracted({ endAt: null }),
      post: makePost(),
    });

    await expect(
      FeedReviewService.approveItem("ext-1", adminUser, { mode: "publish" }),
    ).rejects.toBeInstanceOf(FeedValidationError);
    expect(mocks.txInsertCalls).toHaveLength(0);
  });

  it("blocks approval of already approved items", async () => {
    mocks.findFeedExtractedEventById.mockResolvedValue({
      extracted: makeExtracted({ reviewStatus: "approved", publishedEventId: "evt-9" }),
      post: makePost(),
    });

    await expect(
      FeedReviewService.approveItem("ext-1", adminUser, { mode: "publish" }),
    ).rejects.toBeInstanceOf(FeedStateError);
  });

  it("approves and publishes an extracted event inside a transaction", async () => {
    const initial = makeExtracted();
    const approved = makeExtracted({ reviewStatus: "approved", publishedEventId: "evt-1" });
    mocks.findFeedExtractedEventById
      .mockResolvedValueOnce({ extracted: initial, post: makePost() })
      .mockResolvedValueOnce({ extracted: approved, post: makePost() });
    mocks.findEventById.mockResolvedValue({
      id: "evt-1",
      slug: "ai-seminar",
      publicationStatus: "published",
    });

    const result = await FeedReviewService.approveItem("ext-1", adminUser, {
      mode: "publish",
    });

    expect(result.eventId).toBe("evt-1");
    expect(mocks.txInsertCalls.length).toBeGreaterThanOrEqual(2);
    expect(mocks.txUpdateCalls).toHaveLength(1);
    const updatePayload = mocks.txUpdateCalls[0].values as Record<string, unknown>;
    expect(updatePayload.reviewStatus).toBe("approved");
    expect(updatePayload.publishedEventId).toBe("evt-1");
  });

  it("rejects and restores pending review status", async () => {
    mocks.findFeedExtractedEventById.mockResolvedValue({
      extracted: makeExtracted(),
      post: makePost(),
    });

    await FeedReviewService.rejectItem("ext-1", adminUser, "Duplicate post");
    expect(mocks.updateFeedExtractedEvent).toHaveBeenCalledWith(
      "ext-1",
      expect.objectContaining({
        reviewStatus: "rejected",
        reviewNote: "Duplicate post",
      }),
    );

    await FeedReviewService.restoreItem("ext-1", adminUser);
    expect(mocks.updateFeedExtractedEvent).toHaveBeenCalledWith(
      "ext-1",
      expect.objectContaining({
        reviewStatus: "pending",
        reviewNote: null,
      }),
    );
  });

  it("allows promoting a non-event via saveEdits", async () => {
    mocks.findFeedExtractedEventById.mockResolvedValue({
      extracted: makeExtracted({ isEvent: false, title: null }),
      post: makePost(),
    });

    await FeedReviewService.saveEdits("ext-1", adminUser, {
      isEvent: true,
      title: "Promoted Workshop",
    });

    expect(mocks.updateFeedExtractedEvent).toHaveBeenCalledWith(
      "ext-1",
      expect.objectContaining({
        isEvent: true,
        title: "Promoted Workshop",
      }),
    );
  });
});
