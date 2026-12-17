"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  formatEventDateFull,
  formatEventTimeRange,
} from "@/lib/events/format";
import {
  FEED_SOURCE_SITES,
  type FeedCheckpointDto,
  type FeedFetchErrorDto,
  type FeedFetchRunDto,
  type FeedQueueBucketFilter,
  type FeedQueueCountsDto,
  type FeedQueueItemDto,
  type FeedQueueSortKey,
} from "@/lib/feed/types";
import adminStyles from "./AdminDashboard.module.css";
import styles from "./FeedReview.module.css";

type SubView = "queue" | "runs" | "errors";

interface AdminFeedReviewQueueProps {
  onStatusNotice: (message: string) => void;
  onPendingCountChange: (count: number) => void;
}

const DEFAULT_COUNTS: FeedQueueCountsDto = {
  pending: 0,
  needsAttention: 0,
  approved: 0,
  rejected: 0,
  nonEvents: 0,
};

function formatShortTimestamp(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Ho_Chi_Minh",
  }).format(d);
}

function getRunStatusTone(status: FeedFetchRunDto["status"]): string {
  if (status === "succeeded") return adminStyles.badgeActive;
  if (status === "failed") return adminStyles.badgeSuspended;
  return adminStyles.badgeWarning;
}

export default function AdminFeedReviewQueue({
  onStatusNotice,
  onPendingCountChange,
}: AdminFeedReviewQueueProps) {
  const [subView, setSubView] = useState<SubView>("queue");
  const [bucket, setBucket] = useState<FeedQueueBucketFilter>("pending");
  const [sourceSite, setSourceSite] = useState("all");
  const [sort, setSort] = useState<FeedQueueSortKey>("newest");
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [page, setPage] = useState(1);
  const [refreshTick, setRefreshTick] = useState(0);

  // Operations bar state
  const [runSite, setRunSite] = useState("all");
  const [runMode, setRunMode] = useState("full");
  const [runLimit, setRunLimit] = useState("20");
  const [runBusy, setRunBusy] = useState(false);

  // Queue data (requestKey + AbortController avoids synchronous setState in effects)
  const queueRequestKey = `${bucket}|${sourceSite}|${debouncedSearch}|${sort}|${page}|${refreshTick}`;
  const [queueFetch, setQueueFetch] = useState<{
    key: string;
    items: FeedQueueItemDto[];
    counts: FeedQueueCountsDto;
    total: number;
    totalPages: number;
    error: string | null;
  }>({
    key: "",
    items: [],
    counts: DEFAULT_COUNTS,
    total: 0,
    totalPages: 1,
    error: null,
  });

  const queueLoading = queueFetch.key !== queueRequestKey;
  const items = queueFetch.items;
  const counts = queueFetch.counts;
  const total = queueFetch.total;
  const totalPages = queueFetch.totalPages;
  const queueError = queueFetch.error;

  // Runs, checkpoints, errors
  const [runs, setRuns] = useState<FeedFetchRunDto[]>([]);
  const [checkpoints, setCheckpoints] = useState<FeedCheckpointDto[]>([]);
  const [errors, setErrors] = useState<FeedFetchErrorDto[]>([]);
  const [errorsTotal, setErrorsTotal] = useState(0);
  const [newCheckpointTime, setNewCheckpointTime] = useState("08:00");
  const [checkpointBusy, setCheckpointBusy] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 180);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    const controller = new AbortController();
    const q = new URLSearchParams();
    q.set("status", bucket);
    if (sourceSite !== "all") q.set("sourceSite", sourceSite);
    if (debouncedSearch) q.set("search", debouncedSearch);
    q.set("sort", sort);
    q.set("page", String(page));
    q.set("limit", "15");

    fetch(`/api/admin/feed/items?${q.toString()}`, {
      signal: controller.signal,
      cache: "no-store",
    })
      .then(async (res) => {
        const body = await res.json().catch(() => null);
        if (!res.ok) {
          throw new Error(
            body?.error?.message || "Failed to load extracted feed queue.",
          );
        }
        return body;
      })
      .then((body) => {
        if (controller.signal.aborted) return;
        const nextCounts = body.counts ?? DEFAULT_COUNTS;
        setQueueFetch({
          key: queueRequestKey,
          items: body.data ?? [],
          counts: nextCounts,
          total: body.meta?.total ?? 0,
          totalPages: Math.max(body.meta?.totalPages ?? 1, 1),
          error: null,
        });
        onPendingCountChange(nextCounts.pending ?? 0);
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        if (!controller.signal.aborted) {
          setQueueFetch((prev) => ({
            ...prev,
            key: queueRequestKey,
            error:
              err instanceof Error ? err.message : "Failed to load feed queue.",
          }));
        }
      });

    return () => controller.abort();
  }, [
    bucket,
    debouncedSearch,
    onPendingCountChange,
    page,
    queueRequestKey,
    sort,
    sourceSite,
  ]);

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      fetch("/api/admin/feed/runs?limit=15", {
        signal: controller.signal,
        cache: "no-store",
      }),
      fetch("/api/admin/feed/checkpoints", {
        signal: controller.signal,
        cache: "no-store",
      }),
      fetch("/api/admin/feed/errors?limit=25", {
        signal: controller.signal,
        cache: "no-store",
      }),
    ])
      .then(async ([runsRes, cpRes, errRes]) => {
        const [runsBody, cpBody, errBody] = await Promise.all([
          runsRes.json().catch(() => null),
          cpRes.json().catch(() => null),
          errRes.json().catch(() => null),
        ]);
        if (controller.signal.aborted) return;
        if (runsRes.ok && runsBody?.data) setRuns(runsBody.data);
        if (cpRes.ok && cpBody?.data) setCheckpoints(cpBody.data);
        if (errRes.ok && errBody?.data) {
          setErrors(errBody.data);
          setErrorsTotal(errBody.meta?.total ?? errBody.data.length);
        }
      })
      .catch(() => undefined);

    return () => controller.abort();
  }, [refreshTick]);

  const activeRun = runs.find(
    (r) => r.status === "queued" || r.status === "running",
  );
  const hasActiveRun = Boolean(activeRun);

  useEffect(() => {
    if (!hasActiveRun) return;
    const interval = window.setInterval(() => {
      setRefreshTick((t) => t + 1);
    }, 3000);
    return () => window.clearInterval(interval);
  }, [hasActiveRun]);

  const latestRun = runs[0] ?? null;

  async function handleCancelRun(runId: string) {
    setRunBusy(true);
    try {
      const res = await fetch(`/api/admin/feed/runs/${runId}/cancel`, {
        method: "POST",
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        onStatusNotice(body?.error?.message || "Could not cancel feed run.");
        return;
      }
      onStatusNotice("Stopped the active feed run.");
      setRefreshTick((t) => t + 1);
    } finally {
      setRunBusy(false);
    }
  }

  async function handleTriggerRun(action?: "sqlite_import") {
    setRunBusy(true);
    try {
      const payload =
        action === "sqlite_import"
          ? { action: "sqlite_import" }
          : {
              site: runSite,
              mode: runMode,
              limit: Number(runLimit) || 20,
            };
      const res = await fetch("/api/admin/feed/runs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        onStatusNotice(
          body?.error?.message || "Could not start feed extraction run.",
        );
        return;
      }
      onStatusNotice(
        action === "sqlite_import"
          ? "Started importing local SQLite staging records into PostgreSQL."
          : `Started ${runMode} extraction run for "${runSite}".`,
      );
      setRefreshTick((t) => t + 1);
    } finally {
      setRunBusy(false);
    }
  }

  async function handleCreateCheckpoint(e: React.FormEvent) {
    e.preventDefault();
    setCheckpointBusy(true);
    try {
      const res = await fetch("/api/admin/feed/checkpoints", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fetchTime: newCheckpointTime }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        onStatusNotice(
          body?.error?.message || "Could not add checkpoint time.",
        );
        return;
      }
      onStatusNotice(`Added daily fetch checkpoint at ${newCheckpointTime} (GMT+7).`);
      setRefreshTick((t) => t + 1);
    } finally {
      setCheckpointBusy(false);
    }
  }

  async function handleToggleCheckpoint(cp: FeedCheckpointDto) {
    setCheckpointBusy(true);
    try {
      const res = await fetch(`/api/admin/feed/checkpoints/${cp.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: !cp.isActive }),
      });
      if (res.ok) {
        setRefreshTick((t) => t + 1);
      }
    } finally {
      setCheckpointBusy(false);
    }
  }

  async function handleDeleteCheckpoint(cp: FeedCheckpointDto) {
    setCheckpointBusy(true);
    try {
      const res = await fetch(`/api/admin/feed/checkpoints/${cp.id}`, {
        method: "DELETE",
      });
      if (res.ok) {
        onStatusNotice(`Removed checkpoint ${cp.fetchTime}.`);
        setRefreshTick((t) => t + 1);
      }
    } finally {
      setCheckpointBusy(false);
    }
  }

  const reviewLinkQuery = new URLSearchParams();
  reviewLinkQuery.set("status", bucket);
  if (sourceSite !== "all") reviewLinkQuery.set("sourceSite", sourceSite);
  if (debouncedSearch) reviewLinkQuery.set("search", debouncedSearch);
  if (sort !== "newest") reviewLinkQuery.set("sort", sort);
  const querySuffix = reviewLinkQuery.toString()
    ? `?${reviewLinkQuery.toString()}`
    : "";

  return (
    <section
      id="panel-feed-review"
      role="tabpanel"
      aria-labelledby="tab-feed-review"
      className={styles.stack}
    >
      {/* Pipeline Operations Strip */}
      <div className={styles.opsCard}>
        <div className={styles.opsControls}>
          <div className={adminStyles.field}>
            <label htmlFor="feed-run-site">Source Website</label>
            <select
              id="feed-run-site"
              className={adminStyles.select}
              value={runSite}
              onChange={(e) => setRunSite(e.currentTarget.value)}
            >
              <option value="all">All active sites (FBB + HCMUS)</option>
              {FEED_SOURCE_SITES.filter((s) => s.enabled).map((site) => (
                <option key={site.key} value={site.key}>
                  {site.label}
                </option>
              ))}
            </select>
          </div>

          <div className={adminStyles.field}>
            <label htmlFor="feed-run-mode">Pipeline Mode</label>
            <select
              id="feed-run-mode"
              className={adminStyles.select}
              value={runMode}
              onChange={(e) => setRunMode(e.currentTarget.value)}
            >
              <option value="full">Retrieve &amp; Extract</option>
              <option value="retrieve">Retrieve posts only</option>
              <option value="extract">Extract pending posts</option>
            </select>
          </div>

          <div className={adminStyles.field}>
            <label htmlFor="feed-run-limit">Limit</label>
            <input
              id="feed-run-limit"
              type="number"
              min={1}
              max={100}
              className={adminStyles.input}
              value={runLimit}
              onChange={(e) => setRunLimit(e.currentTarget.value)}
            />
          </div>

          <button
            type="button"
            className={`${adminStyles.button} ${adminStyles.primaryButton}`}
            disabled={runBusy || hasActiveRun}
            onClick={() => void handleTriggerRun()}
          >
            {hasActiveRun ? "Pipeline Running…" : "Run Extraction"}
          </button>

          <button
            type="button"
            className={adminStyles.button}
            disabled={runBusy || hasActiveRun}
            onClick={() => void handleTriggerRun("sqlite_import")}
            title="Import rows from pipeline/data/retrieval.db if present"
          >
            Import SQLite
          </button>
        </div>

        <div className={styles.opsStatusRow}>
          <div>
            <span
              className={`${styles.statusDot} ${
                hasActiveRun
                  ? styles.statusDotRunning
                  : latestRun?.status === "failed"
                    ? styles.statusDotFailed
                    : ""
              }`}
              aria-hidden="true"
            />
            {hasActiveRun ? (
              <strong>
                Running {latestRun?.sourceSite ?? "feed"} ({latestRun?.runType})…
              </strong>
            ) : latestRun ? (
              <span>
                Last run ({latestRun.sourceSite ?? "club"} · {latestRun.runType}):{" "}
                <strong>{latestRun.status}</strong> · {latestRun.itemsFetched}{" "}
                posts, {latestRun.eventsExtracted} events ·{" "}
                {formatShortTimestamp(latestRun.startedAt)}
                {latestRun.errorMessage ? ` — ${latestRun.errorMessage}` : ""}
              </span>
            ) : (
              <span>No extraction runs recorded yet.</span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {activeRun && (
              <button
                type="button"
                className={styles.miniBtn}
                disabled={runBusy}
                onClick={() => void handleCancelRun(activeRun.id)}
              >
                Stop Run
              </button>
            )}
            <button
              type="button"
              className={styles.miniBtn}
              onClick={() => setRefreshTick((t) => t + 1)}
            >
              Refresh
            </button>
          </div>
        </div>
      </div>

      {/* Main Queue / Schedule / Errors Card */}
      <div className={adminStyles.card}>
        <div className={styles.subTabs} role="tablist" aria-label="Feed views">
          <button
            type="button"
            role="tab"
            aria-selected={subView === "queue"}
            className={`${styles.subTabBtn} ${
              subView === "queue" ? styles.subTabBtnActive : ""
            }`}
            onClick={() => setSubView("queue")}
          >
            Review Queue ({counts.pending})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subView === "runs"}
            className={`${styles.subTabBtn} ${
              subView === "runs" ? styles.subTabBtnActive : ""
            }`}
            onClick={() => setSubView("runs")}
          >
            Runs &amp; Schedule ({runs.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subView === "errors"}
            className={`${styles.subTabBtn} ${
              subView === "errors" ? styles.subTabBtnActive : ""
            }`}
            onClick={() => setSubView("errors")}
          >
            Fetch Errors ({errorsTotal})
          </button>
        </div>

        {subView === "queue" && (
          <div className={`${styles.stack} mt-4`}>
            <div className={styles.pillRow}>
              {(
                [
                  ["pending", `Pending (${counts.pending})`],
                  ["needs_attention", `Needs Attention (${counts.needsAttention})`],
                  ["approved", `Approved (${counts.approved})`],
                  ["rejected", `Disapproved (${counts.rejected})`],
                  ["non_events", `Non-events (${counts.nonEvents})`],
                  ["all", "All"],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  className={`${styles.filterPill} ${
                    bucket === key ? styles.filterPillActive : ""
                  }`}
                  onClick={() => {
                    setBucket(key);
                    setPage(1);
                  }}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className={styles.queueToolbar}>
              <div className={adminStyles.field}>
                <label htmlFor="feed-queue-search">Search title or URL</label>
                <input
                  id="feed-queue-search"
                  type="search"
                  className={adminStyles.input}
                  placeholder="Search extracted title, post title, or URL..."
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.currentTarget.value)}
                />
              </div>

              <div className={adminStyles.field}>
                <label htmlFor="feed-queue-site">Source Site</label>
                <select
                  id="feed-queue-site"
                  className={adminStyles.select}
                  value={sourceSite}
                  onChange={(e) => {
                    setSourceSite(e.currentTarget.value);
                    setPage(1);
                  }}
                >
                  <option value="all">All sources</option>
                  {FEED_SOURCE_SITES.map((s) => (
                    <option key={s.key} value={s.key}>
                      {s.key}
                    </option>
                  ))}
                </select>
              </div>

              <div className={adminStyles.field}>
                <label htmlFor="feed-queue-sort">Sort by</label>
                <select
                  id="feed-queue-sort"
                  className={adminStyles.select}
                  value={sort}
                  onChange={(e) => {
                    setSort(e.currentTarget.value as FeedQueueSortKey);
                    setPage(1);
                  }}
                >
                  <option value="newest">Newest extracted</option>
                  <option value="oldest">Oldest extracted</option>
                  <option value="start_soonest">Event date (soonest)</option>
                </select>
              </div>
            </div>

            {queueError && (
              <div role="alert" className={adminStyles.errorBanner}>
                <span>{queueError}</span>
                <button
                  type="button"
                  className={adminStyles.button}
                  onClick={() => setRefreshTick((t) => t + 1)}
                >
                  Retry
                </button>
              </div>
            )}

            {queueLoading && items.length === 0 ? (
              <p role="status" className="py-8 text-center text-sm text-[#505965]">
                Loading extracted events…
              </p>
            ) : items.length === 0 ? (
              <div className={adminStyles.emptyState}>
                <p className="m-0 font-semibold text-[#1f2328]">
                  No extracted items in this view
                </p>
                <p className="m-0 text-sm">
                  Run extraction above or import an existing SQLite staging file
                  to populate the review queue.
                </p>
              </div>
            ) : (
              <>
                <div className={adminStyles.tableWrap}>
                  <table className={adminStyles.table}>
                    <thead>
                      <tr>
                        <th>Event Candidate</th>
                        <th>Source</th>
                        <th>Extracted Schedule</th>
                        <th>Readiness</th>
                        <th>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {items.map((item) => {
                        const displayTitle =
                          item.title || item.rawTitle || item.postUrl;
                        return (
                          <tr key={item.id}>
                            <td>
                              <div className={styles.thumbCell}>
                                <div className={styles.thumbBox}>
                                  {item.bannerUrl ? (
                                    // eslint-disable-next-line @next/next/no-img-element
                                    <img
                                      src={item.bannerUrl}
                                      alt=""
                                      className={styles.thumbImg}
                                    />
                                  ) : (
                                    <span>No img</span>
                                  )}
                                </div>
                                <div className="min-w-0">
                                  <div className={adminStyles.primaryText}>
                                    {displayTitle}
                                  </div>
                                  <div className={adminStyles.secondaryText}>
                                    {item.eventType ??
                                      (item.isEvent ? "event" : "non-event")}{" "}
                                    · {item.imageCount} poster(s) ·{" "}
                                    {item.linkCount} link(s)
                                    {item.editedAt ? " · Edited" : ""}
                                  </div>
                                </div>
                              </div>
                            </td>
                            <td className={adminStyles.secondaryText}>
                              <div className="font-semibold text-[#1f2328]">
                                {item.sourceSite}
                              </div>
                              <div>{formatShortTimestamp(item.createdAt)}</div>
                            </td>
                            <td className={adminStyles.secondaryText}>
                              {item.startAt ? (
                                <>
                                  <div>{formatEventDateFull(item.startAt)}</div>
                                  <div>
                                    {item.endAt
                                      ? formatEventTimeRange(
                                          item.startAt,
                                          item.endAt,
                                        )
                                      : "End time missing"}
                                  </div>
                                </>
                              ) : (
                                <span>No schedule parsed</span>
                              )}
                            </td>
                            <td>
                              {item.reviewStatus === "approved" ? (
                                <span className={styles.readinessReady}>
                                  Approved
                                </span>
                              ) : item.reviewStatus === "rejected" ? (
                                <span className={styles.readinessRejected}>
                                  Disapproved
                                </span>
                              ) : item.readiness.isReady ? (
                                <span className={styles.readinessReady}>
                                  Ready
                                </span>
                              ) : (
                                <span
                                  className={styles.readinessWarn}
                                  title={item.readiness.issues
                                    .map((i) => i.message)
                                    .join(" ")}
                                >
                                  {item.readiness.issues[0]?.code ===
                                  "non_event"
                                    ? "Non-event"
                                    : `${item.readiness.issues.length} issue(s)`}
                                </span>
                              )}
                            </td>
                            <td>
                              <Link
                                href={`/admin/feed-review/${item.id}${querySuffix}`}
                                className={`${adminStyles.button} ${adminStyles.primaryButton}`}
                              >
                                Review
                              </Link>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                <div className={adminStyles.mobileList}>
                  {items.map((item) => (
                    <article key={item.id} className={adminStyles.mobileCard}>
                      <div className={adminStyles.mobileCardTop}>
                        <div className={adminStyles.primaryText}>
                          {item.title || item.rawTitle || item.postUrl}
                        </div>
                        <span
                          className={
                            item.readiness.isReady
                              ? styles.readinessReady
                              : styles.readinessWarn
                          }
                        >
                          {item.reviewStatus === "pending"
                            ? item.readiness.isReady
                              ? "Ready"
                              : `${item.readiness.issues.length} issue(s)`
                            : item.reviewStatus}
                        </span>
                      </div>
                      <div className={adminStyles.secondaryText}>
                        {item.sourceSite} ·{" "}
                        {item.startAt
                          ? formatEventDateFull(item.startAt)
                          : "No schedule"}
                      </div>
                      <Link
                        href={`/admin/feed-review/${item.id}${querySuffix}`}
                        className={`${adminStyles.button} ${adminStyles.primaryButton}`}
                      >
                        Open Split Review
                      </Link>
                    </article>
                  ))}
                </div>

                <div className={adminStyles.pagination}>
                  <span>
                    Page {page} of {totalPages} ({total} items)
                  </span>
                  <div className={adminStyles.paginationActions}>
                    <button
                      type="button"
                      className={adminStyles.button}
                      disabled={page <= 1 || queueLoading}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                    >
                      Previous
                    </button>
                    <button
                      type="button"
                      className={adminStyles.button}
                      disabled={page >= totalPages || queueLoading}
                      onClick={() => setPage((p) => p + 1)}
                    >
                      Next
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        )}

        {subView === "runs" && (
          <div className={`${styles.checkpointGrid} mt-4`}>
            <div className={styles.metaCard}>
              <div className={styles.sectionHeadingRow}>
                <h2 className={styles.sectionHeading}>
                  Daily Fetch Checkpoints (Asia/Ho_Chi_Minh)
                </h2>
              </div>
              <form
                className={styles.checkpointForm}
                onSubmit={(e) => void handleCreateCheckpoint(e)}
              >
                <div className={adminStyles.field}>
                  <label htmlFor="new-checkpoint-time">Add daily time</label>
                  <input
                    id="new-checkpoint-time"
                    type="time"
                    className={adminStyles.input}
                    value={newCheckpointTime}
                    onChange={(e) => setNewCheckpointTime(e.currentTarget.value)}
                    required
                  />
                </div>
                <button
                  type="submit"
                  className={`${adminStyles.button} ${adminStyles.primaryButton}`}
                  disabled={checkpointBusy}
                >
                  Add Checkpoint
                </button>
              </form>

              {checkpoints.length === 0 ? (
                <p className="m-0 text-sm text-[#505965]">
                  No daily checkpoints configured yet.
                </p>
              ) : (
                <div className={styles.checkpointList}>
                  {checkpoints.map((cp) => (
                    <div key={cp.id} className={styles.checkpointChip}>
                      <strong>{cp.fetchTime}</strong>
                      <span
                        className={`${adminStyles.badge} ${
                          cp.isActive
                            ? adminStyles.badgeActive
                            : adminStyles.badgeYou
                        }`}
                      >
                        {cp.isActive ? "Active" : "Paused"}
                      </span>
                      <button
                        type="button"
                        className={styles.miniBtn}
                        disabled={checkpointBusy}
                        onClick={() => void handleToggleCheckpoint(cp)}
                      >
                        {cp.isActive ? "Pause" : "Resume"}
                      </button>
                      <button
                        type="button"
                        className={styles.miniBtn}
                        disabled={checkpointBusy}
                        onClick={() => void handleDeleteCheckpoint(cp)}
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className={adminStyles.tableWrap}>
              <table className={adminStyles.table}>
                <thead>
                  <tr>
                    <th>Started</th>
                    <th>Source / Mode</th>
                    <th>Status</th>
                    <th>Fetched</th>
                    <th>Events</th>
                    <th>Details</th>
                  </tr>
                </thead>
                <tbody>
                  {runs.length === 0 ? (
                    <tr>
                      <td colSpan={6} className={adminStyles.secondaryText}>
                        No feed runs recorded yet.
                      </td>
                    </tr>
                  ) : (
                    runs.map((run) => (
                      <tr key={run.id}>
                        <td className={adminStyles.secondaryText}>
                          {formatShortTimestamp(run.startedAt)}
                        </td>
                        <td>
                          <div className={adminStyles.primaryText}>
                            {run.sourceSite ?? "club"}
                          </div>
                          <div className={adminStyles.secondaryText}>
                            {run.runType}
                          </div>
                        </td>
                        <td>
                          <span
                            className={`${adminStyles.badge} ${getRunStatusTone(
                              run.status,
                            )}`}
                          >
                            {run.status}
                          </span>
                        </td>
                        <td className="tabular-nums">{run.itemsFetched}</td>
                        <td className="tabular-nums">{run.eventsExtracted}</td>
                        <td className={adminStyles.secondaryText}>
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span>
                              {run.errorMessage ??
                                (run.finishedAt
                                  ? `Finished ${formatShortTimestamp(run.finishedAt)}`
                                  : "In progress")}
                            </span>
                            {(run.status === "queued" ||
                              run.status === "running") && (
                              <button
                                type="button"
                                className={styles.miniBtn}
                                disabled={runBusy}
                                onClick={() => void handleCancelRun(run.id)}
                              >
                                Stop
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {subView === "errors" && (
          <div className={`${adminStyles.tableWrap} mt-4`}>
            <table className={adminStyles.table}>
              <thead>
                <tr>
                  <th>Attempted</th>
                  <th>Site</th>
                  <th>URL</th>
                  <th>Error</th>
                </tr>
              </thead>
              <tbody>
                {errors.length === 0 ? (
                  <tr>
                    <td colSpan={4} className={adminStyles.secondaryText}>
                      No fetch errors logged.
                    </td>
                  </tr>
                ) : (
                  errors.map((err) => (
                    <tr key={err.id}>
                      <td className={adminStyles.secondaryText}>
                        {formatShortTimestamp(err.attemptedAt)}
                      </td>
                      <td className={adminStyles.primaryText}>
                        {err.sourceSite}
                      </td>
                      <td className={adminStyles.secondaryText}>{err.url}</td>
                      <td className="text-sm text-[#a5271c]">{err.error}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
