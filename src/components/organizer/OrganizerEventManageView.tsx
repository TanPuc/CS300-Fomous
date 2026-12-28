"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { EventResourceType } from "@/database/schema";
import { formatDrlBadgeText } from "@/lib/events/drl";
import {
  formatEventDateFull,
  formatEventDateTimeFull,
  formatEventTimeRange,
  formatLocationSummary,
  getLifecycleLabel,
  getLifecycleTone,
} from "@/lib/events/format";
import type {
  EventRegistrantDto,
  EventResourceDto,
  EventTagDto,
  ManagedClubOption,
  OrganizerEventDetailDto,
} from "@/lib/events/types";
import {
  validateEventResourceInput,
  validateMediaFileMeta,
  type MediaUploadPurpose,
} from "@/lib/events/validation";
import { StatusBadge } from "../shared/StatusBadge";
import {
  CancelEventDialog,
  DeleteEventDialog,
  PublishConfirmDialog,
} from "./EventConfirmDialogs";
import EventFormWorkspace from "./EventFormWorkspace";
import styles from "./Organizer.module.css";

interface OrganizerEventManageViewProps {
  initialEvent: OrganizerEventDetailDto;
  clubs: ManagedClubOption[];
  tags: EventTagDto[];
  isAdmin?: boolean;
  initialView?: "manage" | "edit";
  initialNotice?: string | null;
}

const RESOURCE_TYPE_LABELS: Record<EventResourceType, string> = {
  slides: "Slides",
  photos: "Photo / Gallery",
  video: "Video",
  recap: "Recap",
  link: "Link",
  other: "Other",
};

export default function OrganizerEventManageView({
  initialEvent,
  clubs,
  tags,
  isAdmin = false,
  initialView = "manage",
  initialNotice = null,
}: OrganizerEventManageViewProps) {
  const router = useRouter();
  const [event, setEvent] = useState<OrganizerEventDetailDto>(initialEvent);
  const [viewMode, setViewMode] = useState<"manage" | "edit">(initialView);
  const [statusMessage, setStatusMessage] = useState<string | null>(
    initialNotice,
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Registrants state
  const [registrantSearch, setRegistrantSearch] = useState("");
  const [registrantPage, setRegistrantPage] = useState(1);
  const [registrants, setRegistrants] = useState<EventRegistrantDto[]>([]);
  const [registrantTotal, setRegistrantTotal] = useState(0);
  const [registrantTotalPages, setRegistrantTotalPages] = useState(1);
  const [registrantsLoading, setRegistrantsLoading] = useState(true);

  // Resources / Recap manager state
  const [resources, setResources] = useState<EventResourceDto[]>(
    initialEvent.resources,
  );
  const [resType, setResType] = useState<EventResourceType>("slides");
  const [resTitle, setResTitle] = useState("");
  const [resUrl, setResUrl] = useState("");
  const [resDesc, setResDesc] = useState("");
  const [resSubmitting, setResSubmitting] = useState(false);
  const [resUploading, setResUploading] = useState(false);
  const [resError, setResError] = useState<string | null>(null);
  const [editingResId, setEditingResId] = useState<string | null>(null);
  const [editResType, setEditResType] = useState<EventResourceType>("link");
  const [editResTitle, setEditResTitle] = useState("");
  const [editResUrl, setEditResUrl] = useState("");
  const [editResDesc, setEditResDesc] = useState("");
  const [editResSaving, setEditResSaving] = useState(false);
  const resourceFileRef = useRef<HTMLInputElement>(null);

  // Action dialogs
  const [isPublishOpen, setIsPublishOpen] = useState(false);
  const [isCancelOpen, setIsCancelOpen] = useState(false);
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [dialogBusy, setDialogBusy] = useState(false);
  const [dialogError, setDialogError] = useState<string | null>(null);

  const loadRegistrants = useCallback(async () => {
    setRegistrantsLoading(true);
    try {
      const q = new URLSearchParams();
      if (registrantSearch.trim()) q.set("search", registrantSearch.trim());
      q.set("page", String(registrantPage));
      q.set("limit", "10");

      const res = await fetch(
        `/api/organizer/events/${event.id}/registrants?${q.toString()}`,
        { cache: "no-store" },
      );
      const body = await res.json().catch(() => null);
      if (res.ok && body) {
        setRegistrants(body.data ?? []);
        setRegistrantTotal(body.meta?.total ?? 0);
        setRegistrantTotalPages(body.meta?.totalPages ?? 1);
      }
    } finally {
      setRegistrantsLoading(false);
    }
  }, [event.id, registrantPage, registrantSearch]);

  useEffect(() => {
    if (viewMode !== "manage") return;
    const handle = window.setTimeout(() => {
      void loadRegistrants();
    }, 150);
    return () => window.clearTimeout(handle);
  }, [loadRegistrants, viewMode]);

  const handleUploadResourceFile = async (file: File) => {
    setResError(null);
    const purpose: MediaUploadPurpose =
      resType === "photos" ? "event_photo" : "event_slide";
    const check = validateMediaFileMeta({
      purpose,
      mimeType: file.type,
      sizeBytes: file.size,
    });
    if (!check.valid) {
      setResError(check.message);
      return;
    }

    setResUploading(true);
    try {
      const fd = new FormData();
      fd.set("purpose", purpose);
      fd.set("eventId", event.id);
      fd.set("file", file);

      const res = await fetch("/api/media/upload", { method: "POST", body: fd });
      const body = await res.json().catch(() => null);
      if (!res.ok || !body?.data?.url) {
        setResError(body?.error?.message || "Failed to upload file.");
        return;
      }
      setResUrl(body.data.url);
      if (!resTitle.trim()) {
        setResTitle(file.name.replace(/\.[^.]+$/, ""));
      }
    } catch {
      setResError("Network error while uploading file.");
    } finally {
      setResUploading(false);
    }
  };

  const handleAddResource = async (e: React.FormEvent) => {
    e.preventDefault();
    setResError(null);

    const check = validateEventResourceInput({
      resourceType: resType,
      title: resTitle,
      url: resUrl,
      description: resDesc,
    });
    if (!check.valid) {
      setResError(Object.values(check.errors)[0] ?? "Invalid resource.");
      return;
    }

    setResSubmitting(true);
    try {
      const res = await fetch(`/api/organizer/events/${event.id}/resources`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(check.normalized),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok || !body?.data) {
        setResError(body?.error?.message || "Could not add resource.");
        return;
      }
      setResources((prev) => [...prev, body.data as EventResourceDto]);
      setResTitle("");
      setResUrl("");
      setResDesc("");
      setStatusMessage("Resource saved.");
    } catch {
      setResError("Network error while adding resource.");
    } finally {
      setResSubmitting(false);
    }
  };

  const startEditResource = (res: EventResourceDto) => {
    setResError(null);
    setEditingResId(res.id);
    setEditResType(res.resourceType);
    setEditResTitle(res.title);
    setEditResUrl(res.url);
    setEditResDesc(res.description ?? "");
  };

  const handleUpdateResource = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingResId) return;
    setResError(null);

    const check = validateEventResourceInput({
      resourceType: editResType,
      title: editResTitle,
      url: editResUrl,
      description: editResDesc,
    });
    if (!check.valid) {
      setResError(Object.values(check.errors)[0] ?? "Invalid resource.");
      return;
    }

    setEditResSaving(true);
    try {
      const res = await fetch(
        `/api/organizer/events/${event.id}/resources/${editingResId}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(check.normalized),
        },
      );
      const body = await res.json().catch(() => null);
      if (!res.ok || !body?.data) {
        setResError(body?.error?.message || "Could not update resource.");
        return;
      }
      setResources((prev) =>
        prev.map((item) =>
          item.id === editingResId ? (body.data as EventResourceDto) : item,
        ),
      );
      setEditingResId(null);
      setStatusMessage("Resource updated.");
    } catch {
      setResError("Network error while updating resource.");
    } finally {
      setEditResSaving(false);
    }
  };

  const handleRemoveResource = async (resourceId: string) => {
    setResError(null);
    const res = await fetch(
      `/api/organizer/events/${event.id}/resources/${resourceId}`,
      { method: "DELETE" },
    );
    if (res.ok) {
      setResources((prev) => prev.filter((r) => r.id !== resourceId));
      setStatusMessage("Resource removed.");
    } else {
      const body = await res.json().catch(() => null);
      setResError(body?.error?.message || "Unable to remove resource.");
    }
  };

  const handlePublish = async () => {
    setDialogBusy(true);
    setErrorMessage(null);
    try {
      const res = await fetch(`/api/organizer/events/${event.id}/publish`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ expectedUpdatedAt: event.updatedAt }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        setErrorMessage(
          body?.error?.message ||
            "Cannot publish yet. Edit the event to complete required fields.",
        );
        setIsPublishOpen(false);
        return;
      }
      setEvent(body.data as OrganizerEventDetailDto);
      setIsPublishOpen(false);
      setStatusMessage("Event published to the student feed.");
    } finally {
      setDialogBusy(false);
    }
  };

  const handleCancelEvent = async (reason: string) => {
    setDialogBusy(true);
    setDialogError(null);
    try {
      const res = await fetch(`/api/organizer/events/${event.id}/cancel`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        setDialogError(body?.error?.message || "Unable to cancel event.");
        return;
      }
      setEvent(body.data as OrganizerEventDetailDto);
      setIsCancelOpen(false);
      setStatusMessage("Event cancelled and synced calendars updated.");
    } finally {
      setDialogBusy(false);
    }
  };

  const handleDeleteEvent = async (reason: string) => {
    setDialogBusy(true);
    setDialogError(null);
    try {
      const res = await fetch(`/api/organizer/events/${event.id}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        setDialogError(body?.error?.message || "Unable to delete event.");
        return;
      }
      setIsDeleteOpen(false);
      router.push("/organizer?notice=" + encodeURIComponent("Event deleted."));
      router.refresh();
    } finally {
      setDialogBusy(false);
    }
  };

  if (viewMode === "edit") {
    return (
      <EventFormWorkspace
        mode="edit"
        clubs={clubs}
        tags={tags}
        isAdmin={isAdmin}
        initialEvent={event}
        backHref={`/organizer/events/${event.id}`}
        backLabel="← Back to event overview"
        onSaved={(updated, message) => {
          setEvent(updated);
          setResources(updated.resources);
          setStatusMessage(message);
          setViewMode("manage");
        }}
        onCancelEdit={() => setViewMode("manage")}
      />
    );
  }

  const pubTone =
    event.publicationStatus === "cancelled"
      ? "cancelled"
      : event.publicationStatus === "draft"
        ? "draft"
        : getLifecycleTone(event.lifecycle);
  const pubLabel =
    event.publicationStatus === "cancelled"
      ? "Cancelled"
      : event.publicationStatus === "draft"
        ? "Draft"
        : getLifecycleLabel(event.lifecycle);

  return (
    <div className="grid gap-5">
      <Link className={styles.backLink} href="/organizer">
        ← Back to dashboard
      </Link>

      {statusMessage && (
        <div role="status" className={styles.statusBanner}>
          <span>{statusMessage}</span>
          <button
            type="button"
            className={`${styles.button} ${styles.smallButton}`}
            onClick={() => setStatusMessage(null)}
          >
            Dismiss
          </button>
        </div>
      )}

      {errorMessage && (
        <div role="alert" className={styles.errorBanner}>
          <span>{errorMessage}</span>
          <button
            type="button"
            className={`${styles.button} ${styles.smallButton}`}
            onClick={() => setErrorMessage(null)}
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Header overview card */}
      <section className={styles.card}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex flex-wrap items-start gap-4 min-w-0 flex-1">
            {event.bannerUrl && (
              <div className="h-24 w-44 shrink-0 overflow-hidden rounded-lg bg-slate-100">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={event.bannerUrl}
                  alt=""
                  className="h-full w-full object-cover"
                />
              </div>
            )}

            <div className="grid gap-2 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge tone={pubTone} shape="label">
                  {pubLabel}
                </StatusBadge>
                <StatusBadge>{event.format}</StatusBadge>
                {event.tags
                  .filter((t) => t.slug !== "drl")
                  .map((tag) => (
                    <StatusBadge key={tag.id}>{tag.name}</StatusBadge>
                  ))}
                {event.hasDrl && (
                  <span className="rounded-full bg-[#b45309] px-2.5 py-0.5 text-xs font-bold text-white">
                    {formatDrlBadgeText(event.drlCategory, event.drlPoints)}
                  </span>
                )}
              </div>

              <h1 className={styles.title}>{event.title}</h1>

              <p className="m-0 text-sm text-[#505965]">
                {event.club?.name ?? "HCMUS Campus"} ·{" "}
                {formatEventDateFull(event.startAt)} ·{" "}
                {formatEventTimeRange(event.startAt, event.endAt)} (GMT+7) ·{" "}
                {formatLocationSummary(event)}
              </p>

              {event.publicationStatus === "cancelled" && event.deletionReason && (
                <p className="m-0 text-xs font-semibold text-[#a5271c]">
                  Cancellation note: {event.deletionReason}
                </p>
              )}
            </div>
          </div>

          <div className={styles.headerActions}>
            {(event.publicationStatus === "published" ||
              event.publicationStatus === "cancelled") && (
              <Link className={styles.button} href={`/events/${event.slug}`}>
                View student page ↗
              </Link>
            )}

            {event.clubId && event.publicationStatus !== "cancelled" && (
              <Link
                className={styles.button}
                href={`/organizer/clubs/${event.clubId}?tab=notifications&eventId=${event.id}`}
              >
                Notify Club / Registrants
              </Link>
            )}

            {event.publicationStatus !== "cancelled" && (
              <button
                type="button"
                className={styles.button}
                onClick={() => setViewMode("edit")}
              >
                Edit
              </button>
            )}

            {event.publicationStatus === "draft" && (
              <button
                type="button"
                className={`${styles.button} ${styles.primaryButton}`}
                onClick={() => setIsPublishOpen(true)}
              >
                Publish
              </button>
            )}

            {event.publicationStatus === "published" && (
              <button
                type="button"
                className={`${styles.button} ${styles.dangerButton}`}
                onClick={() => {
                  setDialogError(null);
                  setIsCancelOpen(true);
                }}
              >
                Cancel event
              </button>
            )}

            <button
              type="button"
              className={`${styles.button} ${styles.dangerButton}`}
              onClick={() => {
                setDialogError(null);
                setIsDeleteOpen(true);
              }}
            >
              Delete
            </button>
          </div>
        </div>

        <div className={`${styles.metricsGrid} mt-5`}>
          <div className={styles.metricBox}>
            <span className={styles.metricLabel}>Registered</span>
            <span className={styles.metricValue}>
              {event.registeredCount}
              {event.capacity ? ` / ${event.capacity}` : ""}
            </span>
          </div>
          <div className={styles.metricBox}>
            <span className={styles.metricLabel}>Deadline</span>
            <span className={styles.metricValue}>
              {event.registrationDeadline
                ? formatEventDateFull(event.registrationDeadline)
                : "No deadline"}
            </span>
          </div>
          <div className={styles.metricBox}>
            <span className={styles.metricLabel}>Synced to Google Calendar</span>
            <span className={styles.metricValue}>
              {event.syncedCalendarCount}
            </span>
          </div>
        </div>
      </section>

      {/* Registrants card */}
      <section className={styles.card} aria-labelledby="registrants-heading">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 id="registrants-heading" className={styles.sectionTitle}>
              Registrants
            </h2>
            <p className={styles.sectionDesc}>
              Students registered on Fomous and their Google Calendar sync
              status.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="search"
              className={styles.input}
              style={{ width: "240px" }}
              placeholder="Search name, email, or ID..."
              aria-label="Search registrants"
              value={registrantSearch}
              onChange={(e) => {
                setRegistrantSearch(e.currentTarget.value);
                setRegistrantPage(1);
              }}
            />
            <a
              className={styles.button}
              href={`/api/organizer/events/${event.id}/registrants?format=csv${registrantSearch.trim() ? `&search=${encodeURIComponent(registrantSearch.trim())}` : ""}`}
            >
              Export CSV
            </a>
          </div>
        </div>

        {registrantsLoading && registrants.length === 0 ? (
          <p role="status" className="py-6 text-center text-sm text-[#505965]">
            Loading registrants…
          </p>
        ) : registrants.length === 0 ? (
          <div className={styles.emptyState}>
            <p className="m-0 font-semibold text-[#1f2328]">
              No registrants yet
            </p>
            <p className="m-0 text-sm">
              Registered students will appear here once registration opens.
            </p>
          </div>
        ) : (
          <>
            <div className={`${styles.tableWrap} mt-4`}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>Student</th>
                    <th>Student ID</th>
                    <th>Registered at</th>
                    <th>Calendar sync</th>
                  </tr>
                </thead>
                <tbody>
                  {registrants.map((reg) => (
                    <tr key={reg.registrationId}>
                      <td>
                        <div className="font-bold text-[#1f2328]">
                          {reg.fullName}
                        </div>
                        <div className="text-xs text-[#505965]">{reg.email}</div>
                      </td>
                      <td className="font-semibold">
                        {reg.studentId || "—"}
                      </td>
                      <td className="text-xs text-[#505965]">
                        {formatEventDateTimeFull(reg.registeredAt)}
                      </td>
                      <td>
                        <StatusBadge
                          tone={
                            reg.calendarSyncStatus === "synced"
                              ? "happening"
                              : reg.calendarSyncStatus === "failed"
                                ? "cancelled"
                                : "neutral"
                          }
                        >
                          {reg.calendarSyncStatus === "synced"
                            ? "Synced"
                            : reg.calendarSyncStatus === "pending"
                              ? "Pending update"
                              : reg.calendarSyncStatus === "removed"
                                ? "Removed"
                                : reg.calendarSyncStatus === "failed"
                                  ? "Failed"
                                  : "Not synced"}
                        </StatusBadge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className={`${styles.mobileList} mt-4`}>
              {registrants.map((reg) => (
                <div key={reg.registrationId} className={styles.mobileCard}>
                  <div className="font-bold text-[#1f2328]">{reg.fullName}</div>
                  <div className="text-xs text-[#505965]">
                    {reg.studentId || "No ID"} · {reg.email}
                  </div>
                  <div className="text-xs text-[#505965]">
                    {formatEventDateTimeFull(reg.registeredAt)} ·{" "}
                    {reg.calendarSyncStatus ?? "Not synced"}
                  </div>
                </div>
              ))}
            </div>

            <div className={styles.pagination}>
              <span>
                Page {registrantPage} of {Math.max(registrantTotalPages, 1)} (
                {registrantTotal} registrants)
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  className={`${styles.button} ${styles.smallButton}`}
                  disabled={registrantPage <= 1}
                  onClick={() => setRegistrantPage((p) => Math.max(1, p - 1))}
                >
                  ‹ Prev
                </button>
                <button
                  type="button"
                  className={`${styles.button} ${styles.smallButton}`}
                  disabled={registrantPage >= registrantTotalPages}
                  onClick={() => setRegistrantPage((p) => p + 1)}
                >
                  Next ›
                </button>
              </div>
            </div>
          </>
        )}
      </section>

      {/* Media & Recap Manager */}
      <section className={styles.card} aria-labelledby="recap-heading">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 id="recap-heading" className={styles.sectionTitle}>
              Media &amp; Recap manager
            </h2>
            <p className={styles.sectionDesc}>
              Upload slide decks (PDF), photos (JPEG/PNG/WebP), or add verified
              HTTPS recap, video, and resource links.
            </p>
          </div>
          {!event.isArchived && (
            <StatusBadge tone="neutral">Post-event recaps optional</StatusBadge>
          )}
        </div>

        <form onSubmit={handleAddResource} className="mt-4 grid gap-3">
          <div className={styles.formGrid2}>
            <div className={styles.field}>
              <label htmlFor="res-type" className={styles.fieldLabel}>
                Resource type
              </label>
              <select
                id="res-type"
                className={styles.select}
                value={resType}
                disabled={resSubmitting}
                onChange={(e) =>
                  setResType(e.currentTarget.value as EventResourceType)
                }
              >
                <option value="slides">Slides (PDF upload or link)</option>
                <option value="photos">Photo (Image upload or album link)</option>
                <option value="video">Video link</option>
                <option value="recap">Recap summary link</option>
                <option value="link">External link</option>
                <option value="other">Other resource</option>
              </select>
            </div>

            <div className={styles.field}>
              <label htmlFor="res-title" className={styles.fieldLabel}>
                Title
              </label>
              <input
                id="res-title"
                type="text"
                className={styles.input}
                placeholder="e.g. Workshop Slides (PDF)"
                value={resTitle}
                disabled={resSubmitting}
                onChange={(e) => setResTitle(e.currentTarget.value)}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-end gap-2">
            <div className={`${styles.field} flex-1 min-w-[240px]`}>
              <label htmlFor="res-url" className={styles.fieldLabel}>
                Resource URL or uploaded file
              </label>
              <input
                id="res-url"
                type="text"
                className={styles.input}
                placeholder="https://... or upload below"
                value={resUrl}
                disabled={resSubmitting}
                onChange={(e) => setResUrl(e.currentTarget.value)}
              />
            </div>

            {(resType === "photos" || resType === "slides") && (
              <>
                <input
                  ref={resourceFileRef}
                  type="file"
                  accept={
                    resType === "photos"
                      ? "image/jpeg,image/png,image/webp"
                      : "application/pdf"
                  }
                  className="sr-only"
                  onChange={(e) => {
                    const f = e.currentTarget.files?.[0];
                    if (f) void handleUploadResourceFile(f);
                    e.currentTarget.value = "";
                  }}
                />
                <button
                  type="button"
                  className={styles.button}
                  disabled={resUploading || resSubmitting}
                  onClick={() => resourceFileRef.current?.click()}
                >
                  {resUploading
                    ? "Uploading..."
                    : resType === "photos"
                      ? "Upload image"
                      : "Upload PDF"}
                </button>
              </>
            )}
          </div>

          <div className={styles.field}>
            <label htmlFor="res-desc" className={styles.fieldLabel}>
              Notes / Summary (optional)
            </label>
            <input
              id="res-desc"
              type="text"
              maxLength={500}
              className={styles.input}
              placeholder="Short summary of the resource or recap..."
              value={resDesc}
              disabled={resSubmitting}
              onChange={(e) => setResDesc(e.currentTarget.value)}
            />
          </div>

          {resError && <p className={styles.fieldError}>{resError}</p>}

          <div className="flex justify-end">
            <button
              type="submit"
              className={`${styles.button} ${styles.primaryButton}`}
              disabled={resSubmitting || resUploading}
            >
              {resSubmitting ? "Saving..." : "Save resource"}
            </button>
          </div>
        </form>

        {resources.length > 0 && (
          <div className="mt-4 grid gap-2">
            {resources.map((res) => (
              <div key={res.id} className={styles.resourceItemRow}>
                {editingResId === res.id ? (
                  <form onSubmit={handleUpdateResource} className="grid w-full gap-2">
                    <div className={styles.formGrid2}>
                      <select
                        id="edit-res-type"
                        aria-label="Edit resource type"
                        className={styles.select}
                        value={editResType}
                        onChange={(e) =>
                          setEditResType(e.currentTarget.value as EventResourceType)
                        }
                      >
                        <option value="slides">Slides</option>
                        <option value="photos">Photo / Gallery</option>
                        <option value="video">Video</option>
                        <option value="recap">Recap</option>
                        <option value="link">Link</option>
                        <option value="other">Other</option>
                      </select>
                      <input
                        id="edit-res-title"
                        type="text"
                        aria-label="Edit resource title"
                        className={styles.input}
                        value={editResTitle}
                        onChange={(e) => setEditResTitle(e.currentTarget.value)}
                      />
                    </div>
                    <input
                      id="edit-res-url"
                      type="text"
                      aria-label="Edit resource URL"
                      className={styles.input}
                      value={editResUrl}
                      onChange={(e) => setEditResUrl(e.currentTarget.value)}
                    />
                    <input
                      id="edit-res-desc"
                      type="text"
                      maxLength={500}
                      aria-label="Edit resource notes"
                      className={styles.input}
                      placeholder="Short summary (optional)"
                      value={editResDesc}
                      onChange={(e) => setEditResDesc(e.currentTarget.value)}
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        className={`${styles.button} ${styles.smallButton}`}
                        onClick={() => setEditingResId(null)}
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={editResSaving}
                        className={`${styles.button} ${styles.smallButton} ${styles.primaryButton}`}
                      >
                        {editResSaving ? "Saving..." : "Save resource changes"}
                      </button>
                    </div>
                  </form>
                ) : (
                  <>
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      {res.resourceType === "photos" && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={res.url}
                          alt={res.title}
                          className="h-11 w-16 rounded object-cover border border-[#d8dce2] shrink-0"
                        />
                      )}
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <StatusBadge>
                            {RESOURCE_TYPE_LABELS[res.resourceType]}
                          </StatusBadge>
                          <span className="font-bold text-sm text-[#1f2328] truncate">
                            {res.title}
                          </span>
                        </div>
                        {res.description && (
                          <p className="m-0 mt-0.5 text-xs text-[#505965] truncate">
                            {res.description}
                          </p>
                        )}
                        <a
                          href={res.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-xs font-semibold text-[#003f88] underline break-all"
                        >
                          {res.url}
                        </a>
                      </div>
                    </div>
                    <div className="flex shrink-0 gap-2">
                      <button
                        type="button"
                        aria-label={`Edit ${res.title}`}
                        className={`${styles.button} ${styles.smallButton}`}
                        onClick={() => startEditResource(res)}
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        className={`${styles.button} ${styles.smallButton} ${styles.dangerButton}`}
                        onClick={() => void handleRemoveResource(res.id)}
                      >
                        Remove
                      </button>
                    </div>
                  </>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Audit history */}
      {event.auditLogs.length > 0 && (
        <section className={styles.card} aria-labelledby="audit-history-heading">
          <h2 id="audit-history-heading" className={styles.sectionTitle}>
            Change &amp; activity history
          </h2>
          <ul className="mt-3 grid gap-2 p-0 list-none">
            {event.auditLogs.map((log) => (
              <li
                key={log.id}
                className="flex flex-wrap justify-between gap-2 border-b border-[#eceff3] pb-2 text-xs last:border-b-0 last:pb-0"
              >
                <span>
                  <strong className="text-[#1f2328]">
                    {log.actorNameSnapshot}
                  </strong>{" "}
                  ({log.action.replace("_", " ")})
                  {log.reason ? ` — Reason: ${log.reason}` : ""}
                </span>
                <span className="text-[#505965]">
                  {formatEventDateTimeFull(log.createdAt)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <PublishConfirmDialog
        isOpen={isPublishOpen}
        isSubmitting={dialogBusy}
        title={event.title}
        clubName={event.club?.name ?? "HCMUS Club"}
        startIso={event.startAt}
        endIso={event.endAt}
        locationSummary={formatLocationSummary(event)}
        tags={event.tags.filter((t) => t.slug !== "drl").map((t) => t.name)}
        hasDrl={event.hasDrl}
        drlCategory={event.drlCategory ?? null}
        drlPoints={event.drlPoints ?? null}
        onClose={() => setIsPublishOpen(false)}
        onConfirm={() => void handlePublish()}
      />

      <CancelEventDialog
        isOpen={isCancelOpen}
        isSubmitting={dialogBusy}
        eventTitle={event.title}
        registeredCount={event.registeredCount}
        syncedCount={event.syncedCalendarCount}
        requireReason={false}
        errorMessage={dialogError}
        onClose={() => setIsCancelOpen(false)}
        onConfirm={(reason) => void handleCancelEvent(reason)}
      />

      <DeleteEventDialog
        isOpen={isDeleteOpen}
        isSubmitting={dialogBusy}
        eventTitle={event.title}
        canHardDelete={event.canHardDelete}
        registeredCount={event.registeredCount}
        requireReason={false}
        errorMessage={dialogError}
        onClose={() => setIsDeleteOpen(false)}
        onConfirm={(reason) => void handleDeleteEvent(reason)}
      />
    </div>
  );
}
