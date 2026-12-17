"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import type { ClubStatus } from "@/database/schema";
import type { AdminClubDto } from "@/lib/clubs/types";
import { CLUB_CATEGORIES } from "@/lib/clubs/validation";
import { getClubInitials } from "@/lib/events/format";
import { ClubFormDialog, ClubModerationDialog } from "./AdminClubDialogs";
import styles from "./AdminDashboard.module.css";

type StatusFilter = "all" | ClubStatus;

export default function AdminClubManagement({
  onStatusNotice,
  onCountsChanged,
}: {
  onStatusNotice: (message: string) => void;
  onCountsChanged?: (counts: {
    total: number;
    pending: number;
    verified: number;
    suspended: number;
  }) => void;
}) {
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [page, setPage] = useState(1);
  const [refreshTick, setRefreshTick] = useState(0);

  const requestKey = `${debouncedSearch}|${statusFilter}|${categoryFilter}|${page}|${refreshTick}`;
  const [fetchState, setFetchState] = useState<{
    key: string;
    clubs: AdminClubDto[];
    total: number;
    totalPages: number;
    counts: { total: number; pending: number; verified: number; suspended: number };
    error: string | null;
  }>({
    key: "",
    clubs: [],
    total: 0,
    totalPages: 1,
    counts: { total: 0, pending: 0, verified: 0, suspended: 0 },
    error: null,
  });

  const [createOpen, setCreateOpen] = useState(false);
  const [editClub, setEditClub] = useState<AdminClubDto | null>(null);
  const [moderationTarget, setModerationTarget] = useState<{
    club: AdminClubDto;
    action: "approve" | "reject" | "suspend" | "reactivate";
  } | null>(null);

  const loading = fetchState.key !== requestKey;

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
    if (statusFilter !== "all") q.set("status", statusFilter);
    if (categoryFilter !== "all") q.set("category", categoryFilter);
    q.set("page", String(page));

    fetch(`/api/admin/clubs?${q.toString()}`, {
      signal: controller.signal,
      cache: "no-store",
    })
      .then(async (res) => {
        const body = await res.json().catch(() => null);
        if (!res.ok) {
          throw new Error(body?.error?.message || "Failed to load clubs.");
        }
        return body;
      })
      .then((body) => {
        if (controller.signal.aborted) return;
        const counts = body.meta?.counts ?? {
          total: 0,
          pending: 0,
          verified: 0,
          suspended: 0,
        };
        setFetchState({
          key: requestKey,
          clubs: body.data ?? [],
          total: body.meta?.total ?? 0,
          totalPages: body.meta?.totalPages ?? 1,
          counts,
          error: null,
        });
        onCountsChanged?.(counts);
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        if (!controller.signal.aborted) {
          setFetchState((prev) => ({
            ...prev,
            key: requestKey,
            error:
              err instanceof Error ? err.message : "Failed to load clubs.",
          }));
        }
      });

    return () => controller.abort();
  }, [
    categoryFilter,
    debouncedSearch,
    onCountsChanged,
    page,
    requestKey,
    statusFilter,
  ]);

  const renderStatusBadge = (club: AdminClubDto) => {
    if (club.status === "verified") {
      return (
        <span className={`${styles.badge} ${styles.badgeActive}`}>
          Verified
        </span>
      );
    }
    if (club.status === "pending") {
      return (
        <span className={`${styles.badge} ${styles.badgeWarning}`}>
          Pending approval
        </span>
      );
    }
    return (
      <span className={`${styles.badge} ${styles.badgeSuspended}`}>
        Suspended
      </span>
    );
  };

  const renderActions = (club: AdminClubDto) => (
    <div className="flex flex-wrap gap-1.5">
      {club.status === "pending" && (
        <>
          <button
            type="button"
            className={`${styles.button} ${styles.primaryButton}`}
            onClick={() => setModerationTarget({ club, action: "approve" })}
          >
            Approve
          </button>
          <button
            type="button"
            className={`${styles.button} ${styles.dangerButton}`}
            onClick={() => setModerationTarget({ club, action: "reject" })}
          >
            Reject
          </button>
        </>
      )}
      {club.status === "verified" && (
        <>
          <Link
            href={`/clubs/${club.slug}`}
            className={styles.button}
            style={{ textDecoration: "none" }}
          >
            Public page
          </Link>
          <button
            type="button"
            className={`${styles.button} ${styles.dangerButton}`}
            onClick={() => setModerationTarget({ club, action: "suspend" })}
          >
            Suspend
          </button>
        </>
      )}
      {club.status === "suspended" && (
        <button
          type="button"
          className={`${styles.button} ${styles.primaryButton}`}
          onClick={() => setModerationTarget({ club, action: "reactivate" })}
        >
          Reactivate
        </button>
      )}
      <button
        type="button"
        className={styles.button}
        onClick={() => setEditClub(club)}
      >
        Edit &amp; Organizers
      </button>
    </div>
  );

  return (
    <section
      id="panel-clubs"
      role="tabpanel"
      aria-labelledby="tab-clubs"
      className={styles.card}
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e6e8ec] pb-3 mb-4">
        <div className="flex flex-wrap gap-2">
          {(
            [
              ["all", `All (${fetchState.counts.total})`],
              ["pending", `Pending (${fetchState.counts.pending})`],
              ["verified", `Verified (${fetchState.counts.verified})`],
              ["suspended", `Suspended (${fetchState.counts.suspended})`],
            ] as const
          ).map(([val, label]) => (
            <button
              key={val}
              type="button"
              className={`${styles.button} ${
                statusFilter === val ? styles.primaryButton : ""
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

        <button
          type="button"
          className={`${styles.button} ${styles.primaryButton}`}
          onClick={() => setCreateOpen(true)}
        >
          + Create Club
        </button>
      </div>

      <div className={styles.auditToolbar}>
        <div className={styles.field}>
          <label htmlFor="admin-club-search">
            Search club name, slug, or description
          </label>
          <input
            id="admin-club-search"
            type="search"
            className={styles.input}
            placeholder="Search club name or slug..."
            value={searchInput}
            onChange={(e) => setSearchInput(e.currentTarget.value)}
          />
        </div>

        <div className={styles.field}>
          <label htmlFor="admin-club-category">Category</label>
          <select
            id="admin-club-category"
            className={styles.select}
            value={categoryFilter}
            onChange={(e) => {
              setCategoryFilter(e.currentTarget.value);
              setPage(1);
            }}
          >
            <option value="all">All categories</option>
            {CLUB_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>
      </div>

      {fetchState.error && (
        <div role="alert" className={`${styles.errorBanner} mt-4`}>
          <span>{fetchState.error}</span>
          <button
            type="button"
            className={styles.button}
            onClick={() => setRefreshTick((t) => t + 1)}
          >
            Retry
          </button>
        </div>
      )}

      {loading && fetchState.clubs.length === 0 ? (
        <p role="status" className="py-8 text-center text-sm text-[#505965]">
          Loading clubs…
        </p>
      ) : fetchState.clubs.length === 0 ? (
        <div className={styles.emptyState}>
          <p className="m-0 font-semibold text-[#1f2328]">No matching clubs</p>
          <p className="m-0 text-sm">
            Adjust search or status filters, or create a new club directly.
          </p>
        </div>
      ) : (
        <>
          <div className={`${styles.tableWrap} mt-4`}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Club</th>
                  <th>Status</th>
                  <th>Organizers</th>
                  <th>Metrics</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {fetchState.clubs.map((club) => (
                  <tr key={club.id}>
                    <td>
                      <div className="flex items-start gap-3">
                        <div className="h-10 w-10 shrink-0 rounded-full border border-[#d8dce2] bg-[#eef3fa] text-[#003f88] text-xs font-bold grid place-items-center overflow-hidden">
                          {club.logoUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={club.logoUrl}
                              alt=""
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            getClubInitials(club.name)
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className={styles.primaryText}>{club.name}</div>
                          <div className={styles.secondaryText}>
                            /{club.slug}
                            {club.category ? ` · ${club.category}` : ""}
                          </div>
                          {club.contactEmail && (
                            <div className={styles.secondaryText}>
                              {club.contactEmail}
                            </div>
                          )}
                        </div>
                      </div>
                    </td>
                    <td>
                      <div>{renderStatusBadge(club)}</div>
                      {club.status === "suspended" && club.statusReason && (
                        <div className="mt-1.5 text-xs text-[#a5271c] max-w-[220px]">
                          Reason: {club.statusReason}
                        </div>
                      )}
                    </td>
                    <td>
                      {club.organizers.length > 0 ? (
                        <div className="grid gap-1">
                          {club.organizers.slice(0, 3).map((org) => (
                            <div
                              key={org.userId}
                              className="text-xs text-[#1f2328]"
                            >
                              <span className="font-semibold">
                                {org.fullName}
                              </span>{" "}
                              <span className="text-[#505965]">
                                ({org.email})
                              </span>
                            </div>
                          ))}
                          {club.organizers.length > 3 && (
                            <span className="text-xs text-[#505965]">
                              +{club.organizers.length - 3} more
                            </span>
                          )}
                        </div>
                      ) : (
                        <span className={styles.secondaryText}>
                          Unassigned
                        </span>
                      )}
                    </td>
                    <td className="text-xs text-[#505965] tabular-nums whitespace-nowrap">
                      <div>
                        <strong className="text-[#1f2328]">
                          {club.memberCount}
                        </strong>{" "}
                        members
                      </div>
                      <div>
                        <strong className="text-[#1f2328]">
                          {club.subscriberCount}
                        </strong>{" "}
                        followers
                      </div>
                      <div>
                        <strong className="text-[#1f2328]">
                          {club.eventCount}
                        </strong>{" "}
                        events
                      </div>
                    </td>
                    <td>{renderActions(club)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className={`${styles.mobileList} mt-4`}>
            {fetchState.clubs.map((club) => (
              <article key={club.id} className={styles.mobileCard}>
                <div className={styles.mobileCardTop}>
                  <div>
                    <div className={styles.primaryText}>{club.name}</div>
                    <div className={styles.secondaryText}>
                      /{club.slug}
                      {club.category ? ` · ${club.category}` : ""}
                    </div>
                  </div>
                  {renderStatusBadge(club)}
                </div>
                {club.status === "suspended" && club.statusReason && (
                  <div className="text-xs text-[#a5271c]">
                    Suspension reason: {club.statusReason}
                  </div>
                )}
                <div className="text-xs text-[#505965] tabular-nums">
                  {club.organizerCount} organizers · {club.memberCount} members
                  · {club.subscriberCount} followers · {club.eventCount} events
                </div>
                {renderActions(club)}
              </article>
            ))}
          </div>

          <div className={styles.pagination}>
            <span>
              Page {page} of {Math.max(fetchState.totalPages, 1)} (
              {fetchState.total} clubs)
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
                disabled={page >= fetchState.totalPages || loading}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </button>
            </div>
          </div>
        </>
      )}

      {createOpen && (
        <ClubFormDialog
          club={null}
          onClose={() => setCreateOpen(false)}
          onSaved={(msg) => {
            setCreateOpen(false);
            onStatusNotice(msg);
            setRefreshTick((t) => t + 1);
          }}
        />
      )}

      {editClub && (
        <ClubFormDialog
          club={editClub}
          onClose={() => setEditClub(null)}
          onSaved={(msg) => {
            setEditClub(null);
            onStatusNotice(msg);
            setRefreshTick((t) => t + 1);
          }}
        />
      )}

      {moderationTarget && (
        <ClubModerationDialog
          club={moderationTarget.club}
          action={moderationTarget.action}
          onClose={() => setModerationTarget(null)}
          onCompleted={(msg) => {
            setModerationTarget(null);
            onStatusNotice(msg);
            setRefreshTick((t) => t + 1);
          }}
        />
      )}
    </section>
  );
}
