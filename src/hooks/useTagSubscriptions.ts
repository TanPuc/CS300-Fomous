"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  buildGuestLoginRedirect,
  followTag,
  unfollowTag,
} from "@/lib/api/subscriptions";

export interface SubscriptionToastState {
  id: number;
  tone: "success" | "error";
  message: string;
}

export function useTagSubscriptions(
  initialFollowedTagIds: string[] = [],
  isAuthenticated = false,
  options: { handlePendingReturn?: boolean } = {},
) {
  const { handlePendingReturn = true } = options;
  const [followedTagIds, setFollowedTagIds] = useState<Set<string>>(
    () => new Set(initialFollowedTagIds),
  );
  const [pendingTagIds, setPendingTagIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [toast, setToast] = useState<SubscriptionToastState | null>(null);
  const pendingHandledRef = useRef(false);

  const showToast = useCallback(
    (tone: "success" | "error", message: string) => {
      setToast({ id: Date.now(), tone, message });
    },
    [],
  );

  const dismissToast = useCallback(() => {
    setToast(null);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => {
      setToast((current) => (current?.id === toast.id ? null : current));
    }, 4200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (!handlePendingReturn || !isAuthenticated || pendingHandledRef.current) {
      return;
    }

    const url = new URL(window.location.href);
    const pendingTag = url.searchParams.get("pendingTag");
    if (!pendingTag) return;

    pendingHandledRef.current = true;
    url.searchParams.delete("pendingTag");
    window.history.replaceState({}, "", url.pathname + url.search + url.hash);

    void followTag(pendingTag)
      .then((result) => {
        setFollowedTagIds((prev) => new Set(prev).add(result.data.tagId));
        showToast("success", "Tag followed for event updates.");
      })
      .catch((err) => {
        showToast(
          "error",
          err instanceof Error ? err.message : "Unable to follow this tag.",
        );
      });
  }, [handlePendingReturn, isAuthenticated, showToast]);

  const toggleTagFollow = useCallback(
    async (tag: { id: string; name: string; slug: string }) => {
      if (!isAuthenticated) {
        window.location.assign(buildGuestLoginRedirect({ pendingTag: tag.id }));
        return;
      }

      if (pendingTagIds.has(tag.id)) return;

      const wasFollowed = followedTagIds.has(tag.id);

      setPendingTagIds((prev) => new Set(prev).add(tag.id));
      setFollowedTagIds((prev) => {
        const next = new Set(prev);
        if (wasFollowed) {
          next.delete(tag.id);
        } else {
          next.add(tag.id);
        }
        return next;
      });

      try {
        if (wasFollowed) {
          await unfollowTag(tag.id);
          showToast("success", `Unfollowed ${tag.name} tag.`);
        } else {
          await followTag(tag.id);
          showToast("success", `Following ${tag.name} tag.`);
        }
      } catch (err) {
        setFollowedTagIds((prev) => {
          const next = new Set(prev);
          if (wasFollowed) {
            next.add(tag.id);
          } else {
            next.delete(tag.id);
          }
          return next;
        });
        showToast(
          "error",
          err instanceof Error
            ? err.message
            : "Unable to update tag subscription.",
        );
      } finally {
        setPendingTagIds((prev) => {
          const next = new Set(prev);
          next.delete(tag.id);
          return next;
        });
      }
    },
    [followedTagIds, isAuthenticated, pendingTagIds, showToast],
  );

  return {
    followedTagIds,
    setFollowedTagIds,
    pendingTagIds,
    toast,
    showToast,
    dismissToast,
    toggleTagFollow,
  };
}
