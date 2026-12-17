"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { formatDrlBadgeText } from "@/lib/events/drl";
import {
  formatEventDateFull,
  formatEventTimeRange,
  getLifecycleLabel,
  getLifecycleTone,
} from "@/lib/events/format";
import type { ManagedClubOption, OrganizerEventDto } from "@/lib/events/types";
import {
  CancelEventDialog,
  DeleteEventDialog,
} from "../organizer/EventConfirmDialogs";
import orgStyles from "../organizer/Organizer.module.css";
import { StatusBadge } from "../shared/StatusBadge";
import styles from "./AdminDashboard.module.css";

type StatusFilter = "all" | "published" | "draft" | "cancelled";

export default function AdminEventModeration({
  onStatusNotice,
}: {
  onStatusNotice: (message: string) => void;
}) {
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [clubId, setClubId] = useState("all");
  const [lifecycle, setLifecycle] = useState("all");
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [page, setPage] = useState(1);

  const [refreshTick, setRefreshTick] = useState(0);

  const requestKey = `${debouncedSearch}|${clubId}|${statusFilter}|${lifecycle}|${page}|${refreshTick}`;
  const [fetchState, setFetchState] = useState<{
    key: string;
    events: OrganizerEventDto[];
    clubs: ManagedClubOption[];
    total: number;
    totalPages: number;
    error: string | null;
  }>({
    key: "",
    events: [],
    clubs: [],
    total: 0,
    totalPages: 1,
    error: null,
  });

  const loading = fetchState.key !== requestKey;
  const events = fetchState.events;
  const clubs = fetchState.clubs;
  const total = fetchState.total;
  const totalPages = fetchState.totalPages;
  const errorMessage = fetchState.error;

  const [cancelTarget, setCancelTarget] = useState<OrganizerEventDto | null>(
    null,
  );
  const [deleteTarget, setDeleteTarget] = useState<OrganizerEventDto | null>(
    null,
  );
  const [dialogBusy, setDialogBusy] = useState(false);
  const [dialogError, setDialogError] = useState<string | null>(null);

  useEffect(() => {
    const handle = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 180);
    return () => window.clearTimeout(handle);
  }, [searchInput]);

  useEffect(() => {
    const controller = new AbortController();
    const q = new URLSearchParams();
    if (debouncedSearch) q.set("search", debouncedSearch);
    if (clubId !== "all") q.set("clubId", clubId);
    if (statusFilter !== "all") q.set("status", statusFilter);
    if (lifecycle !== "all") q.set("lifecycle", lifecycle);
    q.set("page", String(page));

    fetch(`/api/admin/events?${q.toString()}`, {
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
          total: body.meta?.total ?? 0,
          totalPages: body.meta?.totalPages ?? 1,
          error: null,
        });
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        if (!controller.signal.aborted) {
          setFetchState((prev) => ({
            ...prev,
            key: requestKey,
            error:
              err instanceof Error ? err.message : "Failed to load events.",
          }));
        }
      });

    return () => controller.abort();
  }, [clubId, debouncedSearch, lifecycle, page, requestKey, statusFilter]);

  const handleAdminCancel = async (reason: string) => {
    if (!cancelTarget) return;
    setDialogBusy(true);
    setDialogError(null);
    try {
      const res = await fetch(`/api/admin/events/${cancelTarget.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "cancel", reason }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        setDialogError(body?.error?.message || "Unable to cancel event.");
        return;
      }
      const title = cancelTarget.title;
      const emailedCount = body?.emailDelivery?.recipientCount ?? 0;
      setCancelTarget(null);
      onStatusNotice(
        emailedCount > 0
          ? `Cancelled "${title}" — notified ${emailedCount} club organizer(s) by email and recorded the reason.`
          : `Cancelled "${title}" and recorded reason for club organizers.`,
      );
      setRefreshTick((t) => t + 1);
    } finally {
      setDialogBusy(false);
    }
  };

  const handleAdminDelete = async (reason: string) => {
    if (!deleteTarget) return;
    setDialogBusy(true);
    setDialogError(null);
    try {
      const res = await fetch(`/api/admin/events/${deleteTarget.id}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        setDialogError(body?.error?.message || "Unable to delete event.");
        return;
      }
      const title = deleteTarget.title;
      const emailedCount =
        body?.emailDelivery?.recipientCount ??
        body?.data?.emailDelivery?.recipientCount ??
        0;
      setDeleteTarget(null);
      onStatusNotice(
        emailedCount > 0
          ? `Removed "${title}" — sent UC16 email notification with reason to ${emailedCount} club organizer(s).`
          : `Removed "${title}" and notified the owning club organizers.`,
      );
      setRefreshTick((t) => t + 1);
    } finally {
      setDialogBusy(false);
    }
  };

  const renderBadge = (ev: OrganizerEventDto) => {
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
    <section
      id="panel-events"
      role="tabpanel"
      aria-labelledby="tab-events"
      className={styles.card}
    >
      <div className="flex flex-wrap gap-2 border-b border-[#e6e8ec] pb-3 mb-4">
        {(
          [
            ["all", "All events"],
            ["published", "Published"],
            ["draft", "Drafts"],
            ["cancelled", "Cancelled"],
          ] as const
        ).map(([val, label]) => (
          <button
            key={val}
            type="button"
            className={`${orgStyles.button} ${orgStyles.smallButton} ${
              statusFilter === val ? orgStyles.primaryButton : ""
            }`}
            onClick={() => {
              setStatusFilter(val);
              setPage(1);
            }}
          >
            {label}
          </button>
        ))}
      </div>

      <div className={styles.toolbar}>
        <div className={styles.field}>
          <label htmlFor="admin-event-search">
            Search event title or club
          </label>
          <input
            id="admin-event-search"
            type="search"
            className={styles.input}
            placeholder="Search event title or club..."
            value={searchInput}
            onChange={(e) => setSearchInput(e.currentTarget.value)}
          />
        </div>

        <div className={styles.field}>
          <label htmlFor="admin-event-club">Club</label>
          <select
            id="admin-event-club"
            className={styles.select}
            value={clubId}
            onChange={(e) => {
              setClubId(e.currentTarget.value);
              setPage(1);
            }}
          >
            <option value="all">All clubs</option>
            {clubs.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        <div className={styles.field}>
          <label htmlFor="admin-event-lifecycle">Schedule</label>
          <select
            id="admin-event-lifecycle"
            className={styles.select}
            value={lifecycle}
            onChange={(e) => {
              setLifecycle(e.currentTarget.value);
              setPage(1);
            }}
          >
            <option value="all">All dates</option>
            <option value="upcoming">Upcoming</option>
            <option value="happening_now">Happening Now</option>
            <option value="archived">Past / Archived</option>
          </select>
        </div>
      </div>

      {errorMessage && (
        <div role="alert" className={`${styles.errorBanner} mt-4`}>
          <span>{errorMessage}</span>
          <button
            type="button"
            className={styles.button}
            onClick={() => setRefreshTick((t) => t + 1)}
          >
            Retry
          </button>
        </div>
      )}

      {loading && events.length === 0 ? (
        <p role="status" className="py-8 text-center text-sm text-[#505965]">
          Loading platform events…
        </p>
      ) : events.length === 0 ? (
        <div className={styles.emptyState}>
          <p className="m-0 font-semibold text-[#1f2328]">No matching events</p>
          <p className="m-0 text-sm">
            Adjust search keywords, club filter, or status filter.
          </p>
        </div>
      ) : (
        <>
          <div className={`${styles.tableWrap} mt-4`}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Event</th>
                  <th>Club</th>
                  <th>Date</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {events.map((ev) => (
                  <tr key={ev.id}>
                    <td>
                      <div className={styles.primaryText}>{ev.title}</div>
                      <div className="mt-1 flex flex-wrap gap-1">
                        <StatusBadge>{ev.format}</StatusBadge>
                        {ev.hasDrl && (
                          <span className="rounded-full bg-[#b45309] px-2 py-0.5 text-[11px] font-bold text-white">
                            {formatDrlBadgeText(ev.drlCategory, ev.drlPoints)}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className={styles.secondaryText}>
                      {ev.club?.name ?? "HCMUS Campus"}
                    </td>
                    <td className={styles.secondaryText}>
                      <div>{formatEventDateFull(ev.startAt)}</div>
                      <div>{formatEventTimeRange(ev.startAt, ev.endAt)}</div>
                    </td>
                    <td>{renderBadge(ev)}</td>
                    <td>
                      <div className="flex flex-wrap gap-1.5">
                        <Link
                          href={`/organizer/events/${ev.id}`}
                          className={`${orgStyles.button} ${orgStyles.smallButton}`}
                        >
                          View
                        </Link>
                        {ev.publicationStatus === "published" && (
                          <button
                            type="button"
                            className={`${orgStyles.button} ${orgStyles.smallButton} ${orgStyles.dangerOutlineButton}`}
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
                          className={`${orgStyles.button} ${orgStyles.smallButton} ${orgStyles.dangerButton}`}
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
                <div className={styles.mobileCardTop}>
                  <div className={styles.primaryText}>{ev.title}</div>
                  {renderBadge(ev)}
                </div>
                <div className={styles.secondaryText}>
                  {ev.club?.name ?? "HCMUS Campus"} ·{" "}
                  {formatEventDateFull(ev.startAt)}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <Link
                    href={`/organizer/events/${ev.id}`}
                    className={`${orgStyles.button} ${orgStyles.smallButton}`}
                  >
                    View
                  </Link>
                  {ev.publicationStatus === "published" && (
                    <button
                      type="button"
                      className={`${orgStyles.button} ${orgStyles.smallButton} ${orgStyles.dangerOutlineButton}`}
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
                    className={`${orgStyles.button} ${orgStyles.smallButton} ${orgStyles.dangerButton}`}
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
              Page {page} of {Math.max(totalPages, 1)} ({total} events)
            </span>
            <div className={styles.paginationActions}>
              <button
                type="button"
                className={styles.button}
                disabled={page <= 1 || loading}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Previous
              </button>
              <button
                type="button"
                className={styles.button}
                disabled={page >= totalPages || loading}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </button>
            </div>
          </div>
        </>
      )}

      <CancelEventDialog
        isOpen={Boolean(cancelTarget)}
        isSubmitting={dialogBusy}
        eventTitle={cancelTarget?.title ?? ""}
        registeredCount={cancelTarget?.registeredCount ?? 0}
        syncedCount={cancelTarget?.syncedCalendarCount ?? 0}
        requireReason={true}
        errorMessage={dialogError}
        onClose={() => setCancelTarget(null)}
        onConfirm={(reason) => void handleAdminCancel(reason)}
      />

      <DeleteEventDialog
        isOpen={Boolean(deleteTarget)}
        isSubmitting={dialogBusy}
        eventTitle={deleteTarget?.title ?? ""}
        canHardDelete={Boolean(deleteTarget?.canHardDelete)}
        registeredCount={deleteTarget?.registeredCount ?? 0}
        requireReason={true}
        errorMessage={dialogError}
        onClose={() => setDeleteTarget(null)}
        onConfirm={(reason) => void handleAdminDelete(reason)}
      />
    </section>
  );
}
