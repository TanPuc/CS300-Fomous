"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { formatDrlBadgeText } from "@/lib/events/drl";
import {
  formatEventDateFull,
  formatEventTimeRange,
  getLifecycleLabel,
  getLifecycleTone,
} from "@/lib/events/format";
import type {
  EventAuditNoticeDto,
  ManagedClubOption,
  OrganizerEventDto,
} from "@/lib/events/types";
import { StatusBadge } from "../shared/StatusBadge";
import {
  CancelEventDialog,
  DeleteEventDialog,
  PublishConfirmDialog,
} from "./EventConfirmDialogs";
import OrganizerClubsSection from "./OrganizerClubsSection";
import ProposeClubDialog from "./ProposeClubDialog";
import styles from "./Organizer.module.css";

type StatusFilter = "all" | "published" | "draft" | "cancelled";
type OrganizerSection = "events" | "clubs";

export default function OrganizerDashboard() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const activeSection: OrganizerSection =
    searchParams.get("section") === "clubs" ? "clubs" : "events";
  const statusParam = (searchParams.get("status") ?? "all") as StatusFilter;
  const clubParam = searchParams.get("clubId") ?? "all";
  const lifecycleParam = searchParams.get("lifecycle") ?? "all";
  const searchParam = searchParams.get("search") ?? "";
  const pageParam = Math.max(1, Number(searchParams.get("page") ?? "1") || 1);
  const initialNotice = searchParams.get("notice");

  const [searchInput, setSearchInput] = useState(searchParam);
  const [refreshTick, setRefreshTick] = useState(0);

  const requestKey = `${searchParam}|${clubParam}|${statusParam}|${lifecycleParam}|${pageParam}|${refreshTick}`;
  const [fetchState, setFetchState] = useState<{
    key: string;
    events: OrganizerEventDto[];
    clubs: ManagedClubOption[];
    adminNotices: EventAuditNoticeDto[];
    total: number;
    totalPages: number;
    error: string | null;
  }>({
    key: "",
    events: [],
    clubs: [],
    adminNotices: [],
    total: 0,
    totalPages: 1,
    error: null,
  });

  const loading = fetchState.key !== requestKey;
  const events = fetchState.events;
  const clubs = fetchState.clubs;
  const adminNotices = fetchState.adminNotices;
  const total = fetchState.total;
  const totalPages = fetchState.totalPages;
  const errorMessage = fetchState.error;
  const [actionError, setActionError] = useState<string | null>(null);

  const [noticeMessage, setNoticeMessage] = useState<string | null>(
    initialNotice,
  );

  // Action dialogs
  const [publishTarget, setPublishTarget] = useState<OrganizerEventDto | null>(
    null,
  );
  const [cancelTarget, setCancelTarget] = useState<OrganizerEventDto | null>(
    null,
  );
  const [deleteTarget, setDeleteTarget] = useState<OrganizerEventDto | null>(
    null,
  );
  const [dialogBusy, setDialogBusy] = useState(false);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [proposeClubOpen, setProposeClubOpen] = useState(false);

  const hasActiveNonSuspendedClub = clubs.some((c) => c.status !== "suspended");
  const suspendedClubs = clubs.filter((c) => c.status === "suspended");

  const updateParams = useCallback(
    (updates: Record<string, string | null>) => {
      const next = new URLSearchParams(searchParams.toString());
      next.delete("notice");
      for (const [k, v] of Object.entries(updates)) {
        if (v === null || v === "" || v === "all") {
          next.delete(k);
        } else {
          next.set(k, v);
        }
      }
      const q = next.toString();
      router.replace(q ? `${pathname}?${q}` : pathname, { scroll: false });
    },
    [pathname, router, searchParams],
  );

  useEffect(() => {
    if (searchInput.trim() === searchParam.trim()) return;
    const handle = window.setTimeout(() => {
      updateParams({ search: searchInput.trim() || null, page: null });
    }, 180);
    return () => window.clearTimeout(handle);
  }, [searchInput, searchParam, updateParams]);

  useEffect(() => {
    const controller = new AbortController();

    const q = new URLSearchParams();
    if (searchParam) q.set("search", searchParam);
    if (clubParam !== "all") q.set("clubId", clubParam);
    if (statusParam !== "all") q.set("status", statusParam);
    if (lifecycleParam !== "all") q.set("lifecycle", lifecycleParam);
    q.set("page", String(pageParam));

    fetch(`/api/organizer/events?${q.toString()}`, {
      signal: controller.signal,
      cache: "no-store",
    })
      .then(async (res) => {
        const body = await res.json().catch(() => null);
        if (!res.ok) {
          throw new Error(body?.error?.message || "Failed to load events.");
        }
        return body;
      })
      .then((body) => {
        if (controller.signal.aborted) return;
        setFetchState({
          key: requestKey,
          events: body.data ?? [],
          clubs: body.clubs ?? [],
          adminNotices: body.adminNotices ?? [],
          total: body.meta?.total ?? 0,
          totalPages: body.meta?.totalPages ?? 1,
          error: null,
        });
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setFetchState((prev) => ({
          ...prev,
          key: requestKey,
          error:
            err instanceof Error ? err.message : "Unable to load events.",
        }));
      });

    return () => controller.abort();
  }, [clubParam, lifecycleParam, pageParam, requestKey, searchParam, statusParam]);

  const handlePublish = async () => {
    if (!publishTarget) return;
    setDialogBusy(true);
    setActionError(null);
    try {
      const res = await fetch(
        `/api/organizer/events/${publishTarget.id}/publish`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ expectedUpdatedAt: publishTarget.updatedAt }),
        },
      );
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        setActionError(
          body?.error?.message ||
            "Cannot publish event yet. Open Edit to complete all required fields.",
        );
        setPublishTarget(null);
        return;
      }
      setPublishTarget(null);
      setNoticeMessage(`Published "${publishTarget.title}" to the student feed.`);
      setRefreshTick((t) => t + 1);
    } finally {
      setDialogBusy(false);
    }
  };

  const handleCancel = async (reason: string) => {
    if (!cancelTarget) return;
    setDialogBusy(true);
    setDialogError(null);
    try {
      const res = await fetch(
        `/api/organizer/events/${cancelTarget.id}/cancel`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ reason }),
        },
      );
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        setDialogError(body?.error?.message || "Unable to cancel event.");
        return;
      }
      setCancelTarget(null);
      setNoticeMessage(`Cancelled "${cancelTarget.title}".`);
      setRefreshTick((t) => t + 1);
    } finally {
      setDialogBusy(false);
    }
  };

  const handleDelete = async (reason: string) => {
    if (!deleteTarget) return;
    setDialogBusy(true);
    setDialogError(null);
    try {
      const res = await fetch(`/api/organizer/events/${deleteTarget.id}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        setDialogError(body?.error?.message || "Unable to delete event.");
        return;
      }
      setDeleteTarget(null);
      setNoticeMessage(`Deleted "${deleteTarget.title}".`);
      setRefreshTick((t) => t + 1);
    } finally {
      setDialogBusy(false);
    }
  };

  const renderStatusBadge = (ev: OrganizerEventDto) => {
    if (ev.publicationStatus === "cancelled") {
      return (
        <StatusBadge tone="cancelled" shape="label">
          Cancelled
        </StatusBadge>
      );
    }
    if (ev.publicationStatus === "draft") {
      return (
        <StatusBadge tone="draft" shape="label">
          Draft
        </StatusBadge>
      );
    }
    return (
      <StatusBadge tone={getLifecycleTone(ev.lifecycle)} shape="label">
        {getLifecycleLabel(ev.lifecycle)}
      </StatusBadge>
    );
  };

  return (
    <main className={styles.main}>
      <div className={styles.header}>
        <div>
          <h1 className={styles.title}>Organizer Hub</h1>
          <p className={styles.subtitle}>
            Manage club events, student member rosters, club profiles, and
            event announcements.
          </p>
        </div>

        <div className={styles.headerActions}>
          <button
            type="button"
            className={styles.button}
            onClick={() => setProposeClubOpen(true)}
          >
            + Propose Club
          </button>
          {hasActiveNonSuspendedClub && (
            <Link
              href="/organizer/events/new"
              className={`${styles.button} ${styles.primaryButton}`}
            >
              + Create event
            </Link>
          )}
        </div>
      </div>

      <div className={styles.tabs} role="tablist" aria-label="Organizer sections">
        <button
          type="button"
          role="tab"
          aria-selected={activeSection === "events"}
          className={`${styles.tab} ${activeSection === "events" ? styles.tabActive : ""}`}
          onClick={() => updateParams({ section: null })}
        >
          My Events
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeSection === "clubs"}
          className={`${styles.tab} ${activeSection === "clubs" ? styles.tabActive : ""}`}
          onClick={() => updateParams({ section: "clubs" })}
        >
          My Clubs ({clubs.length})
        </button>
      </div>

      {noticeMessage && (
        <div role="status" className={styles.statusBanner}>
          <span>{noticeMessage}</span>
          <button
            type="button"
            className={`${styles.button} ${styles.smallButton}`}
            onClick={() => setNoticeMessage(null)}
          >
            Dismiss
          </button>
        </div>
      )}

      {suspendedClubs.length > 0 && activeSection === "events" && (
        <div role="alert" className={styles.errorBanner}>
          <div className="grid gap-1">
            <strong>Club suspension notice</strong>
            {suspendedClubs.map((c) => (
              <span key={c.id} className="text-xs">
                <strong>{c.name}</strong> is currently suspended
                {c.statusReason ? ` — "${c.statusReason}".` : "."} Event
                creation and publishing for this club are paused until
                reactivated.
              </span>
            ))}
          </div>
        </div>
      )}

      {activeSection === "clubs" ? (
        <OrganizerClubsSection
          onStatusNotice={(msg) => setNoticeMessage(msg)}
          onClubsUpdated={() => setRefreshTick((t) => t + 1)}
        />
      ) : (
        <>
          {adminNotices.length > 0 && (
            <section
              aria-label="Platform moderation notices"
              className={styles.warningBanner}
            >
              <div className="grid gap-1">
                <strong>Platform moderation notice</strong>
                {adminNotices.slice(0, 3).map((notice) => (
                  <span key={notice.id} className="text-xs">
                    <strong>{notice.eventTitleSnapshot}</strong> was{" "}
                    {notice.action === "cancelled" ? "cancelled" : "removed"} by{" "}
                    {notice.actorNameSnapshot}
                    {notice.reason ? ` — "${notice.reason}"` : "."}
                  </span>
                ))}
              </div>
            </section>
          )}

          <div className={styles.tabs} role="tablist" aria-label="Event status">
        {(
          [
            ["all", "All events"],
            ["published", "Published"],
            ["draft", "Drafts"],
            ["cancelled", "Cancelled"],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={statusParam === key}
            className={`${styles.tab} ${statusParam === key ? styles.tabActive : ""}`}
            onClick={() =>
              updateParams({ status: key === "all" ? null : key, page: null })
            }
          >
            {label}
          </button>
        ))}
      </div>

      <section className={styles.card}>
        <div className={styles.toolbar}>
          <div className={styles.field}>
            <label htmlFor="org-event-search" className={styles.fieldLabel}>
              Search event title or venue
            </label>
            <input
              id="org-event-search"
              type="search"
              className={styles.input}
              placeholder="Search event title or venue..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.currentTarget.value)}
            />
          </div>

          <div className={styles.field}>
            <label htmlFor="org-club-filter" className={styles.fieldLabel}>
              Organizing unit
            </label>
            <select
              id="org-club-filter"
              className={styles.select}
              value={clubParam}
              onChange={(e) =>
                updateParams({ clubId: e.currentTarget.value, page: null })
              }
            >
              <option value="all">All my clubs</option>
              {clubs.map((club) => (
                <option key={club.id} value={club.id}>
                  {club.name}
                </option>
              ))}
            </select>
          </div>

          <div className={styles.field}>
            <label htmlFor="org-lifecycle-filter" className={styles.fieldLabel}>
              Schedule window
            </label>
            <select
              id="org-lifecycle-filter"
              className={styles.select}
              value={lifecycleParam}
              onChange={(e) =>
                updateParams({ lifecycle: e.currentTarget.value, page: null })
              }
            >
              <option value="all">All dates</option>
              <option value="upcoming">Upcoming</option>
              <option value="happening_now">Happening Now</option>
              <option value="archived">Past / Archived</option>
            </select>
          </div>
        </div>

        {(errorMessage || actionError) && (
          <div role="alert" className={`${styles.errorBanner} mt-4`}>
            <span>{actionError || errorMessage}</span>
            <button
              type="button"
              className={`${styles.button} ${styles.smallButton}`}
              onClick={() => {
                setActionError(null);
                setRefreshTick((t) => t + 1);
              }}
            >
              Retry
            </button>
          </div>
        )}

        {loading && events.length === 0 ? (
          <p role="status" className="py-8 text-center text-sm text-[#505965]">
            Loading club events…
          </p>
        ) : clubs.length === 0 ? (
          <div className={styles.emptyState}>
            <p className="m-0 font-semibold text-[#1f2328]">
              No club membership assigned yet
            </p>
            <p className="m-0 text-sm">
              Propose a new club for administrator approval, or ask a platform
              administrator to assign your account to an existing club.
            </p>
            <button
              type="button"
              className={`${styles.button} ${styles.primaryButton}`}
              onClick={() => setProposeClubOpen(true)}
            >
              + Propose Club
            </button>
          </div>
        ) : events.length === 0 ? (
          <div className={styles.emptyState}>
            <p className="m-0 font-semibold text-[#1f2328]">
              No matching events found
            </p>
            <p className="m-0 text-sm">
              Create a new event draft or adjust your current filters.
            </p>
            <Link
              href="/organizer/events/new"
              className={`${styles.button} ${styles.primaryButton}`}
            >
              + Create event
            </Link>
          </div>
        ) : (
          <>
            <div className={`${styles.tableWrap} mt-4`}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>Event</th>
                    <th>Club</th>
                    <th>Schedule</th>
                    <th>Status</th>
                    <th>Registrants</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {events.map((ev) => (
                    <tr key={ev.id}>
                      <td>
                        <div className="flex items-center gap-3">
                          <div className={styles.thumb}>
                            {ev.bannerUrl ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img src={ev.bannerUrl} alt="" />
                            ) : (
                              <span>Banner</span>
                            )}
                          </div>
                          <div className="min-w-0">
                            <Link
                              href={`/organizer/events/${ev.id}`}
                              className="font-bold text-[#1f2328] hover:underline"
                            >
                              {ev.title}
                            </Link>
                            <div className="mt-1 flex flex-wrap gap-1">
                              <StatusBadge>{ev.format}</StatusBadge>
                              {ev.hasDrl && (
                                <span className="rounded-full bg-[#b45309] px-2 py-0.5 text-[11px] font-bold text-white">
                                  {formatDrlBadgeText(
                                    ev.drlCategory,
                                    ev.drlPoints,
                                  )}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="text-sm font-semibold">
                        {ev.club?.name ?? "—"}
                      </td>
                      <td className="text-xs text-[#505965]">
                        <div>{formatEventDateFull(ev.startAt)}</div>
                        <div>{formatEventTimeRange(ev.startAt, ev.endAt)}</div>
                      </td>
                      <td>{renderStatusBadge(ev)}</td>
                      <td className="font-semibold tabular-nums">
                        {ev.registeredCount}
                        {ev.capacity ? ` / ${ev.capacity}` : ""}
                      </td>
                      <td>
                        <div className="flex flex-wrap gap-1.5">
                          <Link
                            href={`/organizer/events/${ev.id}`}
                            className={`${styles.button} ${styles.smallButton}`}
                          >
                            Manage
                          </Link>
                          {ev.publicationStatus !== "cancelled" && (
                            <Link
                              href={`/organizer/events/${ev.id}?view=edit`}
                              className={`${styles.button} ${styles.smallButton}`}
                            >
                              Edit
                            </Link>
                          )}
                          {ev.publicationStatus === "draft" && (
                            <button
                              type="button"
                              className={`${styles.button} ${styles.smallButton} ${styles.primaryButton}`}
                              onClick={() => setPublishTarget(ev)}
                            >
                              Publish
                            </button>
                          )}
                          {ev.publicationStatus === "published" && (
                            <button
                              type="button"
                              className={`${styles.button} ${styles.smallButton} ${styles.dangerOutlineButton}`}
                              onClick={() => {
                                setDialogError(null);
                                setCancelTarget(ev);
                              }}
                            >
                              Cancel
                            </button>
                          )}
                          <button
                            type="button"
                            className={`${styles.button} ${styles.smallButton} ${styles.dangerOutlineButton}`}
                            onClick={() => {
                              setDialogError(null);
                              setDeleteTarget(ev);
                            }}
                          >
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className={`${styles.mobileList} mt-4`}>
              {events.map((ev) => (
                <article key={ev.id} className={styles.mobileCard}>
                  <div className="flex items-start justify-between gap-2">
                    <Link
                      href={`/organizer/events/${ev.id}`}
                      className="font-bold text-[#1f2328] hover:underline"
                    >
                      {ev.title}
                    </Link>
                    {renderStatusBadge(ev)}
                  </div>
                  <div className="text-xs text-[#505965]">
                    {ev.club?.name ?? "—"} · {formatEventDateFull(ev.startAt)} ·{" "}
                    {formatEventTimeRange(ev.startAt, ev.endAt)}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <Link
                      href={`/organizer/events/${ev.id}`}
                      className={`${styles.button} ${styles.smallButton}`}
                    >
                      Manage
                    </Link>
                    {ev.publicationStatus !== "cancelled" && (
                      <Link
                        href={`/organizer/events/${ev.id}?view=edit`}
                        className={`${styles.button} ${styles.smallButton}`}
                      >
                        Edit
                      </Link>
                    )}
                    {ev.publicationStatus === "draft" && (
                      <button
                        type="button"
                        className={`${styles.button} ${styles.smallButton} ${styles.primaryButton}`}
                        onClick={() => setPublishTarget(ev)}
                      >
                        Publish
                      </button>
                    )}
                    <button
                      type="button"
                      className={`${styles.button} ${styles.smallButton} ${styles.dangerOutlineButton}`}
                      onClick={() => {
                        setDialogError(null);
                        setDeleteTarget(ev);
                      }}
                    >
                      Delete
                    </button>
                  </div>
                </article>
              ))}
            </div>

            <div className={styles.pagination}>
              <span>
                Page {pageParam} of {Math.max(totalPages, 1)} ({total} events)
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  className={`${styles.button} ${styles.smallButton}`}
                  disabled={pageParam <= 1 || loading}
                  onClick={() =>
                    updateParams({
                      page: pageParam - 1 <= 1 ? null : String(pageParam - 1),
                    })
                  }
                >
                  Previous
                </button>
                <button
                  type="button"
                  className={`${styles.button} ${styles.smallButton}`}
                  disabled={pageParam >= totalPages || loading}
                  onClick={() =>
                    updateParams({ page: String(pageParam + 1) })
                  }
                >
                  Next
                </button>
              </div>
            </div>
          </>
        )}
      </section>

      <PublishConfirmDialog
        isOpen={Boolean(publishTarget)}
        isSubmitting={dialogBusy}
        title={publishTarget?.title ?? ""}
        clubName={publishTarget?.club?.name ?? "HCMUS Club"}
        startIso={publishTarget?.startAt ?? new Date().toISOString()}
        endIso={publishTarget?.endAt ?? new Date().toISOString()}
        locationSummary={
          publishTarget?.locationName ||
          (publishTarget?.meetingUrl ? "Online · Meeting link" : "Location TBA")
        }
        tags={
          publishTarget?.tags
            .filter((t) => t.slug !== "drl")
            .map((t) => t.name) ?? []
        }
        hasDrl={Boolean(publishTarget?.hasDrl)}
        drlCategory={publishTarget?.drlCategory ?? null}
        drlPoints={publishTarget?.drlPoints ?? null}
        onClose={() => setPublishTarget(null)}
        onConfirm={() => void handlePublish()}
      />

      <CancelEventDialog
        isOpen={Boolean(cancelTarget)}
        isSubmitting={dialogBusy}
        eventTitle={cancelTarget?.title ?? ""}
        registeredCount={cancelTarget?.registeredCount ?? 0}
        syncedCount={cancelTarget?.syncedCalendarCount ?? 0}
        requireReason={false}
        errorMessage={dialogError}
        onClose={() => setCancelTarget(null)}
        onConfirm={(reason) => void handleCancel(reason)}
      />

      <DeleteEventDialog
        isOpen={Boolean(deleteTarget)}
        isSubmitting={dialogBusy}
        eventTitle={deleteTarget?.title ?? ""}
        canHardDelete={Boolean(deleteTarget?.canHardDelete)}
        registeredCount={deleteTarget?.registeredCount ?? 0}
        requireReason={false}
        errorMessage={dialogError}
        onClose={() => setDeleteTarget(null)}
        onConfirm={(reason) => void handleDelete(reason)}
      />
        </>
      )}

      <ProposeClubDialog
        isOpen={proposeClubOpen}
        onClose={() => setProposeClubOpen(false)}
        onProposed={(club) => {
          setProposeClubOpen(false);
          setNoticeMessage(
            `Submitted "${club.name}" for administrator verification.`,
          );
          setRefreshTick((t) => t + 1);
          updateParams({ section: "clubs" });
        }}
      />
    </main>
  );
}
