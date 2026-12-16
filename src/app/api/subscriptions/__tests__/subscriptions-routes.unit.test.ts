import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  requireApiRole: vi.fn(),
  getPublicViewer: vi.fn(),
  findClubById: vi.fn(),
  findClubBySlug: vi.fn(),
  findTagById: vi.fn(),
  findTagBySlug: vi.fn(),
  upsertSubscription: vi.fn(),
  updateSubscription: vi.fn(),
  hardDeleteSubscription: vi.fn(),
  countSubscribersByClubIds: vi.fn(),
  upsertTagSubscription: vi.fn(),
  updateTagSubscription: vi.fn(),
  hardDeleteTagSubscription: vi.fn(),
  countFollowersByTagIds: vi.fn(),
  listClubDirectory: vi.fn(),
  getPublicClubProfile: vi.fn(),
  getUserSubscriptionSummary: vi.fn(),
}));

vi.mock("@/server/authorization", () => ({
  requireApiRole: mocks.requireApiRole,
}));
vi.mock("@/lib/current-user", () => ({
  getPublicViewer: mocks.getPublicViewer,
}));
vi.mock("@/database", () => ({
  findClubById: mocks.findClubById,
  findClubBySlug: mocks.findClubBySlug,
  findTagById: mocks.findTagById,
  findTagBySlug: mocks.findTagBySlug,
  upsertSubscription: mocks.upsertSubscription,
  updateSubscription: mocks.updateSubscription,
  hardDeleteSubscription: mocks.hardDeleteSubscription,
  countSubscribersByClubIds: mocks.countSubscribersByClubIds,
  upsertTagSubscription: mocks.upsertTagSubscription,
  updateTagSubscription: mocks.updateTagSubscription,
  hardDeleteTagSubscription: mocks.hardDeleteTagSubscription,
  countFollowersByTagIds: mocks.countFollowersByTagIds,
}));
vi.mock("@/server/subscriptions/subscriptionService", () => ({
  listClubDirectory: mocks.listClubDirectory,
  getPublicClubProfile: mocks.getPublicClubProfile,
  getUserSubscriptionSummary: mocks.getUserSubscriptionSummary,
}));

import { GET as getClubs } from "@/app/api/clubs/route";
import { GET as getClubProfile } from "@/app/api/clubs/[slug]/route";
import { GET as getSubscriptions } from "@/app/api/subscriptions/route";
import { POST as postClubSubscription } from "@/app/api/subscriptions/clubs/route";
import {
  DELETE as deleteClubSubscription,
  PATCH as patchClubSubscription,
} from "@/app/api/subscriptions/clubs/[clubId]/route";
import { POST as postTagSubscription } from "@/app/api/subscriptions/tags/route";
import {
  DELETE as deleteTagSubscription,
  PATCH as patchTagSubscription,
} from "@/app/api/subscriptions/tags/[tagId]/route";
import { privateJsonError } from "@/server/http";

const userId = "11111111-1111-4111-8111-111111111111";
const clubId = "22222222-2222-4222-8222-222222222222";
const tagId = "33333333-3333-4333-8333-333333333333";

const verifiedClub = {
  id: clubId,
  name: "Coding Club",
  slug: "coding-club",
  status: "verified",
};

const activeTag = {
  id: tagId,
  name: "Workshop",
  slug: "workshop",
  isActive: true,
};

function authorizeAsStudent() {
  mocks.requireApiRole.mockResolvedValue({
    context: {
      status: "active",
      role: "student",
      user: { id: userId, email: "student@fomous.local" },
    },
  });
}

function rejectUnauthorized() {
  mocks.requireApiRole.mockResolvedValue({
    response: privateJsonError(401, "UNAUTHORIZED", "Authentication required."),
  });
}

describe("club and subscription API routes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getPublicViewer.mockResolvedValue({ status: "guest", role: "guest" });
    mocks.countSubscribersByClubIds.mockResolvedValue(new Map([[clubId, 5]]));
    mocks.countFollowersByTagIds.mockResolvedValue(new Map([[tagId, 9]]));
  });

  it("serves public GET /api/clubs and GET /api/clubs/[slug]", async () => {
    mocks.listClubDirectory.mockResolvedValue({
      data: [{ id: clubId, slug: "coding-club", name: "Coding Club" }],
      meta: { total: 1, page: 1, limit: 24, totalPages: 1, categories: ["Technology"] },
    });

    const listRes = await getClubs(
      new NextRequest("http://localhost/api/clubs?q=coding&category=Technology"),
    );
    expect(listRes.status).toBe(200);
    expect(mocks.listClubDirectory).toHaveBeenCalledWith({
      search: "coding",
      category: "Technology",
      subscribedOnly: false,
      viewerUserId: undefined,
      page: 1,
      limit: 24,
    });

    mocks.getPublicClubProfile.mockResolvedValueOnce(null);
    const missingRes = await getClubProfile(
      new NextRequest("http://localhost/api/clubs/missing"),
      { params: Promise.resolve({ slug: "missing" }) },
    );
    expect(missingRes.status).toBe(404);

    mocks.getPublicClubProfile.mockResolvedValueOnce({
      club: { id: clubId, slug: "coding-club", name: "Coding Club" },
      upcomingEvents: [],
      happeningNowEvents: [],
      pastEvents: [],
    });
    const okRes = await getClubProfile(
      new NextRequest("http://localhost/api/clubs/coding-club"),
      { params: Promise.resolve({ slug: "coding-club" }) },
    );
    expect(okRes.status).toBe(200);
  });

  it("rejects unauthenticated requests across all subscription endpoints", async () => {
    rejectUnauthorized();

    expect(
      (await getSubscriptions(new NextRequest("http://localhost/api/subscriptions"))).status,
    ).toBe(401);
    expect(
      (
        await postClubSubscription(
          new NextRequest("http://localhost/api/subscriptions/clubs", {
            method: "POST",
            body: JSON.stringify({ clubId }),
          }),
        )
      ).status,
    ).toBe(401);
    expect(
      (
        await deleteClubSubscription(
          new NextRequest(`http://localhost/api/subscriptions/clubs/${clubId}`, {
            method: "DELETE",
          }),
          { params: Promise.resolve({ clubId }) },
        )
      ).status,
    ).toBe(401);
    expect(
      (
        await postTagSubscription(
          new NextRequest("http://localhost/api/subscriptions/tags", {
            method: "POST",
            body: JSON.stringify({ tagId }),
          }),
        )
      ).status,
    ).toBe(401);
    expect(
      (
        await deleteTagSubscription(
          new NextRequest(`http://localhost/api/subscriptions/tags/${tagId}`, {
            method: "DELETE",
          }),
          { params: Promise.resolve({ tagId }) },
        )
      ).status,
    ).toBe(401);
  });

  it("validates payloads and rejects unverified clubs or inactive tags", async () => {
    authorizeAsStudent();

    const invalidBody = await postClubSubscription(
      new NextRequest("http://localhost/api/subscriptions/clubs", {
        method: "POST",
        body: "{bad",
      }),
    );
    expect(invalidBody.status).toBe(400);

    const unknownFields = await postClubSubscription(
      new NextRequest("http://localhost/api/subscriptions/clubs", {
        method: "POST",
        body: JSON.stringify({ clubId, extra: true }),
      }),
    );
    expect(unknownFields.status).toBe(400);

    mocks.findClubById.mockResolvedValue({ ...verifiedClub, status: "pending" });
    const unverifiedRes = await postClubSubscription(
      new NextRequest("http://localhost/api/subscriptions/clubs", {
        method: "POST",
        body: JSON.stringify({ clubId }),
      }),
    );
    expect(unverifiedRes.status).toBe(404);

    mocks.findTagById.mockResolvedValue({ ...activeTag, isActive: false });
    const inactiveTagRes = await postTagSubscription(
      new NextRequest("http://localhost/api/subscriptions/tags", {
        method: "POST",
        body: JSON.stringify({ tagId }),
      }),
    );
    expect(inactiveTagRes.status).toBe(404);
  });

  it("supports club subscribe, notifyEmail PATCH, and unsubscribe DELETE", async () => {
    authorizeAsStudent();
    mocks.findClubById.mockResolvedValue(verifiedClub);

    const subscribedAt = new Date("2026-12-14T00:00:00.000Z");
    mocks.upsertSubscription.mockResolvedValue({
      userId,
      clubId,
      notifyEmail: true,
      subscribedAt,
    });

    const postRes = await postClubSubscription(
      new NextRequest("http://localhost/api/subscriptions/clubs", {
        method: "POST",
        body: JSON.stringify({ clubId }),
      }),
    );
    expect(postRes.status).toBe(200);
    expect(postRes.headers.get("cache-control")).toBe("private, no-store");
    expect(await postRes.json()).toEqual({
      data: {
        clubId,
        notifyEmail: true,
        subscribedAt: subscribedAt.toISOString(),
      },
      meta: { subscriberCount: 5 },
    });

    mocks.updateSubscription.mockResolvedValueOnce(null);
    const notSubPatch = await patchClubSubscription(
      new NextRequest(`http://localhost/api/subscriptions/clubs/${clubId}`, {
        method: "PATCH",
        body: JSON.stringify({ notifyEmail: false }),
      }),
      { params: Promise.resolve({ clubId }) },
    );
    expect(notSubPatch.status).toBe(404);

    mocks.updateSubscription.mockResolvedValueOnce({
      userId,
      clubId,
      notifyEmail: false,
      subscribedAt,
    });
    const okPatch = await patchClubSubscription(
      new NextRequest(`http://localhost/api/subscriptions/clubs/${clubId}`, {
        method: "PATCH",
        body: JSON.stringify({ notifyEmail: false }),
      }),
      { params: Promise.resolve({ clubId }) },
    );
    expect(okPatch.status).toBe(200);
    expect(await okPatch.json()).toMatchObject({
      data: { clubId, notifyEmail: false },
    });

    mocks.hardDeleteSubscription.mockResolvedValue({ userId, clubId });
    mocks.countSubscribersByClubIds.mockResolvedValue(new Map([[clubId, 4]]));
    const delRes = await deleteClubSubscription(
      new NextRequest(`http://localhost/api/subscriptions/clubs/${clubId}`, {
        method: "DELETE",
      }),
      { params: Promise.resolve({ clubId }) },
    );
    expect(delRes.status).toBe(200);
    expect(await delRes.json()).toEqual({
      data: { unsubscribed: true, clubId },
      meta: { subscriberCount: 4 },
    });
  });

  it("supports tag follow, notifyEmail PATCH, and unfollow DELETE", async () => {
    authorizeAsStudent();
    mocks.findTagById.mockResolvedValue(activeTag);

    const subscribedAt = new Date("2026-12-14T00:00:00.000Z");
    mocks.upsertTagSubscription.mockResolvedValue({
      userId,
      tagId,
      notifyEmail: true,
      subscribedAt,
    });

    const postRes = await postTagSubscription(
      new NextRequest("http://localhost/api/subscriptions/tags", {
        method: "POST",
        body: JSON.stringify({ tagId }),
      }),
    );
    expect(postRes.status).toBe(200);
    expect(await postRes.json()).toEqual({
      data: {
        tagId,
        notifyEmail: true,
        subscribedAt: subscribedAt.toISOString(),
      },
      meta: { followerCount: 9 },
    });

    mocks.updateTagSubscription.mockResolvedValue({
      userId,
      tagId,
      notifyEmail: false,
      subscribedAt,
    });
    const patchRes = await patchTagSubscription(
      new NextRequest(`http://localhost/api/subscriptions/tags/${tagId}`, {
        method: "PATCH",
        body: JSON.stringify({ notifyEmail: false }),
      }),
      { params: Promise.resolve({ tagId }) },
    );
    expect(patchRes.status).toBe(200);
    expect(await patchRes.json()).toMatchObject({
      data: { tagId, notifyEmail: false },
    });

    mocks.hardDeleteTagSubscription.mockResolvedValue({ userId, tagId });
    mocks.countFollowersByTagIds.mockResolvedValue(new Map([[tagId, 8]]));
    const delRes = await deleteTagSubscription(
      new NextRequest(`http://localhost/api/subscriptions/tags/${tagId}`, {
        method: "DELETE",
      }),
      { params: Promise.resolve({ tagId }) },
    );
    expect(delRes.status).toBe(200);
    expect(await delRes.json()).toEqual({
      data: { unfollowed: true, tagId },
      meta: { followerCount: 8 },
    });
  });
});
