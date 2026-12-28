"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import type {
  AdminAuditAction,
  ClubAuditAction,
  EventAuditAction,
  UserRole,
} from "@/database/schema";
import type { Paginated } from "@/database/repositories/types";
import type { ClubAuditLogDto } from "@/lib/clubs/types";
import { ROLE_LABELS } from "@/lib/rbac";
import ClearFiltersButton from "../shared/ClearFiltersButton";
import styles from "./AdminDashboard.module.css";
import EditUserDialog, {
  formatAdminTimestamp,
  type AdminDirectoryUserDto,
} from "./EditUserDialog";
import AdminClubManagement from "./AdminClubManagement";
import AdminEventModeration from "./AdminEventModeration";
import AdminFeedReviewQueue from "./AdminFeedReviewQueue";
import AdminTagManagement from "./AdminTagManagement";

type AdminTab = "users" | "clubs" | "events" | "tags" | "feed-review" | "audit-log";
type AuditKind = "users" | "clubs" | "events";

type AuditLogEntryDto = {
  id: string;
  actorId: string | null;
  targetUserId: string | null;
  action: AdminAuditAction;
  previousRole: UserRole;
  newRole: UserRole;
  previousIsActive: boolean;
  newIsActive: boolean;
  reason: string | null;
  actorNameSnapshot: string;
  actorEmailSnapshot: string;
  targetNameSnapshot: string;
  targetEmailSnapshot: string;
  createdAt: string;
};

type EventAuditLogEntryDto = {
  id: string;
  eventId: string | null;
  clubId: string | null;
  actorRole: UserRole;
  actorNameSnapshot: string;
  actorEmailSnapshot: string;
  eventTitleSnapshot: string;
  action: EventAuditAction;
  reason: string | null;
  metadata: Record<string, unknown> | null;
  createdAt: string;
};

type AdminDashboardProps = {
  currentUserId: string;
};

const ACTION_LABELS: Record<AdminAuditAction, string> = {
  role_changed: "Role changed",
  account_suspended: "Account suspended",
  account_reactivated: "Account reactivated",
  role_and_status_changed: "Role & status changed",
};

const CLUB_AUDIT_LABELS: Record<ClubAuditAction, string> = {
  created: "Created",
  proposed: "Proposed",
  updated: "Updated",
  approved: "Approved",
  rejected: "Rejected",
  suspended: "Suspended",
  reactivated: "Reactivated",
  organizer_assigned: "Organizer assigned",
  organizer_removed: "Organizer removed",
  member_added: "Member added",
  member_removed: "Member removed",
  member_updated: "Member updated",
};

const EVENT_AUDIT_LABELS: Record<EventAuditAction, string> = {
  created: "Created",
  updated: "Updated",
  published: "Published",
  cancelled: "Cancelled",
  soft_deleted: "Removed",
  hard_deleted: "Deleted",
  resources_updated: "Resources updated",
};

const SORT_OPTIONS = [
  { value: "createdAt:desc", label: "Newest joined" },
  { value: "createdAt:asc", label: "Oldest joined" },
  { value: "fullName:asc", label: "Name (A–Z)" },
  { value: "email:asc", label: "Email (A–Z)" },
  { value: "lastLoginAt:desc", label: "Recent login" },
  { value: "role:asc", label: "Role" },
] as const;

function parseTab(raw: string | null): AdminTab {
  if (raw === "clubs") return "clubs";
  if (raw === "events") return "events";
  if (raw === "tags") return "tags";
  if (raw === "feed-review") return "feed-review";
  if (raw === "audit-log") return "audit-log";
  return "users";
}

function parseAuditKind(raw: string | null): AuditKind {
  if (raw === "clubs") return "clubs";
  if (raw === "events") return "events";
  return "users";
}

function parsePage(raw: string | null): number {
  const num = Number(raw);
  return Number.isInteger(num) && num >= 1 ? num : 1;
}

export default function AdminDashboard({ currentUserId }: AdminDashboardProps) {
  const searchParams = useSearchParams();

  const activeTab = parseTab(searchParams.get("tab"));
  const userSearchParam = searchParams.get("search") ?? "";
  const userRoleParam = searchParams.get("role") ?? "all";
  const userStatusParam = searchParams.get("status") ?? "all";
  const userSortByParam = searchParams.get("sortBy") ?? "createdAt";
  const userSortOrderParam = searchParams.get("sortOrder") ?? "desc";
  const userPageParam = parsePage(searchParams.get("page"));

  const auditSearchParam = searchParams.get("auditSearch") ?? "";
  const auditActionParam = searchParams.get("action") ?? "all";
  const auditKindParam = parseAuditKind(searchParams.get("auditKind"));
  const auditPageParam = parsePage(searchParams.get("auditPage"));

  const [userSearchInput, setUserSearchInput] = useState(userSearchParam);
  const [auditSearchInput, setAuditSearchInput] = useState(auditSearchParam);
  const [usersRefreshTick, setUsersRefreshTick] = useState(0);
  const [auditRefreshTick, setAuditRefreshTick] = useState(0);
  const [pendingClubsCount, setPendingClubsCount] = useState(0);
  const [pendingFeedCount, setPendingFeedCount] = useState(0);

  const usersRequestKey = `${userSearchParam}|${userRoleParam}|${userStatusParam}|${userSortByParam}|${userSortOrderParam}|${userPageParam}|${usersRefreshTick}`;
  const auditRequestKey = `${auditKindParam}|${auditSearchParam}|${auditActionParam}|${auditPageParam}|${auditRefreshTick}`;

  const [usersFetch, setUsersFetch] = useState<{
    key: string;
    data: Paginated<AdminDirectoryUserDto> | null;
    error: string | null;
  }>({ key: "", data: null, error: null });

  const [auditFetch, setAuditFetch] = useState<{
    key: string;
    data: Paginated<AuditLogEntryDto> | null;
    clubLogs: Paginated<ClubAuditLogDto> | null;
    eventLogs: Paginated<EventAuditLogEntryDto> | null;
    error: string | null;
  }>({ key: "", data: null, clubLogs: null, eventLogs: null, error: null });

  const usersLoading =
    activeTab === "users" && usersFetch.key !== usersRequestKey;
  const usersData = usersFetch.data;
  const usersError = usersFetch.error;

  const auditLoading =
    activeTab === "audit-log" && auditFetch.key !== auditRequestKey;
  const auditData = auditFetch.data;
  const clubAuditData = auditFetch.clubLogs;
  const eventAuditData = auditFetch.eventLogs;
  const auditError = auditFetch.error;

  const [editingUser, setEditingUser] = useState<AdminDirectoryUserDto | null>(
    null,
  );
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const usersTabRef = useRef<HTMLButtonElement>(null);
  const clubsTabRef = useRef<HTMLButtonElement>(null);
  const eventsTabRef = useRef<HTMLButtonElement>(null);
  const tagsTabRef = useRef<HTMLButtonElement>(null);
  const feedTabRef = useRef<HTMLButtonElement>(null);
  const auditTabRef = useRef<HTMLButtonElement>(null);

  const updateUrlParams = useCallback(
    (updates: Record<string, string | null>) => {
      const { pathname, search, hash } = window.location;
      const next = new URLSearchParams(search);
      for (const [key, value] of Object.entries(updates)) {
        if (value === null || value === "" || value === "all") {
          next.delete(key);
        } else {
          next.set(key, value);
        }
      }
      for (const [key, value, pageKey] of [
        ["search", userSearchInput.trim(), "page"],
        ["auditSearch", auditSearchInput.trim(), "auditPage"],
      ] as const) {
        if (value === (next.get(key) ?? "")) continue;
        if (value) next.set(key, value);
        else next.delete(key);
        next.delete(pageKey);
      }
      const query = next.toString();
      const nextSearch = query ? `?${query}` : "";
      if (nextSearch !== search) {
        window.history.replaceState(null, "", pathname + nextSearch + hash);
      }
    },
    [userSearchInput, auditSearchInput],
  );

  // Debounce user directory search sync to URL.
  useEffect(() => {
    if (userSearchInput.trim() === userSearchParam.trim()) return;
    const handle = window.setTimeout(() => {
      updateUrlParams({});
    }, 180);
    return () => window.clearTimeout(handle);
  }, [userSearchInput, userSearchParam, updateUrlParams]);

  // Debounce audit log search sync to URL.
  useEffect(() => {
    if (auditSearchInput.trim() === auditSearchParam.trim()) return;
    const handle = window.setTimeout(() => {
      updateUrlParams({});
    }, 180);
    return () => window.clearTimeout(handle);
  }, [auditSearchInput, auditSearchParam, updateUrlParams]);

  // Fetch user directory when the User Management tab is active.
  useEffect(() => {
    if (activeTab !== "users") return;
    const controller = new AbortController();

    const query = new URLSearchParams();
    if (userSearchParam) query.set("search", userSearchParam);
    if (userRoleParam !== "all") query.set("role", userRoleParam);
    if (userStatusParam !== "all") query.set("status", userStatusParam);
    if (userSortByParam) query.set("sortBy", userSortByParam);
    if (userSortOrderParam) query.set("sortOrder", userSortOrderParam);
    query.set("page", String(userPageParam));

    fetch(`/api/admin/users?${query.toString()}`, {
      signal: controller.signal,
      cache: "no-store",
    })
      .then(async (response) => {
        const body = await response.json().catch(() => null);
        if (!response.ok) {
          throw new Error(body?.error?.message || "Failed to load users.");
        }
        return body as Paginated<AdminDirectoryUserDto>;
      })
      .then((data) => {
        if (!controller.signal.aborted) {
          setUsersFetch({ key: usersRequestKey, data, error: null });
        }
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") {
          return;
        }
        if (!controller.signal.aborted) {
          setUsersFetch((prev) => ({
            key: usersRequestKey,
            data: prev.data,
            error:
              error instanceof Error ? error.message : "Failed to load users.",
          }));
        }
      });

    return () => controller.abort();
  }, [
    activeTab,
    usersRequestKey,
    userSearchParam,
    userRoleParam,
    userStatusParam,
    userSortByParam,
    userSortOrderParam,
    userPageParam,
  ]);

  // Load pending club and feed review badge counts on initial mount.
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/admin/clubs?status=pending&limit=1", {
      signal: controller.signal,
      cache: "no-store",
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((body) => {
        if (!controller.signal.aborted && body?.meta?.counts) {
          setPendingClubsCount(Number(body.meta.counts.pending ?? 0));
        }
      })
      .catch(() => undefined);

    fetch("/api/admin/feed/items?status=pending&limit=1", {
      signal: controller.signal,
      cache: "no-store",
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((body) => {
        if (!controller.signal.aborted && body?.counts) {
          setPendingFeedCount(Number(body.counts.pending ?? 0));
        }
      })
      .catch(() => undefined);

    return () => controller.abort();
  }, []);

  // Fetch audit logs when the Audit Log tab is active.
  useEffect(() => {
    if (activeTab !== "audit-log") return;
    const controller = new AbortController();

    const query = new URLSearchParams();
    if (auditSearchParam) query.set("search", auditSearchParam);
    if (auditActionParam !== "all") query.set("action", auditActionParam);
    query.set("page", String(auditPageParam));

    const endpoint =
      auditKindParam === "clubs"
        ? "/api/admin/club-audit-logs"
        : auditKindParam === "events"
          ? "/api/admin/event-audit-logs"
          : "/api/admin/audit-logs";

    fetch(`${endpoint}?${query.toString()}`, {
      signal: controller.signal,
      cache: "no-store",
    })
      .then(async (response) => {
        const body = await response.json().catch(() => null);
        if (!response.ok) {
          throw new Error(
            body?.error?.message || "Failed to load audit logs.",
          );
        }
        return body;
      })
      .then((body) => {
        if (controller.signal.aborted) return;
        setAuditFetch((prev) => ({
          key: auditRequestKey,
          data:
            auditKindParam === "users"
              ? (body as Paginated<AuditLogEntryDto>)
              : prev.data,
          clubLogs:
            auditKindParam === "clubs"
              ? (body as Paginated<ClubAuditLogDto>)
              : prev.clubLogs,
          eventLogs:
            auditKindParam === "events"
              ? (body as Paginated<EventAuditLogEntryDto>)
              : prev.eventLogs,
          error: null,
        }));
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") {
          return;
        }
        if (!controller.signal.aborted) {
          setAuditFetch((prev) => ({
            ...prev,
            key: auditRequestKey,
            error:
              error instanceof Error
                ? error.message
                : "Failed to load audit logs.",
          }));
        }
      });

    return () => controller.abort();
  }, [
    activeTab,
    auditKindParam,
    auditRequestKey,
    auditSearchParam,
    auditActionParam,
    auditPageParam,
  ]);

  function handleTabKeyDown(event: React.KeyboardEvent, tab: AdminTab) {
    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
    event.preventDefault();
    const order: AdminTab[] = [
      "users",
      "clubs",
      "events",
      "tags",
      "feed-review",
      "audit-log",
    ];
    const idx = order.indexOf(tab);
    const delta = event.key === "ArrowRight" ? 1 : -1;
    const nextTab = order[(idx + delta + order.length) % order.length];
    updateUrlParams({ tab: nextTab === "users" ? null : nextTab });
    const refMap: Record<AdminTab, React.RefObject<HTMLButtonElement | null>> = {
      users: usersTabRef,
      clubs: clubsTabRef,
      events: eventsTabRef,
      tags: tagsTabRef,
      "feed-review": feedTabRef,
      "audit-log": auditTabRef,
    };
    refMap[nextTab].current?.focus();
  }

  function closeDialog() {
    setEditingUser(null);
  }

  const sortValue = `${userSortByParam}:${userSortOrderParam}`;

  return (
    <main id="main-content" tabIndex={-1} className={styles.main}>
      <div className={styles.header}>
        <div>
          <h1 className={styles.title}>Admin Dashboard</h1>
        </div>
      </div>

      <div className={styles.tabs} role="tablist" aria-label="Admin sections">
        <button
          ref={usersTabRef}
          id="tab-users"
          type="button"
          role="tab"
          aria-selected={activeTab === "users"}
          aria-controls="panel-users"
          className={`${styles.tab} ${activeTab === "users" ? styles.tabActive : ""}`}
          onClick={() => updateUrlParams({ tab: null })}
          onKeyDown={(event) => handleTabKeyDown(event, "users")}
        >
          User Management
        </button>
        <button
          ref={clubsTabRef}
          id="tab-clubs"
          type="button"
          role="tab"
          aria-selected={activeTab === "clubs"}
          aria-controls="panel-clubs"
          className={`${styles.tab} ${activeTab === "clubs" ? styles.tabActive : ""}`}
          onClick={() => updateUrlParams({ tab: "clubs" })}
          onKeyDown={(event) => handleTabKeyDown(event, "clubs")}
        >
          <span>Club Management</span>
          {pendingClubsCount > 0 && (
            <span className={styles.tabBadge} title="Pending club approvals">
              {pendingClubsCount}
            </span>
          )}
        </button>
        <button
          ref={eventsTabRef}
          id="tab-events"
          type="button"
          role="tab"
          aria-selected={activeTab === "events"}
          aria-controls="panel-events"
          className={`${styles.tab} ${activeTab === "events" ? styles.tabActive : ""}`}
          onClick={() => updateUrlParams({ tab: "events" })}
          onKeyDown={(event) => handleTabKeyDown(event, "events")}
        >
          Event Moderation
        </button>
        <button
          ref={tagsTabRef}
          id="tab-tags"
          type="button"
          role="tab"
          aria-selected={activeTab === "tags"}
          aria-controls="panel-tags"
          className={`${styles.tab} ${activeTab === "tags" ? styles.tabActive : ""}`}
          onClick={() => updateUrlParams({ tab: "tags" })}
          onKeyDown={(event) => handleTabKeyDown(event, "tags")}
        >
          Tags
        </button>
        <button
          ref={feedTabRef}
          id="tab-feed-review"
          type="button"
          role="tab"
          aria-selected={activeTab === "feed-review"}
          aria-controls="panel-feed-review"
          className={`${styles.tab} ${activeTab === "feed-review" ? styles.tabActive : ""}`}
          onClick={() => updateUrlParams({ tab: "feed-review" })}
          onKeyDown={(event) => handleTabKeyDown(event, "feed-review")}
        >
          <span>Feed Review</span>
          {pendingFeedCount > 0 && (
            <span className={styles.tabBadge} title="Pending extracted events">
              {pendingFeedCount}
            </span>
          )}
        </button>
        <button
          ref={auditTabRef}
          id="tab-audit-log"
          type="button"
          role="tab"
          aria-selected={activeTab === "audit-log"}
          aria-controls="panel-audit-log"
          className={`${styles.tab} ${activeTab === "audit-log" ? styles.tabActive : ""}`}
          onClick={() => updateUrlParams({ tab: "audit-log" })}
          onKeyDown={(event) => handleTabKeyDown(event, "audit-log")}
        >
          Audit Log
        </button>
      </div>

      {statusMessage && (
        <div role="status" className={styles.statusBanner}>
          <span>{statusMessage}</span>
          <button
            type="button"
            className={styles.button}
            onClick={() => setStatusMessage(null)}
          >
            Dismiss
          </button>
        </div>
      )}

      {activeTab === "clubs" ? (
        <AdminClubManagement
          onStatusNotice={(msg) => setStatusMessage(msg)}
          onCountsChanged={(counts) => setPendingClubsCount(counts.pending)}
        />
      ) : activeTab === "events" ? (
        <AdminEventModeration
          onStatusNotice={(msg) => setStatusMessage(msg)}
        />
      ) : activeTab === "tags" ? (
        <AdminTagManagement
          onStatusNotice={(msg) => setStatusMessage(msg)}
        />
      ) : activeTab === "feed-review" ? (
        <AdminFeedReviewQueue
          onStatusNotice={(msg) => setStatusMessage(msg)}
          onPendingCountChange={(count) => setPendingFeedCount(count)}
        />
      ) : activeTab === "users" ? (
        <section
          id="panel-users"
          role="tabpanel"
          aria-labelledby="tab-users"
          className={styles.card}
        >
          <div className={styles.toolbar}>
            <div className={styles.field}>
              <label htmlFor="admin-user-search">
                Search name, email, or student ID
              </label>
              <input
                id="admin-user-search"
                type="search"
                className={styles.input}
                placeholder="Search name, email, or student ID..."
                value={userSearchInput}
                onChange={(event) => setUserSearchInput(event.currentTarget.value)}
              />
            </div>

            <div className={styles.field}>
              <label htmlFor="admin-user-role">Role</label>
              <select
                id="admin-user-role"
                className={styles.select}
                value={userRoleParam}
                onChange={(event) =>
                  updateUrlParams({
                    role: event.target.value,
                    page: null,
                  })
                }
              >
                <option value="all">All roles</option>
                <option value="student">{ROLE_LABELS.student}</option>
                <option value="club_organizer">
                  {ROLE_LABELS.club_organizer}
                </option>
                <option value="platform_admin">
                  {ROLE_LABELS.platform_admin}
                </option>
              </select>
            </div>

            <div className={styles.field}>
              <label htmlFor="admin-user-status">Status</label>
              <select
                id="admin-user-status"
                className={styles.select}
                value={userStatusParam}
                onChange={(event) =>
                  updateUrlParams({
                    status: event.target.value,
                    page: null,
                  })
                }
              >
                <option value="all">All statuses</option>
                <option value="active">Active</option>
                <option value="suspended">Suspended</option>
              </select>
            </div>

            <div className={styles.field}>
              <label htmlFor="admin-user-sort">Sort by</label>
              <select
                id="admin-user-sort"
                className={styles.select}
                value={sortValue}
                onChange={(event) => {
                  const [sortBy, sortOrder] = event.target.value.split(":");
                  updateUrlParams({
                    sortBy: sortBy === "createdAt" ? null : sortBy,
                    sortOrder: sortOrder === "desc" ? null : sortOrder,
                    page: null,
                  });
                }}
              >
                {SORT_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {usersError && (
            <div role="alert" className={`${styles.errorBanner} mt-4`}>
              <span>{usersError}</span>
              <button
                type="button"
                className={styles.button}
                onClick={() => setUsersRefreshTick((tick) => tick + 1)}
              >
                Retry
              </button>
            </div>
          )}

          {usersLoading && !usersData ? (
            <p role="status" className="py-8 text-center text-sm text-[#505965]">
              Loading user directory…
            </p>
          ) : usersData && usersData.items.length === 0 ? (
            <div className={styles.emptyState}>
              <p className="m-0 font-semibold text-[#1f2328]">
                No matching user accounts
              </p>
              <p className="m-0 text-sm">
                Try adjusting your search keywords or filters.
              </p>
              <ClearFiltersButton
                onClick={() => {
                  setUserSearchInput("");
                  updateUrlParams({
                    search: null,
                    role: null,
                    status: null,
                    sortBy: null,
                    sortOrder: null,
                    page: null,
                  });
                }}
              />
            </div>
          ) : (
            usersData && (
              <>
                <div className={`${styles.tableWrap} mt-4`}>
                  <table className={styles.table}>
                    <thead>
                      <tr>
                        <th>User</th>
                        <th>Student ID &amp; Faculty</th>
                        <th>Role</th>
                        <th>Status</th>
                        <th>Last Login</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {usersData.items.map((account) => {
                        const isSelf = account.id === currentUserId;
                        return (
                          <tr key={account.id}>
                            <td>
                              <div className={styles.primaryText}>
                                {account.fullName}
                                {isSelf && (
                                  <span
                                    className={`${styles.badge} ${styles.badgeYou}`}
                                  >
                                    You
                                  </span>
                                )}
                              </div>
                              <div className={styles.secondaryText}>
                                {account.email}
                              </div>
                            </td>
                            <td>
                              <div className={styles.primaryText}>
                                {account.studentId || "—"}
                              </div>
                              <div className={styles.secondaryText}>
                                {account.faculty || "No faculty set"}
                              </div>
                            </td>
                            <td>
                              <span
                                className={`${styles.badge} ${styles.badgeRole}`}
                              >
                                {ROLE_LABELS[account.role]}
                              </span>
                            </td>
                            <td>
                              <span
                                className={`${styles.badge} ${
                                  account.isActive
                                    ? styles.badgeActive
                                    : styles.badgeSuspended
                                }`}
                              >
                                {account.isActive ? "Active" : "Suspended"}
                              </span>
                            </td>
                            <td className={styles.secondaryText}>
                              {formatAdminTimestamp(account.lastLoginAt)}
                            </td>
                            <td>
                              <button
                                type="button"
                                className={styles.button}
                                aria-label={`Edit User ${account.fullName}`}
                                onClick={() => setEditingUser(account)}
                              >
                                Edit User
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                <div className={`${styles.mobileList} mt-4`}>
                  {usersData.items.map((account) => {
                    const isSelf = account.id === currentUserId;
                    return (
                      <article key={account.id} className={styles.mobileCard}>
                        <div className={styles.mobileCardTop}>
                          <div>
                            <div className={styles.primaryText}>
                              {account.fullName}
                              {isSelf && (
                                <span
                                  className={`${styles.badge} ${styles.badgeYou}`}
                                >
                                  You
                                </span>
                              )}
                            </div>
                            <div className={styles.secondaryText}>
                              {account.email}
                            </div>
                          </div>
                          <button
                            type="button"
                            className={styles.button}
                            aria-label={`Edit User ${account.fullName}`}
                            onClick={() => setEditingUser(account)}
                          >
                            Edit User
                          </button>
                        </div>

                        <div className={styles.mobileBadges}>
                          <span
                            className={`${styles.badge} ${styles.badgeRole}`}
                          >
                            {ROLE_LABELS[account.role]}
                          </span>
                          <span
                            className={`${styles.badge} ${
                              account.isActive
                                ? styles.badgeActive
                                : styles.badgeSuspended
                            }`}
                          >
                            {account.isActive ? "Active" : "Suspended"}
                          </span>
                        </div>

                        <div className={styles.secondaryText}>
                          Student ID: {account.studentId || "—"} · Faculty:{" "}
                          {account.faculty || "—"}
                        </div>
                        <div className={styles.secondaryText}>
                          Last login:{" "}
                          {formatAdminTimestamp(account.lastLoginAt)}
                        </div>
                      </article>
                    );
                  })}
                </div>

                <div className={styles.pagination}>
                  <span>
                    Page {usersData.page} of{" "}
                    {Math.max(usersData.totalPages, 1)}
                  </span>
                  <div className={styles.paginationActions}>
                    <button
                      type="button"
                      className={styles.button}
                      disabled={usersData.page <= 1 || usersLoading}
                      onClick={() =>
                        updateUrlParams({
                          page:
                            usersData.page - 1 <= 1
                              ? null
                              : String(usersData.page - 1),
                        })
                      }
                    >
                      Previous
                    </button>
                    <button
                      type="button"
                      className={styles.button}
                      disabled={
                        usersData.page >= usersData.totalPages || usersLoading
                      }
                      onClick={() =>
                        updateUrlParams({
                          page: String(usersData.page + 1),
                        })
                      }
                    >
                      Next
                    </button>
                  </div>
                </div>
              </>
            )
          )}
        </section>
      ) : (
        <section
          id="panel-audit-log"
          role="tabpanel"
          aria-labelledby="tab-audit-log"
          className={styles.card}
        >
          <div className="flex flex-wrap gap-2 border-b border-[#e6e8ec] pb-3 mb-4">
            {(
              [
                ["users", "User Access"],
                ["clubs", "Club Governance"],
                ["events", "Event Moderation"],
              ] as const
            ).map(([kind, label]) => (
              <button
                key={kind}
                type="button"
                className={`${styles.button} ${
                  auditKindParam === kind ? styles.primaryButton : ""
                }`}
                onClick={() =>
                  updateUrlParams({
                    auditKind: kind === "users" ? null : kind,
                    action: null,
                    auditPage: null,
                  })
                }
              >
                {label}
              </button>
            ))}
          </div>

          <div className={styles.auditToolbar}>
            <div className={styles.field}>
              <label htmlFor="admin-audit-search">
                {auditKindParam === "clubs"
                  ? "Search club, actor, target, or reason"
                  : auditKindParam === "events"
                    ? "Search event title, actor, or reason"
                    : "Search actor, target, or reason"}
              </label>
              <input
                id="admin-audit-search"
                type="search"
                className={styles.input}
                placeholder={
                  auditKindParam === "clubs"
                    ? "Search club, actor, target, or reason..."
                    : auditKindParam === "events"
                      ? "Search event title, actor, or reason..."
                      : "Search actor, target, or reason..."
                }
                value={auditSearchInput}
                onChange={(event) => setAuditSearchInput(event.currentTarget.value)}
              />
            </div>

            <div className={styles.field}>
              <label htmlFor="admin-audit-action">Action</label>
              <select
                id="admin-audit-action"
                className={styles.select}
                value={auditActionParam}
                onChange={(event) =>
                  updateUrlParams({
                    action: event.target.value,
                    auditPage: null,
                  })
                }
              >
                <option value="all">All actions</option>
                {auditKindParam === "users" &&
                  (Object.keys(ACTION_LABELS) as AdminAuditAction[]).map(
                    (key) => (
                      <option key={key} value={key}>
                        {ACTION_LABELS[key]}
                      </option>
                    ),
                  )}
                {auditKindParam === "clubs" &&
                  (Object.keys(CLUB_AUDIT_LABELS) as ClubAuditAction[]).map(
                    (key) => (
                      <option key={key} value={key}>
                        {CLUB_AUDIT_LABELS[key]}
                      </option>
                    ),
                  )}
                {auditKindParam === "events" &&
                  (Object.keys(EVENT_AUDIT_LABELS) as EventAuditAction[]).map(
                    (key) => (
                      <option key={key} value={key}>
                        {EVENT_AUDIT_LABELS[key]}
                      </option>
                    ),
                  )}
              </select>
            </div>
          </div>

          {auditError && (
            <div role="alert" className={`${styles.errorBanner} mt-4`}>
              <span>{auditError}</span>
              <button
                type="button"
                className={styles.button}
                onClick={() => setAuditRefreshTick((tick) => tick + 1)}
              >
                Retry
              </button>
            </div>
          )}

          {auditKindParam === "clubs" ? (
            auditLoading && !clubAuditData ? (
              <p role="status" className="py-8 text-center text-sm text-[#505965]">
                Loading club governance logs…
              </p>
            ) : clubAuditData && clubAuditData.items.length === 0 ? (
              <div className={styles.emptyState}>
                <p className="m-0 font-semibold text-[#1f2328]">
                  No club governance entries found
                </p>
                <p className="m-0 text-sm">
                  Club approvals, rejections, suspensions, and roster changes
                  appear here.
                </p>
              </div>
            ) : (
              clubAuditData && (
                <>
                  <div className={`${styles.tableWrap} mt-4`}>
                    <table className={styles.table}>
                      <thead>
                        <tr>
                          <th>When</th>
                          <th>Club</th>
                          <th>Actor</th>
                          <th>Action &amp; Target</th>
                          <th>Reason</th>
                        </tr>
                      </thead>
                      <tbody>
                        {clubAuditData.items.map((entry) => (
                          <tr key={entry.id}>
                            <td className={styles.secondaryText}>
                              {formatAdminTimestamp(entry.createdAt)}
                            </td>
                            <td className={styles.primaryText}>
                              {entry.clubNameSnapshot}
                            </td>
                            <td>
                              <div className={styles.primaryText}>
                                {entry.actorNameSnapshot}
                              </div>
                              <div className={styles.secondaryText}>
                                {entry.actorEmailSnapshot}
                              </div>
                            </td>
                            <td>
                              <span
                                className={`${styles.badge} ${
                                  entry.action === "suspended" ||
                                  entry.action === "rejected"
                                    ? styles.badgeSuspended
                                    : entry.action === "approved" ||
                                        entry.action === "reactivated"
                                      ? styles.badgeActive
                                      : styles.badgeRole
                                }`}
                              >
                                {CLUB_AUDIT_LABELS[entry.action]}
                              </span>
                              {entry.targetNameSnapshot && (
                                <div className={styles.secondaryText}>
                                  {entry.targetNameSnapshot} (
                                  {entry.targetEmailSnapshot})
                                </div>
                              )}
                            </td>
                            <td className={styles.secondaryText}>
                              {entry.reason || "—"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div className={styles.pagination}>
                    <span>
                      Page {clubAuditData.page} of{" "}
                      {Math.max(clubAuditData.totalPages, 1)}
                    </span>
                    <div className={styles.paginationActions}>
                      <button
                        type="button"
                        className={styles.button}
                        disabled={clubAuditData.page <= 1 || auditLoading}
                        onClick={() =>
                          updateUrlParams({
                            auditPage:
                              clubAuditData.page - 1 <= 1
                                ? null
                                : String(clubAuditData.page - 1),
                          })
                        }
                      >
                        Previous
                      </button>
                      <button
                        type="button"
                        className={styles.button}
                        disabled={
                          clubAuditData.page >= clubAuditData.totalPages ||
                          auditLoading
                        }
                        onClick={() =>
                          updateUrlParams({
                            auditPage: String(clubAuditData.page + 1),
                          })
                        }
                      >
                        Next
                      </button>
                    </div>
                  </div>
                </>
              )
            )
          ) : auditKindParam === "events" ? (
            auditLoading && !eventAuditData ? (
              <p role="status" className="py-8 text-center text-sm text-[#505965]">
                Loading event moderation logs…
              </p>
            ) : eventAuditData && eventAuditData.items.length === 0 ? (
              <div className={styles.emptyState}>
                <p className="m-0 font-semibold text-[#1f2328]">
                  No event audit entries found
                </p>
                <p className="m-0 text-sm">
                  Event publications, cancellations, and UC16 admin removals
                  appear here.
                </p>
              </div>
            ) : (
              eventAuditData && (
                <>
                  <div className={`${styles.tableWrap} mt-4`}>
                    <table className={styles.table}>
                      <thead>
                        <tr>
                          <th>When</th>
                          <th>Event</th>
                          <th>Actor</th>
                          <th>Action</th>
                          <th>Reason &amp; Delivery</th>
                        </tr>
                      </thead>
                      <tbody>
                        {eventAuditData.items.map((entry) => {
                          const delivery = entry.metadata?.emailDelivery as
                            | { recipientCount?: number }
                            | undefined;
                          return (
                            <tr key={entry.id}>
                              <td className={styles.secondaryText}>
                                {formatAdminTimestamp(entry.createdAt)}
                              </td>
                              <td className={styles.primaryText}>
                                {entry.eventTitleSnapshot}
                              </td>
                              <td>
                                <div className={styles.primaryText}>
                                  {entry.actorNameSnapshot}
                                </div>
                                <div className={styles.secondaryText}>
                                  {entry.actorEmailSnapshot} (
                                  {ROLE_LABELS[entry.actorRole]})
                                </div>
                              </td>
                              <td>
                                <span
                                  className={`${styles.badge} ${
                                    entry.action === "cancelled" ||
                                    entry.action === "soft_deleted" ||
                                    entry.action === "hard_deleted"
                                      ? styles.badgeSuspended
                                      : entry.action === "published"
                                        ? styles.badgeActive
                                        : styles.badgeRole
                                  }`}
                                >
                                  {EVENT_AUDIT_LABELS[entry.action]}
                                </span>
                              </td>
                              <td className={styles.secondaryText}>
                                <div>{entry.reason || "—"}</div>
                                {delivery?.recipientCount ? (
                                  <div className="mt-1 text-xs font-semibold text-[#003f88]">
                                    Emailed {delivery.recipientCount} organizer
                                    contact(s)
                                  </div>
                                ) : null}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  <div className={styles.pagination}>
                    <span>
                      Page {eventAuditData.page} of{" "}
                      {Math.max(eventAuditData.totalPages, 1)}
                    </span>
                    <div className={styles.paginationActions}>
                      <button
                        type="button"
                        className={styles.button}
                        disabled={eventAuditData.page <= 1 || auditLoading}
                        onClick={() =>
                          updateUrlParams({
                            auditPage:
                              eventAuditData.page - 1 <= 1
                                ? null
                                : String(eventAuditData.page - 1),
                          })
                        }
                      >
                        Previous
                      </button>
                      <button
                        type="button"
                        className={styles.button}
                        disabled={
                          eventAuditData.page >= eventAuditData.totalPages ||
                          auditLoading
                        }
                        onClick={() =>
                          updateUrlParams({
                            auditPage: String(eventAuditData.page + 1),
                          })
                        }
                      >
                        Next
                      </button>
                    </div>
                  </div>
                </>
              )
            )
          ) : auditLoading && !auditData ? (
            <p role="status" className="py-8 text-center text-sm text-[#505965]">
              Loading audit log…
            </p>
          ) : auditData && auditData.items.length === 0 ? (
            <div className={styles.emptyState}>
              <p className="m-0 font-semibold text-[#1f2328]">
                No audit entries found
              </p>
              <p className="m-0 text-sm">
                Authorization changes recorded by administrators appear here.
              </p>
              {(auditSearchParam || auditActionParam !== "all") && (
                <ClearFiltersButton
                  onClick={() => {
                    setAuditSearchInput("");
                    updateUrlParams({
                      auditSearch: null,
                      action: null,
                      auditPage: null,
                    });
                  }}
                />
              )}
            </div>
          ) : (
            auditData && (
              <>
                <div className={`${styles.tableWrap} mt-4`}>
                  <table className={styles.table}>
                    <thead>
                      <tr>
                        <th>When</th>
                        <th>Actor</th>
                        <th>Target</th>
                        <th>Change</th>
                        <th>Reason</th>
                      </tr>
                    </thead>
                    <tbody>
                      {auditData.items.map((entry) => {
                        const roleChanged = entry.previousRole !== entry.newRole;
                        const statusChanged =
                          entry.previousIsActive !== entry.newIsActive;
                        return (
                          <tr key={entry.id}>
                            <td className={styles.secondaryText}>
                              {formatAdminTimestamp(entry.createdAt)}
                            </td>
                            <td>
                              <div className={styles.primaryText}>
                                {entry.actorNameSnapshot}
                              </div>
                              <div className={styles.secondaryText}>
                                {entry.actorEmailSnapshot}
                              </div>
                            </td>
                            <td>
                              <div className={styles.primaryText}>
                                {entry.targetNameSnapshot}
                              </div>
                              <div className={styles.secondaryText}>
                                {entry.targetEmailSnapshot}
                              </div>
                            </td>
                            <td>
                              <span
                                className={`${styles.badge} ${
                                  entry.action === "account_suspended"
                                    ? styles.badgeSuspended
                                    : entry.action === "account_reactivated"
                                      ? styles.badgeActive
                                      : entry.action === "role_and_status_changed"
                                        ? styles.badgeWarning
                                        : styles.badgeRole
                                }`}
                              >
                                {ACTION_LABELS[entry.action]}
                              </span>
                              {roleChanged && (
                                <div className={styles.secondaryText}>
                                  Role: {ROLE_LABELS[entry.previousRole]} →{" "}
                                  {ROLE_LABELS[entry.newRole]}
                                </div>
                              )}
                              {statusChanged && (
                                <div className={styles.secondaryText}>
                                  Status:{" "}
                                  {entry.previousIsActive
                                    ? "Active"
                                    : "Suspended"}{" "}
                                  →{" "}
                                  {entry.newIsActive ? "Active" : "Suspended"}
                                </div>
                              )}
                            </td>
                            <td className={styles.secondaryText}>
                              {entry.reason || "—"}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                <div className={`${styles.mobileList} mt-4`}>
                  {auditData.items.map((entry) => {
                    const roleChanged = entry.previousRole !== entry.newRole;
                    const statusChanged =
                      entry.previousIsActive !== entry.newIsActive;
                    return (
                      <article key={entry.id} className={styles.mobileCard}>
                        <div className={styles.mobileCardTop}>
                          <span
                            className={`${styles.badge} ${
                              entry.action === "account_suspended"
                                ? styles.badgeSuspended
                                : entry.action === "account_reactivated"
                                  ? styles.badgeActive
                                  : entry.action === "role_and_status_changed"
                                    ? styles.badgeWarning
                                    : styles.badgeRole
                            }`}
                          >
                            {ACTION_LABELS[entry.action]}
                          </span>
                          <span className={styles.secondaryText}>
                            {formatAdminTimestamp(entry.createdAt)}
                          </span>
                        </div>
                        <div className={styles.secondaryText}>
                          <strong className="text-[#1f2328]">Actor:</strong>{" "}
                          {entry.actorNameSnapshot} ({entry.actorEmailSnapshot})
                        </div>
                        <div className={styles.secondaryText}>
                          <strong className="text-[#1f2328]">Target:</strong>{" "}
                          {entry.targetNameSnapshot} (
                          {entry.targetEmailSnapshot})
                        </div>
                        {roleChanged && (
                          <div className={styles.secondaryText}>
                            Role: {ROLE_LABELS[entry.previousRole]} →{" "}
                            {ROLE_LABELS[entry.newRole]}
                          </div>
                        )}
                        {statusChanged && (
                          <div className={styles.secondaryText}>
                            Status:{" "}
                            {entry.previousIsActive ? "Active" : "Suspended"} →{" "}
                            {entry.newIsActive ? "Active" : "Suspended"}
                          </div>
                        )}
                        <div className={styles.secondaryText}>
                          Reason: {entry.reason || "—"}
                        </div>
                      </article>
                    );
                  })}
                </div>

                <div className={styles.pagination}>
                  <span>
                    Page {auditData.page} of{" "}
                    {Math.max(auditData.totalPages, 1)}
                  </span>
                  <div className={styles.paginationActions}>
                    <button
                      type="button"
                      className={styles.button}
                      disabled={auditData.page <= 1 || auditLoading}
                      onClick={() =>
                        updateUrlParams({
                          auditPage:
                            auditData.page - 1 <= 1
                              ? null
                              : String(auditData.page - 1),
                        })
                      }
                    >
                      Previous
                    </button>
                    <button
                      type="button"
                      className={styles.button}
                      disabled={
                        auditData.page >= auditData.totalPages || auditLoading
                      }
                      onClick={() =>
                        updateUrlParams({
                          auditPage: String(auditData.page + 1),
                        })
                      }
                    >
                      Next
                    </button>
                  </div>
                </div>
              </>
            )
          )}
        </section>
      )}

      {editingUser && (
        <EditUserDialog
          key={editingUser.id}
          user={editingUser}
          currentUserId={currentUserId}
          onClose={closeDialog}
          onSaved={({ message }) => {
            setStatusMessage(message);
            closeDialog();
            setUsersRefreshTick((tick) => tick + 1);
            setAuditRefreshTick((tick) => tick + 1);
          }}
        />
      )}
    </main>
  );
}
