import { loginHref } from "@/lib/rbac";
import type { SubscriptionStateDto } from "@/types/subscription";

interface SubscriptionMutationErrorPayload {
  error?: {
    code?: string;
    message?: string;
  };
}

async function readApiResponse<T>(res: Response, fallbackMessage: string): Promise<T> {
  const payload = (await res.json().catch(() => null)) as
    | (T & SubscriptionMutationErrorPayload)
    | null;

  if (!res.ok) {
    throw new Error(payload?.error?.message || fallbackMessage);
  }

  return payload as T;
}

export async function fetchSubscriptionState(signal?: AbortSignal) {
  const res = await fetch("/api/subscriptions", {
    cache: "no-store",
    signal,
  });
  return readApiResponse<{ data: SubscriptionStateDto }>(
    res,
    "Unable to load subscriptions.",
  );
}

export async function subscribeClub(clubId: string, notifyEmail = true) {
  const res = await fetch("/api/subscriptions/clubs", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ clubId, notifyEmail }),
  });
  return readApiResponse<{
    data: { clubId: string; notifyEmail: boolean; subscribedAt: string };
    meta: { subscriberCount: number };
  }>(res, "Unable to subscribe to this club.");
}

export async function updateClubSubscription(
  clubId: string,
  notifyEmail: boolean,
) {
  const res = await fetch(
    `/api/subscriptions/clubs/${encodeURIComponent(clubId)}`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ notifyEmail }),
    },
  );
  return readApiResponse<{
    data: { clubId: string; notifyEmail: boolean; subscribedAt: string };
  }>(res, "Unable to update club email alerts.");
}

export async function unsubscribeClub(clubId: string) {
  const res = await fetch(
    `/api/subscriptions/clubs/${encodeURIComponent(clubId)}`,
    {
      method: "DELETE",
    },
  );
  return readApiResponse<{
    data: { unsubscribed: boolean; clubId: string };
    meta: { subscriberCount: number };
  }>(res, "Unable to unsubscribe from this club.");
}

export async function followTag(tagId: string, notifyEmail = true) {
  const res = await fetch("/api/subscriptions/tags", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ tagId, notifyEmail }),
  });
  return readApiResponse<{
    data: { tagId: string; notifyEmail: boolean; subscribedAt: string };
    meta: { followerCount: number };
  }>(res, "Unable to follow this tag.");
}

export async function updateTagSubscription(
  tagId: string,
  notifyEmail: boolean,
) {
  const res = await fetch(
    `/api/subscriptions/tags/${encodeURIComponent(tagId)}`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ notifyEmail }),
    },
  );
  return readApiResponse<{
    data: { tagId: string; notifyEmail: boolean; subscribedAt: string };
  }>(res, "Unable to update tag email alerts.");
}

export async function unfollowTag(tagId: string) {
  const res = await fetch(
    `/api/subscriptions/tags/${encodeURIComponent(tagId)}`,
    {
      method: "DELETE",
    },
  );
  return readApiResponse<{
    data: { unfollowed: boolean; tagId: string };
    meta: { followerCount: number };
  }>(res, "Unable to unfollow this tag.");
}

export function buildGuestLoginRedirect(intent: {
  pendingClub?: string;
  pendingTag?: string;
  tab?: "clubs" | "tags";
}): string {
  if (typeof window === "undefined") {
    const params = new URLSearchParams();
    if (intent.tab) params.set("tab", intent.tab);
    if (intent.pendingClub) params.set("pendingClub", intent.pendingClub);
    if (intent.pendingTag) params.set("pendingTag", intent.pendingTag);
    const qs = params.toString();
    return loginHref(qs ? `/subscriptions?${qs}` : "/subscriptions");
  }

  const url = new URL(window.location.href);
  if (intent.tab) url.searchParams.set("tab", intent.tab);
  if (intent.pendingClub) url.searchParams.set("pendingClub", intent.pendingClub);
  if (intent.pendingTag) url.searchParams.set("pendingTag", intent.pendingTag);

  return loginHref(url.pathname + url.search);
}
