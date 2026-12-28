"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import type {
  FeedReviewDetailDto,
  FeedReviewEditableDraft,
  FeedReviewEditPayload,
} from "@/lib/feed/types";
import adminStyles from "./AdminDashboard.module.css";
import FeedPreviewEditorPane, {
  type RightPaneMode,
} from "./FeedPreviewEditorPane";
import FeedRawSourcePane from "./FeedRawSourcePane";
import styles from "./FeedReview.module.css";

interface FeedReviewWorkbenchProps {
  itemId: string;
}

function buildInitialDraft(detail: FeedReviewDetailDto): FeedReviewEditableDraft {
  const initialTags =
    detail.tagIds.length > 0 ? detail.tagIds : detail.suggestedTagIds;
  return {
    isEvent: detail.isEvent,
    eventType: detail.eventType,
    title: detail.title ?? detail.rawPost.title ?? "",
    description: detail.description ?? "",
    bannerUrl: detail.bannerUrl ?? "",
    startAt: detail.startAt ?? "",
    endAt: detail.endAt ?? "",
    registrationDeadline: detail.registrationDeadline ?? "",
    locationName: detail.locationName ?? "",
    locationAddress: detail.locationAddress ?? "",
    meetingUrl: detail.meetingUrl ?? "",
    registrationUrl: detail.registrationUrl ?? "",
    clubId: detail.clubId ?? "",
    tagIds: initialTags,
    capacity: detail.capacity ? String(detail.capacity) : "",
    drlCategory: detail.drlCategory ?? "",
    drlPoints: detail.drlPoints ? String(detail.drlPoints) : "",
  };
}

function draftToPayload(draft: FeedReviewEditableDraft): FeedReviewEditPayload {
  return {
    isEvent: draft.isEvent,
    eventType: draft.eventType,
    title: draft.title.trim() || null,
    description: draft.description.trim() || null,
    bannerUrl: draft.bannerUrl.trim() || null,
    startAt: draft.startAt.trim() || null,
    endAt: draft.endAt.trim() || null,
    registrationDeadline: draft.registrationDeadline.trim() || null,
    locationName: draft.locationName.trim() || null,
    locationAddress: draft.locationAddress.trim() || null,
    meetingUrl: draft.meetingUrl.trim() || null,
    registrationUrl: draft.registrationUrl.trim() || null,
    clubId: draft.clubId.trim() || null,
    tagIds: draft.tagIds,
    capacity: draft.capacity.trim() ? Number(draft.capacity.trim()) : null,
    drlCategory: draft.drlCategory || null,
    drlPoints: draft.drlPoints.trim() ? Number(draft.drlPoints.trim()) : null,
  };
}

export default function FeedReviewWorkbench({
  itemId,
}: FeedReviewWorkbenchProps) {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [detail, setDetail] = useState<FeedReviewDetailDto | null>(null);
  const [draft, setDraft] = useState<FeedReviewEditableDraft | null>(null);
  const [baselineJson, setBaselineJson] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [rightMode, setRightMode] = useState<RightPaneMode>("detail");
  const [mobilePane, setMobilePane] = useState<"raw" | "preview">("preview");
  const [autoAdvance, setAutoAdvance] = useState(true);

  const queryString = searchParams.toString();
  const suffix = queryString ? `?${queryString}` : "";
  const requestKey = `${itemId}|${suffix}`;
  const [loadedKey, setLoadedKey] = useState("");

  useEffect(() => {
    const controller = new AbortController();

    fetch(`/api/admin/feed/items/${itemId}${suffix}`, {
      signal: controller.signal,
      cache: "no-store",
    })
      .then(async (res) => {
        const body = await res.json().catch(() => null);
        if (!res.ok) {
          throw new Error(
            body?.error?.message || "Failed to load extracted event details.",
          );
        }
        return body.data as FeedReviewDetailDto;
      })
      .then((fetched) => {
        if (controller.signal.aborted) return;
        const nextDraft = buildInitialDraft(fetched);
        setDetail(fetched);
        setDraft(nextDraft);
        setBaselineJson(JSON.stringify(nextDraft));
        setLoadError(null);
        setActionError(null);
        setLoadedKey(requestKey);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        if (!controller.signal.aborted) {
          setLoadError(
            err instanceof Error ? err.message : "Failed to load item.",
          );
          setLoadedKey(requestKey);
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, [itemId, requestKey, suffix]);

  const isLoadingView = loading || loadedKey !== requestKey;

  const isDirty = useMemo(() => {
    if (!draft) return false;
    return JSON.stringify(draft) !== baselineJson;
  }, [baselineJson, draft]);

  useEffect(() => {
    if (!isDirty) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [isDirty]);

  const navigateToItem = useCallback(
    (targetId: string | null) => {
      if (!targetId) return;
      if (
        isDirty &&
        !window.confirm(
          "You have unsaved edits on this event. Discard them and continue?",
        )
      ) {
        return;
      }
      router.push(`/admin/feed-review/${targetId}${suffix}`);
    },
    [isDirty, router, suffix],
  );

  // Keyboard shortcuts Alt+[ and Alt+] for queue stepping
  useEffect(() => {
    if (!detail) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (!e.altKey) return;
      if (e.key === "[" && detail.neighbors.prevId) {
        e.preventDefault();
        navigateToItem(detail.neighbors.prevId);
      } else if (e.key === "]" && detail.neighbors.nextId) {
        e.preventDefault();
        navigateToItem(detail.neighbors.nextId);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [detail, navigateToItem]);

  function applyServerDetail(updated: FeedReviewDetailDto) {
    const nextDraft = buildInitialDraft(updated);
    setDetail(updated);
    setDraft(nextDraft);
    setBaselineJson(JSON.stringify(nextDraft));
  }

  async function handleSaveEdits() {
    if (!detail || !draft) return;
    setBusy(true);
    setActionError(null);
    setStatusNotice(null);
    try {
      const res = await fetch(`/api/admin/feed/items/${detail.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(draftToPayload(draft)),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        setActionError(body?.error?.message || "Could not save edits.");
        return;
      }
      applyServerDetail(body.data as FeedReviewDetailDto);
      setStatusNotice("Edits saved to staging.");
    } finally {
      setBusy(false);
    }
  }

  async function handleApprove(publishMode: "publish" | "draft") {
    if (!detail || !draft) return;
    setBusy(true);
    setActionError(null);
    setStatusNotice(null);
    try {
      const nextTarget = detail.neighbors.nextId;
      const res = await fetch(`/api/admin/feed/items/${detail.id}/approve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: publishMode,
          edits: draftToPayload(draft),
        }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        setActionError(
          body?.error?.message || "Could not approve this extracted event.",
        );
        return;
      }
      const updated = body.data as FeedReviewDetailDto;
      applyServerDetail(updated);
      setStatusNotice(
        publishMode === "publish"
          ? `Published "${updated.title ?? "Event"}" to the student feed.`
          : `Saved "${updated.title ?? "Event"}" as a Draft event.`,
      );
      if (autoAdvance && nextTarget) {
        router.push(`/admin/feed-review/${nextTarget}${suffix}`);
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleReject(reason: string) {
    if (!detail) return;
    setBusy(true);
    setActionError(null);
    setStatusNotice(null);
    try {
      const nextTarget = detail.neighbors.nextId;
      const res = await fetch(`/api/admin/feed/items/${detail.id}/reject`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        setActionError(body?.error?.message || "Could not disapprove item.");
        return;
      }
      const updated = body.data as FeedReviewDetailDto;
      applyServerDetail(updated);
      setStatusNotice("Item marked as disapproved.");
      if (autoAdvance && nextTarget) {
        router.push(`/admin/feed-review/${nextTarget}${suffix}`);
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleRestore() {
    if (!detail) return;
    setBusy(true);
    setActionError(null);
    setStatusNotice(null);
    try {
      const res = await fetch(`/api/admin/feed/items/${detail.id}/restore`, {
        method: "POST",
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        setActionError(body?.error?.message || "Could not restore item.");
        return;
      }
      applyServerDetail(body.data as FeedReviewDetailDto);
      setStatusNotice("Restored item to pending review.");
    } finally {
      setBusy(false);
    }
  }

  if (isLoadingView && !detail) {
    return (
      <main id="main-content" tabIndex={-1} className={styles.workbenchWrap}>
        <p role="status" className="py-12 text-center text-sm text-[#505965]">
          Loading split-screen review workbench…
        </p>
      </main>
    );
  }

  if (loadError || !detail || !draft) {
    return (
      <main id="main-content" tabIndex={-1} className={styles.workbenchWrap}>
        <div role="alert" className={adminStyles.errorBanner}>
          <span>{loadError || "Extracted event candidate not found."}</span>
          <Link href="/admin?tab=feed-review" className={adminStyles.button}>
            Back to Feed Review
          </Link>
        </div>
      </main>
    );
  }

  const isLocked = detail.reviewStatus === "approved";

  return (
    <main id="main-content" tabIndex={-1} className={styles.workbenchWrap}>
      <h1 className="sr-only">Review {detail.title || detail.rawPost.title || "event candidate"}</h1>
      {/* Top Sticky Workbench Bar */}
      <header className={styles.workbenchBar}>
        <div className={styles.workbenchBarGroup}>
          <Link
            href="/admin?tab=feed-review"
            className={styles.backAnchor}
            onClick={(e) => {
              if (
                isDirty &&
                !window.confirm(
                  "You have unsaved edits. Leave without saving?",
                )
              ) {
                e.preventDefault();
              }
            }}
          >
            ← Back to Feed Review
          </Link>

          <span className="text-xs font-semibold text-[#505965] tabular-nums">
            {detail.neighbors.total > 0 && detail.neighbors.index > 0
              ? `Queue ${detail.neighbors.index} of ${detail.neighbors.total}`
              : "Direct inspection"}
          </span>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              className={styles.miniBtn}
              disabled={!detail.neighbors.prevId || busy}
              onClick={() => navigateToItem(detail.neighbors.prevId)}
              title="Previous item (Alt+[)"
            >
              ‹ Prev
            </button>
            <button
              type="button"
              className={styles.miniBtn}
              disabled={!detail.neighbors.nextId || busy}
              onClick={() => navigateToItem(detail.neighbors.nextId)}
              title="Next item (Alt+])"
            >
              Next ›
            </button>
          </div>
        </div>

        <div className={styles.workbenchBarGroup}>
          <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#404852] cursor-pointer">
            <input
              type="checkbox"
              checked={autoAdvance}
              onChange={(e) => setAutoAdvance(e.currentTarget.checked)}
            />
            Auto-advance after decision
          </label>

          {isDirty && (
            <span className={`${adminStyles.badge} ${adminStyles.badgeWarning}`}>
              Unsaved edits
            </span>
          )}

          <span
            className={`${adminStyles.badge} ${
              detail.reviewStatus === "approved"
                ? adminStyles.badgeActive
                : detail.reviewStatus === "rejected"
                  ? adminStyles.badgeSuspended
                  : adminStyles.badgeRole
            }`}
          >
            {detail.reviewStatus}
          </span>
        </div>
      </header>

      {statusNotice && (
        <div role="status" className={adminStyles.statusBanner}>
          <span>{statusNotice}</span>
          <button
            type="button"
            className={adminStyles.button}
            onClick={() => setStatusNotice(null)}
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Mobile / Tablet Pane Toggle (< 1024px) */}
      <div className={styles.mobilePaneTabs} role="group" aria-label="Review pane">
        <button
          type="button"
          aria-pressed={mobilePane === "raw"}
          className={`${styles.subTabBtn} ${
            mobilePane === "raw" ? styles.subTabBtnActive : ""
          }`}
          onClick={() => setMobilePane("raw")}
        >
          Raw Source &amp; Images ({detail.rawPost.imageUrls.length})
        </button>
        <button
          type="button"
          aria-pressed={mobilePane === "preview"}
          className={`${styles.subTabBtn} ${
            mobilePane === "preview" ? styles.subTabBtnActive : ""
          }`}
          onClick={() => setMobilePane("preview")}
        >
          Event Preview &amp; Edit
        </button>
      </div>

      {/* 2-Column Split Screen */}
      <div className={styles.splitGrid}>
        <section
          aria-label="Raw scraped information"
          className={`${styles.leftPane} ${
            mobilePane !== "raw" ? styles.leftPaneHidden : ""
          }`}
        >
          <FeedRawSourcePane
            detail={detail}
            isEventDraft={draft.isEvent}
            selectedBannerUrl={draft.bannerUrl}
            selectedRegUrl={draft.registrationUrl}
            selectedMeetUrl={draft.meetingUrl}
            isLocked={isLocked}
            onPromoteToEvent={() => {
              setDraft((prev) =>
                prev
                  ? {
                      ...prev,
                      isEvent: true,
                      title: prev.title || detail.rawPost.title || "",
                    }
                  : prev,
              );
              setRightMode("edit");
              setMobilePane("preview");
            }}
            onSetBanner={(url) => {
              setDraft((prev) => (prev ? { ...prev, bannerUrl: url } : prev));
              setStatusNotice("Updated event banner from scraped image.");
            }}
            onSetRegistrationUrl={(url) => {
              setDraft((prev) =>
                prev ? { ...prev, registrationUrl: url } : prev,
              );
              setStatusNotice("Updated registration URL from outbound link.");
            }}
            onSetMeetingUrl={(url) => {
              setDraft((prev) => (prev ? { ...prev, meetingUrl: url } : prev));
              setStatusNotice("Updated online meeting URL from outbound link.");
            }}
          />
        </section>

        <section
          aria-label="Event preview and editing"
          className={`${styles.rightPane} ${
            mobilePane !== "preview" ? styles.rightPaneHidden : ""
          }`}
        >
          <FeedPreviewEditorPane
            detail={detail}
            draft={draft}
            mode={rightMode}
            isDirty={isDirty}
            isBusy={busy}
            errorBanner={actionError}
            onModeChange={setRightMode}
            onDraftChange={(updater) =>
              setDraft((prev) => (prev ? updater(prev) : prev))
            }
            onSaveEdits={() => void handleSaveEdits()}
            onApprove={(publishMode) => void handleApprove(publishMode)}
            onReject={(reason) => void handleReject(reason)}
            onRestore={() => void handleRestore()}
          />
        </section>
      </div>
    </main>
  );
}
