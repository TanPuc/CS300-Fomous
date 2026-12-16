"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { NotificationItemDto } from "@/lib/clubs/types";
import styles from "./TopNavbar.module.css";

function formatRelativeTime(iso: string): string {
  const diffMs = Date.now() - Date.parse(iso);
  if (!Number.isFinite(diffMs) || diffMs < 60_000) return "Just now";
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(iso).toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
  });
}

function getNotificationBadgeLabel(type: NotificationItemDto["type"]): string {
  switch (type) {
    case "event_removed_by_admin":
      return "Moderation";
    case "event_cancelled":
      return "Cancelled";
    case "event_updated":
      return "Updated";
    case "event_published":
      return "New event";
    case "club_approved":
    case "club_reactivated":
      return "Verified";
    case "club_suspended":
    case "club_rejected":
      return "Club notice";
    case "club_member_added":
      return "Roster";
    case "club_announcement":
    default:
      return "Announcement";
  }
}

export default function NotificationBell() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationItemDto[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [markingAll, setMarkingAll] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  const loadNotifications = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/notifications?limit=15", {
        cache: "no-store",
      });
      if (!res.ok) return;
      const body = (await res.json()) as {
        data?: NotificationItemDto[];
        meta?: { unreadCount?: number };
      };
      setItems(body.data ?? []);
      setUnreadCount(body.meta?.unreadCount ?? 0);
    } catch {
      // Keep bell resilient if offline
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/notifications?limit=15", {
      signal: controller.signal,
      cache: "no-store",
    })
      .then((res) => (res.ok ? res.json() : null))
      .then(
        (
          body: {
            data?: NotificationItemDto[];
            meta?: { unreadCount?: number };
          } | null,
        ) => {
          if (controller.signal.aborted || !body) return;
          setItems(body.data ?? []);
          setUnreadCount(body.meta?.unreadCount ?? 0);
        },
      )
      .catch(() => undefined);

    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!open) return;

    const handleMouseDown = (event: MouseEvent) => {
      if (
        wrapRef.current &&
        !wrapRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
      }
    };

    window.addEventListener("mousedown", handleMouseDown);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("mousedown", handleMouseDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  const handleMarkAllRead = async () => {
    if (markingAll || unreadCount === 0) return;
    setMarkingAll(true);
    try {
      const res = await fetch("/api/notifications", { method: "PATCH" });
      if (!res.ok) return;
      const nowIso = new Date().toISOString();
      setItems((prev) =>
        prev.map((item) => ({ ...item, readAt: item.readAt ?? nowIso })),
      );
      setUnreadCount(0);
    } finally {
      setMarkingAll(false);
    }
  };

  const handleItemClick = async (item: NotificationItemDto) => {
    if (!item.readAt) {
      setItems((prev) =>
        prev.map((entry) =>
          entry.id === item.id
            ? { ...entry, readAt: new Date().toISOString() }
            : entry,
        ),
      );
      setUnreadCount((c) => Math.max(0, c - 1));
      fetch(`/api/notifications/${item.id}`, { method: "PATCH" }).catch(
        () => undefined,
      );
    }
    setOpen(false);
    if (item.href) {
      router.push(item.href);
    }
  };

  return (
    <div ref={wrapRef} className={styles.notificationWrap}>
      <button
        className={styles.notification}
        type="button"
        aria-label={
          unreadCount > 0
            ? `Notifications (${unreadCount} unread)`
            : "Notifications"
        }
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => {
          const next = !open;
          setOpen(next);
          if (next) void loadNotifications();
        }}
      >
        <span className={styles.notificationIcon} aria-hidden="true" />
        {unreadCount > 0 && (
          <span className={styles.notificationCountBadge} aria-hidden="true">
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Notifications"
          className={styles.notificationPopover}
        >
          <div className={styles.notificationHeader}>
            <span className={styles.notificationTitle}>Notifications</span>
            {unreadCount > 0 && (
              <button
                type="button"
                className={styles.notificationMarkAll}
                disabled={markingAll}
                onClick={() => void handleMarkAllRead()}
              >
                {markingAll ? "Marking..." : "Mark all read"}
              </button>
            )}
          </div>

          <div className={styles.notificationList}>
            {loading && items.length === 0 ? (
              <p className={styles.notificationEmpty}>Loading notifications…</p>
            ) : items.length === 0 ? (
              <p className={styles.notificationEmpty}>
                You are all caught up. Club announcements and event updates appear
                here.
              </p>
            ) : (
              items.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`${styles.notificationItem} ${
                    !item.readAt ? styles.notificationItemUnread : ""
                  }`}
                  onClick={() => void handleItemClick(item)}
                >
                  <div className={styles.notificationItemMeta}>
                    <span className={styles.notificationCategory}>
                      {getNotificationBadgeLabel(item.type)}
                    </span>
                    <span className={styles.notificationTime}>
                      {formatRelativeTime(item.createdAt)}
                    </span>
                  </div>
                  <div className={styles.notificationItemTitle}>
                    {item.title}
                  </div>
                  <div className={styles.notificationItemBody}>{item.body}</div>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
