"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { EventResourceType } from "@/database/schema";
import {
  formatDrlBadgeText,
  getDrlSectionForCode,
  getDrlSubcategory,
  type DrlSubcategoryCode,
} from "@/lib/events/drl";
import {
  formatEventDateLabel,
  formatEventDateTimeFull,
  formatEventTimeRange,
  formatIsoToVietnamLocalInput,
  getClubInitials,
  parseVietnamLocalInputToIso,
} from "@/lib/events/format";
import type {
  EventConflictPayload,
  EventFormat,
  EventTagDto,
  ManagedClubOption,
  OrganizerEventDetailDto,
} from "@/lib/events/types";
import {
  isValidHttpsUrl,
  validateEventFormPayload,
  validateEventResourceInput,
  validateMediaFileMeta,
  type MediaUploadPurpose,
} from "@/lib/events/validation";
import { StatusBadge } from "../shared/StatusBadge";
import DrlCategoryPicker from "./DrlCategoryPicker";
import {
  DiscardChangesDialog,
  PublishConfirmDialog,
} from "./EventConfirmDialogs";
import styles from "./Organizer.module.css";

type StagedResource = {
  tempId: string;
  resourceType: EventResourceType;
  title: string;
  url: string;
  description: string;
};

type FormValues = {
  title: string;
  description: string;
  bannerUrl: string;
  clubId: string;
  format: EventFormat;
  startLocal: string;
  endLocal: string;
  deadlineLocal: string;
  locationName: string;
  locationAddress: string;
  meetingUrl: string;
  registrationUrl: string;
  capacity: string;
  tagIds: string[];
  hasDrl: boolean;
  drlCategory: DrlSubcategoryCode | "";
  drlPoints: string;
};

interface EventFormWorkspaceProps {
  mode: "create" | "edit";
  clubs: ManagedClubOption[];
  tags: EventTagDto[];
  isAdmin?: boolean;
  initialEvent?: OrganizerEventDetailDto;
  backHref: string;
  backLabel?: string;
  onSaved?: (
    event: OrganizerEventDetailDto,
    message: string,
    sideEffects?: { scheduleOrVenueChanged: boolean; affectedCalendarLinks: number },
  ) => void;
  onCancelEdit?: () => void;
}

function defaultStartEndLocal(): { startLocal: string; endLocal: string } {
  const now = new Date();
  const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000);
  const yyyyMmDd = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(tomorrow);
  return {
    startLocal: `${yyyyMmDd}T09:00`,
    endLocal: `${yyyyMmDd}T11:30`,
  };
}

function buildFormValuesFromEvent(
  event: OrganizerEventDetailDto,
  drlTagId: string | undefined,
): FormValues {
  return {
    title: event.title,
    description: event.description ?? "",
    bannerUrl: event.bannerUrl ?? "",
    clubId: event.clubId ?? "",
    format: event.format,
    startLocal: formatIsoToVietnamLocalInput(event.startAt),
    endLocal: formatIsoToVietnamLocalInput(event.endAt),
    deadlineLocal: formatIsoToVietnamLocalInput(event.registrationDeadline),
    locationName: event.locationName ?? "",
    locationAddress: event.locationAddress ?? "",
    meetingUrl: event.meetingUrl ?? "",
    registrationUrl: event.registrationUrl ?? "",
    capacity: event.capacity ? String(event.capacity) : "",
    tagIds: event.tags
      .map((t) => t.id)
      .filter((id) => id !== drlTagId),
    hasDrl: event.hasDrl,
    drlCategory: event.drlCategory ?? "",
    drlPoints: event.drlPoints ? String(event.drlPoints) : "",
  };
}

function serializeValues(v: FormValues): string {
  return JSON.stringify({
    ...v,
    tagIds: [...v.tagIds].sort(),
  });
}

const DIFF_FIELDS: Array<{ key: keyof FormValues; label: string }> = [
  { key: "title", label: "Title" },
  { key: "description", label: "Description" },
  { key: "bannerUrl", label: "Banner" },
  { key: "clubId", label: "Organizing club" },
  { key: "format", label: "Format" },
  { key: "startLocal", label: "Start date & time" },
  { key: "endLocal", label: "End date & time" },
  { key: "deadlineLocal", label: "Registration deadline" },
  { key: "locationName", label: "Venue" },
  { key: "locationAddress", label: "Venue address" },
  { key: "meetingUrl", label: "Meeting link" },
  { key: "registrationUrl", label: "External registration URL" },
  { key: "capacity", label: "Capacity" },
  { key: "hasDrl", label: "ĐRL enabled" },
  { key: "drlCategory", label: "ĐRL subcategory" },
  { key: "drlPoints", label: "ĐRL points" },
  { key: "tagIds", label: "Tags" },
];

export default function EventFormWorkspace({
  mode,
  clubs,
  tags,
  isAdmin = false,
  initialEvent,
  backHref,
  backLabel = "← Back to dashboard",
  onSaved,
  onCancelEdit,
}: EventFormWorkspaceProps) {
  const router = useRouter();
  const drlTag = useMemo(() => tags.find((t) => t.slug === "drl"), [tags]);
  const selectableTags = useMemo(
    () => tags.filter((t) => t.slug !== "drl"),
    [tags],
  );

  const initialValues = useMemo<FormValues>(() => {
    if (initialEvent) {
      return buildFormValuesFromEvent(initialEvent, drlTag?.id);
    }
    const { startLocal, endLocal } = defaultStartEndLocal();
    const preferredClub =
      clubs.find((c) => c.status === "verified") ??
      clubs.find((c) => c.status !== "suspended") ??
      clubs[0];
    return {
      title: "",
      description: "",
      bannerUrl: "",
      clubId: preferredClub?.id ?? "",
      format: "Offline",
      startLocal,
      endLocal,
      deadlineLocal: "",
      locationName: "",
      locationAddress: "",
      meetingUrl: "",
      registrationUrl: "",
      capacity: "",
      tagIds: [],
      hasDrl: false,
      drlCategory: "",
      drlPoints: "",
    };
  }, [clubs, drlTag?.id, initialEvent]);

  const [values, setValues] = useState<FormValues>(initialValues);
  const [baselineSnapshot, setBaselineSnapshot] = useState(() =>
    serializeValues(initialValues),
  );
  const [serverUpdatedAt, setServerUpdatedAt] = useState(
    initialEvent?.updatedAt ?? "",
  );
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [formBannerError, setFormBannerError] = useState<string | null>(null);
  const [isUploadingBanner, setIsUploadingBanner] = useState(false);
  const [isDraggingBanner, setIsDraggingBanner] = useState(false);
  const [showBannerUrlInput, setShowBannerUrlInput] = useState(
    Boolean(initialValues.bannerUrl && initialValues.bannerUrl.startsWith("https://")),
  );
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Staged resources on Create mode
  const [stagedResources, setStagedResources] = useState<StagedResource[]>([]);
  const [resType, setResType] = useState<EventResourceType>("slides");
  const [resTitle, setResTitle] = useState("");
  const [resUrl, setResUrl] = useState("");
  const [resDesc, setResDesc] = useState("");
  const [resError, setResError] = useState<string | null>(null);
  const [isUploadingResource, setIsUploadingResource] = useState(false);

  // Dialogs & Navigation guard
  const [pendingHref, setPendingHref] = useState<string | null>(null);
  const [isDiscardOpen, setIsDiscardOpen] = useState(false);
  const [isPublishConfirmOpen, setIsPublishConfirmOpen] = useState(false);

  // Concurrent-edit conflict & preserved draft state (UC15 Alt Flow 1)
  const [conflict, setConflict] = useState<EventConflictPayload | null>(null);
  const [preservedDraft, setPreservedDraft] = useState<FormValues | null>(null);

  const bannerInputRef = useRef<HTMLInputElement>(null);
  const resourceFileInputRef = useRef<HTMLInputElement>(null);

  const isDirty =
    serializeValues(values) !== baselineSnapshot ||
    (mode === "create" && stagedResources.length > 0);

  const isScheduleLocked =
    mode === "edit" &&
    Boolean(initialEvent?.isArchived) &&
    initialEvent?.publicationStatus === "published" &&
    !isAdmin;

  const selectedClub = clubs.find((c) => c.id === values.clubId) ?? null;
  const selectedDrlSub = values.drlCategory
    ? getDrlSubcategory(values.drlCategory)
    : null;
  const selectedDrlSection = values.drlCategory
    ? getDrlSectionForCode(values.drlCategory)
    : null;

  // Browser close/refresh unsaved-changes guard
  useEffect(() => {
    if (!isDirty || isSubmitting) return;
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [isDirty, isSubmitting]);

  // Intercept in-app link clicks when form is dirty
  useEffect(() => {
    if (!isDirty || isSubmitting) return;
    const handleDocClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
        return;
      }
      const target = (event.target as HTMLElement | null)?.closest("a");
      if (!target) return;
      const href = target.getAttribute("href");
      if (!href || href.startsWith("#") || target.target === "_blank") return;
      if (href.startsWith("http") && !href.startsWith(window.location.origin)) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      setPendingHref(href);
      setIsDiscardOpen(true);
    };
    document.addEventListener("click", handleDocClick, true);
    return () => document.removeEventListener("click", handleDocClick, true);
  }, [isDirty, isSubmitting]);

  const clearFieldError = useCallback((field: string) => {
    setFieldErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  }, []);

  const updateField = <K extends keyof FormValues>(
    field: K,
    nextVal: FormValues[K],
  ) => {
    setValues((prev) => ({ ...prev, [field]: nextVal }));
    clearFieldError(
      field === "startLocal"
        ? "startAt"
        : field === "endLocal"
          ? "endAt"
          : field === "deadlineLocal"
            ? "registrationDeadline"
            : String(field),
    );
  };

  // Real-time inline validation for dates & URLs
  const liveFieldErrors = useMemo(() => {
    const inline: Record<string, string> = {};
    const startIso = parseVietnamLocalInputToIso(values.startLocal);
    const endIso = parseVietnamLocalInputToIso(values.endLocal);
    const deadlineIso = parseVietnamLocalInputToIso(values.deadlineLocal);

    if (startIso && endIso && new Date(endIso) <= new Date(startIso)) {
      inline.endAt = "End time must be after the start time.";
    }
    if (
      startIso &&
      deadlineIso &&
      new Date(deadlineIso) > new Date(startIso)
    ) {
      inline.registrationDeadline =
        "Deadline must be before the event starts.";
    }
    if (values.meetingUrl.trim() && !isValidHttpsUrl(values.meetingUrl)) {
      inline.meetingUrl = "Meeting link must start with https://";
    }
    if (
      values.registrationUrl.trim() &&
      !isValidHttpsUrl(values.registrationUrl)
    ) {
      inline.registrationUrl = "Registration link must start with https://";
    }
    return { ...fieldErrors, ...inline };
  }, [
    fieldErrors,
    values.deadlineLocal,
    values.endLocal,
    values.meetingUrl,
    values.registrationUrl,
    values.startLocal,
  ]);

  const handleBannerFile = async (file: File) => {
    setBannerError(null);
    const check = validateMediaFileMeta({
      purpose: "event_banner",
      mimeType: file.type,
      sizeBytes: file.size,
    });
    if (!check.valid) {
      setBannerError(check.message);
      return;
    }

    setIsUploadingBanner(true);
    try {
      const fd = new FormData();
      fd.set("purpose", "event_banner");
      if (initialEvent?.id) fd.set("eventId", initialEvent.id);
      fd.set("file", file);

      const res = await fetch("/api/media/upload", { method: "POST", body: fd });
      const body = await res.json().catch(() => null);
      if (!res.ok || !body?.data?.url) {
        setBannerError(body?.error?.message || "Banner upload failed.");
        return;
      }
      updateField("bannerUrl", body.data.url);
    } catch {
      setBannerError("Network error while uploading banner.");
    } finally {
      setIsUploadingBanner(false);
    }
  };

  const handleStageResourceFile = async (file: File) => {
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
    setIsUploadingResource(true);
    try {
      const fd = new FormData();
      fd.set("purpose", purpose);
      fd.set("file", file);
      const res = await fetch("/api/media/upload", { method: "POST", body: fd });
      const body = await res.json().catch(() => null);
      if (!res.ok || !body?.data?.url) {
        setResError(body?.error?.message || "Failed to upload resource file.");
        return;
      }
      setResUrl(body.data.url);
      if (!resTitle.trim()) {
        setResTitle(file.name.replace(/\.[^.]+$/, ""));
      }
    } catch {
      setResError("Network error while uploading file.");
    } finally {
      setIsUploadingResource(false);
    }
  };

  const handleAddStagedResource = () => {
    setResError(null);
    const check = validateEventResourceInput({
      resourceType: resType,
      title: resTitle,
      url: resUrl,
      description: resDesc,
    });
    if (!check.valid) {
      const firstErr = Object.values(check.errors)[0];
      setResError(firstErr ?? "Invalid resource details.");
      return;
    }
    setStagedResources((prev) => [
      ...prev,
      {
        tempId: `${Date.now()}-${Math.random()}`,
        resourceType: check.normalized.resourceType,
        title: check.normalized.title,
        url: check.normalized.url,
        description: check.normalized.description ?? "",
      },
    ]);
    setResTitle("");
    setResUrl("");
    setResDesc("");
  };

  const buildApiPayload = (submitMode: "draft" | "publish") => ({
    title: values.title,
    description: values.description || null,
    bannerUrl: values.bannerUrl || null,
    clubId: values.clubId || null,
    format: values.format,
    startAt: parseVietnamLocalInputToIso(values.startLocal),
    endAt: parseVietnamLocalInputToIso(values.endLocal),
    registrationDeadline: values.deadlineLocal
      ? parseVietnamLocalInputToIso(values.deadlineLocal)
      : null,
    locationName: values.locationName || null,
    locationAddress: values.locationAddress || null,
    meetingUrl: values.meetingUrl || null,
    registrationUrl: values.registrationUrl || null,
    capacity: values.capacity ? Number(values.capacity) : null,
    hasDrl: values.hasDrl,
    drlCategory: values.hasDrl ? values.drlCategory || null : null,
    drlPoints:
      values.hasDrl && values.drlPoints ? Number(values.drlPoints) : null,
    tagIds: values.tagIds,
    mode: submitMode,
    ...(mode === "edit" ? { expectedUpdatedAt: serverUpdatedAt } : {}),
    ...(mode === "create" && stagedResources.length > 0
      ? {
          resources: stagedResources.map((r) => ({
            resourceType: r.resourceType,
            title: r.title,
            url: r.url,
            description: r.description || null,
          })),
        }
      : {}),
  });

  const runClientValidation = (submitMode: "draft" | "publish") => {
    const payload = buildApiPayload(submitMode);
    const check = validateEventFormPayload(payload, {
      mode: submitMode,
      requireClub: !isAdmin,
      skipFutureStartCheck:
        mode === "edit" && initialEvent?.publicationStatus === "published",
    });
    if (!check.valid) {
      setFieldErrors(check.errors);
      setFormBannerError("Please fix the highlighted fields before continuing.");
      return false;
    }
    setFieldErrors({});
    setFormBannerError(null);
    return true;
  };

  const submitForm = async (submitMode: "draft" | "publish") => {
    if (!runClientValidation(submitMode)) {
      setIsPublishConfirmOpen(false);
      return;
    }

    setIsSubmitting(true);
    setFormBannerError(null);
    setConflict(null);

    try {
      const payload = buildApiPayload(submitMode);
      const endpoint =
        mode === "create"
          ? "/api/organizer/events"
          : `/api/organizer/events/${initialEvent!.id}`;

      const res = await fetch(endpoint, {
        method: mode === "create" ? "POST" : "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const body = await res.json().catch(() => null);

      if (res.status === 409 && body?.conflict) {
        setConflict(body.conflict as EventConflictPayload);
        setFormBannerError(
          body?.error?.message ||
            "Another organizer saved changes to this event while you were editing.",
        );
        setIsPublishConfirmOpen(false);
        return;
      }

      if (!res.ok) {
        if (body?.error?.fieldErrors) {
          setFieldErrors(body.error.fieldErrors);
        }
        setFormBannerError(
          body?.error?.message || "Unable to save the event right now.",
        );
        setIsPublishConfirmOpen(false);
        return;
      }

      // If editing a draft and user clicked Publish, trigger publish endpoint
      let finalEvent = body.data as OrganizerEventDetailDto;
      const sideEffects = body.sideEffects as
        | { scheduleOrVenueChanged: boolean; affectedCalendarLinks: number }
        | undefined;

      if (
        mode === "edit" &&
        submitMode === "publish" &&
        finalEvent.publicationStatus === "draft"
      ) {
        const pubRes = await fetch(
          `/api/organizer/events/${finalEvent.id}/publish`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ expectedUpdatedAt: finalEvent.updatedAt }),
          },
        );
        const pubBody = await pubRes.json().catch(() => null);
        if (!pubRes.ok) {
          if (pubBody?.error?.fieldErrors) {
            setFieldErrors(pubBody.error.fieldErrors);
          }
          setFormBannerError(
            pubBody?.error?.message ||
              "Saved changes, but publishing failed. Check required fields.",
          );
          setServerUpdatedAt(finalEvent.updatedAt);
          setBaselineSnapshot(serializeValues(values));
          setIsPublishConfirmOpen(false);
          return;
        }
        finalEvent = pubBody.data as OrganizerEventDetailDto;
      }

      setIsPublishConfirmOpen(false);
      setPreservedDraft(null);
      setServerUpdatedAt(finalEvent.updatedAt);
      const nextBaseline = buildFormValuesFromEvent(finalEvent, drlTag?.id);
      setValues(nextBaseline);
      setBaselineSnapshot(serializeValues(nextBaseline));

      const successMessage =
        submitMode === "publish"
          ? initialEvent?.publicationStatus === "published"
            ? sideEffects?.scheduleOrVenueChanged
              ? `Event updated. ${sideEffects.affectedCalendarLinks} synced Google Calendar link(s) queued for update.`
              : "Event changes saved."
            : "Event published to the student feed."
          : "Draft saved.";

      if (onSaved) {
        onSaved(finalEvent, successMessage, sideEffects);
      } else {
        router.push(`/organizer/events/${finalEvent.id}?notice=${encodeURIComponent(successMessage)}`);
        router.refresh();
      }
    } catch {
      setFormBannerError("Network error while saving event.");
      setIsPublishConfirmOpen(false);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleReloadLatestVersion = () => {
    if (!conflict) return;
    const currentUnsaved = { ...values };
    const latestValues = buildFormValuesFromEvent(
      conflict.latestEvent,
      drlTag?.id,
    );
    setPreservedDraft(currentUnsaved);
    setValues(latestValues);
    setBaselineSnapshot(serializeValues(latestValues));
    setServerUpdatedAt(conflict.latestEvent.updatedAt);
    setConflict(null);
    setFormBannerError(null);
    setFieldErrors({});
  };

  const differingPreservedFields = useMemo(() => {
    if (!preservedDraft) return [];
    return DIFF_FIELDS.filter(({ key }) => {
      const mine = preservedDraft[key];
      const latest = values[key];
      if (Array.isArray(mine) && Array.isArray(latest)) {
        return JSON.stringify([...mine].sort()) !== JSON.stringify([...latest].sort());
      }
      return mine !== latest;
    });
  }, [preservedDraft, values]);

  const formatDiffValue = (key: keyof FormValues, val: FormValues[keyof FormValues]) => {
    if (key === "tagIds" && Array.isArray(val)) {
      return (
        val
          .map((id) => selectableTags.find((t) => t.id === id)?.name ?? id)
          .join(", ") || "None"
      );
    }
    if (key === "clubId" && typeof val === "string") {
      return clubs.find((c) => c.id === val)?.name || "None";
    }
    if (typeof val === "boolean") return val ? "Yes" : "No";
    return String(val || "—");
  };

  const handleCancelAction = () => {
    if (isDirty) {
      setPendingHref(null);
      setIsDiscardOpen(true);
      return;
    }
    if (onCancelEdit) {
      onCancelEdit();
    } else {
      router.push(backHref);
    }
  };

  // Live preview computed values
  const previewStartIso =
    parseVietnamLocalInputToIso(values.startLocal) || new Date().toISOString();
  const previewEndIso =
    parseVietnamLocalInputToIso(values.endLocal) || new Date().toISOString();
  const previewTags = selectableTags.filter((t) => values.tagIds.includes(t.id));
  const previewClubName = selectedClub?.name ?? "HCMUS Club";
  const previewLocation =
    values.format === "Online"
      ? "Online · Meeting link"
      : values.locationName.trim() || "Venue TBA";

  const isEditingPublished =
    mode === "edit" && initialEvent?.publicationStatus === "published";

  return (
    <div className="grid gap-5">
      <div>
        <button
          type="button"
          className={`${styles.backLink} bg-transparent border-0 p-0 cursor-pointer`}
          onClick={() => {
            if (isDirty) {
              setPendingHref(backHref);
              setIsDiscardOpen(true);
            } else if (onCancelEdit) {
              onCancelEdit();
            } else {
              router.push(backHref);
            }
          }}
        >
          {backLabel}
        </button>
        <div className={styles.header}>
          <div>
            <h1 className={styles.title}>
              {mode === "create" ? "Create event" : `Edit: ${initialEvent?.title}`}
            </h1>
            <p className={styles.subtitle}>
              {mode === "create"
                ? "Save as a private draft or publish directly to the HCMUS student feed."
                : "Update event details. Saving changes on a published event updates student feeds and synced calendars."}
            </p>
          </div>
          {isDirty && (
            <span className="rounded-full border border-[#f0c36d] bg-[#fffbeb] px-3 py-1 text-xs font-bold text-[#92400e]">
              Unsaved changes
            </span>
          )}
        </div>
      </div>

      {isScheduleLocked && (
        <div role="status" className={styles.infoBanner}>
          <span>
            This published event has already ended. Start time, end time, and
            registration deadline are locked; descriptions, tags, and recap
            resources remain editable.
          </span>
        </div>
      )}

      {conflict && (
        <div role="alert" className={styles.warningBanner}>
          <div className="grid gap-1">
            <strong>
              Concurrent edit detected
              {conflict.updatedByName ? ` (${conflict.updatedByName})` : ""}
            </strong>
            <span>
              Another organizer updated this event at{" "}
              {formatEventDateTimeFull(conflict.updatedAt)} after you opened
              the form. Reload the latest version — your unsaved edits will stay
              visible so you can re-apply them.
            </span>
          </div>
          <button
            type="button"
            className={`${styles.button} ${styles.primaryButton}`}
            onClick={handleReloadLatestVersion}
          >
            Reload latest version
          </button>
        </div>
      )}

      {preservedDraft && differingPreservedFields.length > 0 && (
        <section
          aria-label="Your unsaved edits comparison"
          className={styles.conflictDiffCard}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="m-0 text-sm font-bold text-[#7c2d12]">
                Your unsaved edits ({differingPreservedFields.length} field
                {differingPreservedFields.length === 1 ? "" : "s"} differ from
                latest version)
              </h2>
              <p className="m-0 text-xs text-[#92400e]">
                Re-apply individual fields or apply all your previous edits on
                top of the reloaded version.
              </p>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                className={`${styles.button} ${styles.smallButton} ${styles.primaryButton}`}
                onClick={() => {
                  setValues(preservedDraft);
                  setPreservedDraft(null);
                }}
              >
                Apply all mine
              </button>
              <button
                type="button"
                className={`${styles.button} ${styles.smallButton}`}
                onClick={() => setPreservedDraft(null)}
              >
                Dismiss
              </button>
            </div>
          </div>

          <div className="grid gap-2">
            {differingPreservedFields.map(({ key, label }) => (
              <div key={String(key)} className={styles.diffRow}>
                <span className="font-bold text-[#1f2328]">{label}</span>
                <span className="text-[#505965] truncate">
                  Latest: {formatDiffValue(key, values[key])}
                </span>
                <span className="font-semibold text-[#7c2d12] truncate">
                  Yours: {formatDiffValue(key, preservedDraft[key])}
                </span>
                <button
                  type="button"
                  className={`${styles.button} ${styles.smallButton}`}
                  onClick={() => {
                    updateField(key, preservedDraft[key]);
                  }}
                >
                  Apply mine
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {formBannerError && !conflict && (
        <div role="alert" className={styles.errorBanner}>
          <span>{formBannerError}</span>
        </div>
      )}

      <div className={styles.formLayout}>
        <form
          className={styles.formColumn}
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            if (isEditingPublished) {
              void submitForm("publish");
            } else {
              void submitForm("draft");
            }
          }}
        >
          {/* Section 1: Basics */}
          <section className={styles.card} aria-labelledby="sec-basics">
            <h2 id="sec-basics" className={styles.sectionTitle}>
              Basics
            </h2>

            <div className="mt-4 grid gap-4">
              {clubs.length > 0 && (
                <div className={styles.field}>
                  <label htmlFor="event-club" className={styles.fieldLabel}>
                    <span>
                      Organizing unit <span className={styles.requiredMark}>*</span>
                    </span>
                  </label>
                  <select
                    id="event-club"
                    className={`${styles.select} ${liveFieldErrors.clubId ? styles.inputError : ""}`}
                    value={values.clubId}
                    disabled={isSubmitting || (clubs.length === 1 && !isAdmin)}
                    onChange={(e) => updateField("clubId", e.target.value)}
                  >
                    {clubs.map((club) => (
                      <option key={club.id} value={club.id}>
                        {club.name}
                        {club.status !== "verified" ? ` (${club.status})` : ""}
                      </option>
                    ))}
                  </select>
                  {selectedClub && selectedClub.status === "suspended" && !isAdmin && (
                    <p className={styles.fieldError}>
                      This club is currently suspended and cannot create or edit
                      events until reactivated by an administrator.
                    </p>
                  )}
                  {selectedClub && selectedClub.status === "pending" && (
                    <p className={styles.hint}>
                      This club is currently pending approval. You can save
                      drafts, but only verified clubs can publish events.
                    </p>
                  )}
                  {liveFieldErrors.clubId && (
                    <p className={styles.fieldError}>{liveFieldErrors.clubId}</p>
                  )}
                </div>
              )}

              <div className={styles.field}>
                <label htmlFor="event-title" className={styles.fieldLabel}>
                  <span>
                    Title <span className={styles.requiredMark}>*</span>
                  </span>
                  <span className={styles.hint}>{values.title.trim().length} / 180</span>
                </label>
                <input
                  id="event-title"
                  type="text"
                  maxLength={180}
                  className={`${styles.input} ${liveFieldErrors.title ? styles.inputError : ""}`}
                  placeholder="Event title"
                  value={values.title}
                  disabled={isSubmitting}
                  onChange={(e) => updateField("title", e.target.value)}
                />
                {liveFieldErrors.title && (
                  <p className={styles.fieldError}>{liveFieldErrors.title}</p>
                )}
              </div>

              <div className={styles.field}>
                <div className={styles.fieldLabel}>
                  <span>Banner</span>
                  <button
                    type="button"
                    className="border-0 bg-transparent p-0 text-xs font-semibold text-[#003f88] underline cursor-pointer"
                    onClick={() => setShowBannerUrlInput((p) => !p)}
                  >
                    {showBannerUrlInput ? "Hide URL field" : "Or paste image URL"}
                  </button>
                </div>

                <input
                  ref={bannerInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="sr-only"
                  aria-label="Upload event banner image"
                  onChange={(e) => {
                    const f = e.currentTarget.files?.[0];
                    if (f) void handleBannerFile(f);
                    e.currentTarget.value = "";
                  }}
                />

                {values.bannerUrl ? (
                  <div className={styles.dropzonePreviewWrap}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={values.bannerUrl}
                      alt="Event banner preview"
                      className={styles.dropzonePreviewImg}
                    />
                    <div className={styles.dropzoneActions}>
                      <span className={styles.hint}>
                        {isUploadingBanner
                          ? "Uploading banner..."
                          : "Banner attached (16:5 cover)"}
                      </span>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          className={`${styles.button} ${styles.smallButton}`}
                          disabled={isUploadingBanner || isSubmitting}
                          onClick={() => bannerInputRef.current?.click()}
                        >
                          Replace
                        </button>
                        <button
                          type="button"
                          className={`${styles.button} ${styles.smallButton} ${styles.dangerOutlineButton}`}
                          disabled={isUploadingBanner || isSubmitting}
                          onClick={() => {
                            updateField("bannerUrl", "");
                            setBannerError(null);
                          }}
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div
                    role="button"
                    tabIndex={0}
                    className={`${styles.dropzone} ${isDraggingBanner ? styles.dropzoneActive : ""}`}
                    onClick={() => bannerInputRef.current?.click()}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        bannerInputRef.current?.click();
                      }
                    }}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setIsDraggingBanner(true);
                    }}
                    onDragLeave={() => setIsDraggingBanner(false)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setIsDraggingBanner(false);
                      const f = e.dataTransfer.files?.[0];
                      if (f) void handleBannerFile(f);
                    }}
                  >
                    <svg
                      width="28"
                      height="28"
                      viewBox="0 0 24 24"
                      fill="none"
                      aria-hidden="true"
                      className="text-[#505965]"
                    >
                      <rect
                        x="3"
                        y="4"
                        width="18"
                        height="16"
                        rx="2.5"
                        stroke="currentColor"
                        strokeWidth="1.6"
                      />
                      <circle cx="8.5" cy="9.5" r="1.5" fill="currentColor" />
                      <path
                        d="M5 17L10 12L13.5 15.5L16.5 12.5L20 16.5"
                        stroke="currentColor"
                        strokeWidth="1.6"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                    <strong className="text-sm text-[#1f2328]">
                      {isUploadingBanner ? "Uploading banner..." : "Upload banner"}
                    </strong>
                    <span className="text-xs text-[#505965]">
                      Recommended 16:5 · JPEG, PNG, or WebP up to 5 MiB
                    </span>
                  </div>
                )}

                {showBannerUrlInput && (
                  <input
                    type="url"
                    className={`${styles.input} ${liveFieldErrors.bannerUrl ? styles.inputError : ""}`}
                    placeholder="https://example.com/banner.webp"
                    aria-label="Banner image URL"
                    value={values.bannerUrl}
                    disabled={isSubmitting}
                    onChange={(e) => updateField("bannerUrl", e.target.value)}
                  />
                )}

                {(bannerError || liveFieldErrors.bannerUrl) && (
                  <p className={styles.fieldError}>
                    {bannerError || liveFieldErrors.bannerUrl}
                  </p>
                )}
              </div>

              <div className={styles.field}>
                <label htmlFor="event-description" className={styles.fieldLabel}>
                  <span>
                    Description
                    {isEditingPublished && (
                      <span className={styles.requiredMark}>*</span>
                    )}
                  </span>
                  <span className={styles.hint}>
                    {values.description.length} / 10,000
                  </span>
                </label>
                <textarea
                  id="event-description"
                  className={`${styles.textarea} ${liveFieldErrors.description ? styles.inputError : ""}`}
                  placeholder="What will happen, who it's for, agenda, and check-in notes..."
                  maxLength={10_000}
                  value={values.description}
                  disabled={isSubmitting}
                  onChange={(e) => updateField("description", e.target.value)}
                />
                {liveFieldErrors.description && (
                  <p className={styles.fieldError}>
                    {liveFieldErrors.description}
                  </p>
                )}
              </div>
            </div>
          </section>

          {/* Section 2: When & where */}
          <section className={styles.card} aria-labelledby="sec-when-where">
            <h2 id="sec-when-where" className={styles.sectionTitle}>
              When &amp; where
            </h2>

            <div className="mt-4 grid gap-4">
              <div className={styles.formGrid2}>
                <div className={styles.field}>
                  <label htmlFor="event-start" className={styles.fieldLabel}>
                    <span>
                      Start date &amp; time (GMT+7){" "}
                      <span className={styles.requiredMark}>*</span>
                    </span>
                  </label>
                  <input
                    id="event-start"
                    type="datetime-local"
                    className={`${styles.input} ${liveFieldErrors.startAt ? styles.inputError : ""}`}
                    value={values.startLocal}
                    disabled={isSubmitting || isScheduleLocked}
                    onChange={(e) => updateField("startLocal", e.target.value)}
                  />
                  {liveFieldErrors.startAt && (
                    <p className={styles.fieldError}>{liveFieldErrors.startAt}</p>
                  )}
                </div>

                <div className={styles.field}>
                  <label htmlFor="event-end" className={styles.fieldLabel}>
                    <span>
                      End date &amp; time (GMT+7){" "}
                      <span className={styles.requiredMark}>*</span>
                    </span>
                  </label>
                  <input
                    id="event-end"
                    type="datetime-local"
                    className={`${styles.input} ${liveFieldErrors.endAt ? styles.inputError : ""}`}
                    value={values.endLocal}
                    disabled={isSubmitting || isScheduleLocked}
                    onChange={(e) => updateField("endLocal", e.target.value)}
                  />
                  {liveFieldErrors.endAt && (
                    <p className={styles.fieldError}>{liveFieldErrors.endAt}</p>
                  )}
                </div>
              </div>

              <div className={styles.field}>
                <span className={styles.fieldLabel}>Online / Offline format</span>
                <div
                  className={styles.segmented}
                  role="group"
                  aria-label="Event format"
                >
                  {(["Offline", "Online", "Hybrid"] as const).map((fmt) => (
                    <button
                      key={fmt}
                      type="button"
                      className={`${styles.segmentedButton} ${values.format === fmt ? styles.segmentedButtonActive : ""}`}
                      disabled={isSubmitting}
                      onClick={() => updateField("format", fmt)}
                    >
                      {fmt}
                    </button>
                  ))}
                </div>
              </div>

              {(values.format === "Offline" || values.format === "Hybrid") && (
                <div className={styles.formGrid2}>
                  <div className={styles.field}>
                    <label
                      htmlFor="event-location-name"
                      className={styles.fieldLabel}
                    >
                      <span>Venue / Room</span>
                    </label>
                    <input
                      id="event-location-name"
                      type="text"
                      className={`${styles.input} ${liveFieldErrors.locationName ? styles.inputError : ""}`}
                      placeholder="e.g. Room B4.12 or Hall A1"
                      value={values.locationName}
                      disabled={isSubmitting}
                      onChange={(e) =>
                        updateField("locationName", e.target.value)
                      }
                    />
                    {liveFieldErrors.locationName && (
                      <p className={styles.fieldError}>
                        {liveFieldErrors.locationName}
                      </p>
                    )}
                  </div>

                  <div className={styles.field}>
                    <label
                      htmlFor="event-location-address"
                      className={styles.fieldLabel}
                    >
                      <span>Campus / Street address (optional)</span>
                    </label>
                    <input
                      id="event-location-address"
                      type="text"
                      className={styles.input}
                      placeholder="227 Nguyen Van Cu, District 5, HCMC"
                      value={values.locationAddress}
                      disabled={isSubmitting}
                      onChange={(e) =>
                        updateField("locationAddress", e.target.value)
                      }
                    />
                  </div>
                </div>
              )}

              {(values.format === "Online" || values.format === "Hybrid") && (
                <div className={styles.field}>
                  <label
                    htmlFor="event-meeting-url"
                    className={styles.fieldLabel}
                  >
                    <span>Online meeting link (HTTPS)</span>
                  </label>
                  <input
                    id="event-meeting-url"
                    type="url"
                    className={`${styles.input} ${liveFieldErrors.meetingUrl ? styles.inputError : ""}`}
                    placeholder="https://meet.google.com/..."
                    value={values.meetingUrl}
                    disabled={isSubmitting}
                    onChange={(e) => updateField("meetingUrl", e.target.value)}
                  />
                  {liveFieldErrors.meetingUrl && (
                    <p className={styles.fieldError}>
                      {liveFieldErrors.meetingUrl}
                    </p>
                  )}
                </div>
              )}

              <div className={styles.formGrid2}>
                <div className={styles.field}>
                  <label
                    htmlFor="event-capacity"
                    className={styles.fieldLabel}
                  >
                    <span>Capacity (optional)</span>
                  </label>
                  <input
                    id="event-capacity"
                    type="number"
                    min={1}
                    max={100000}
                    className={`${styles.input} ${liveFieldErrors.capacity ? styles.inputError : ""}`}
                    placeholder="e.g. 100"
                    value={values.capacity}
                    disabled={isSubmitting}
                    onChange={(e) => updateField("capacity", e.target.value)}
                  />
                  {liveFieldErrors.capacity && (
                    <p className={styles.fieldError}>
                      {liveFieldErrors.capacity}
                    </p>
                  )}
                </div>

                <div className={styles.field}>
                  <label
                    htmlFor="event-deadline"
                    className={styles.fieldLabel}
                  >
                    <span>Registration deadline (optional)</span>
                  </label>
                  <input
                    id="event-deadline"
                    type="datetime-local"
                    className={`${styles.input} ${liveFieldErrors.registrationDeadline ? styles.inputError : ""}`}
                    value={values.deadlineLocal}
                    disabled={isSubmitting || isScheduleLocked}
                    onChange={(e) =>
                      updateField("deadlineLocal", e.target.value)
                    }
                  />
                  {liveFieldErrors.registrationDeadline && (
                    <p className={styles.fieldError}>
                      {liveFieldErrors.registrationDeadline}
                    </p>
                  )}
                </div>
              </div>

              <div className={styles.field}>
                <label
                  htmlFor="event-registration-url"
                  className={styles.fieldLabel}
                >
                  <span>External registration form URL (optional HTTPS)</span>
                </label>
                <input
                  id="event-registration-url"
                  type="url"
                  className={`${styles.input} ${liveFieldErrors.registrationUrl ? styles.inputError : ""}`}
                  placeholder="https://forms.gle/..."
                  value={values.registrationUrl}
                  disabled={isSubmitting}
                  onChange={(e) =>
                    updateField("registrationUrl", e.target.value)
                  }
                />
                {liveFieldErrors.registrationUrl && (
                  <p className={styles.fieldError}>
                    {liveFieldErrors.registrationUrl}
                  </p>
                )}
              </div>
            </div>
          </section>

          {/* Section 3: Tags & DRL */}
          <section className={styles.card} aria-labelledby="sec-tags-drl">
            <h2 id="sec-tags-drl" className={styles.sectionTitle}>
              Tags &amp; ĐRL
            </h2>

            <div className="mt-4 grid gap-4">
              <div className={styles.field}>
                <span className={styles.fieldLabel}>Tags (multi-select)</span>
                <div className={styles.tagGrid}>
                  {selectableTags.map((tag) => {
                    const active = values.tagIds.includes(tag.id);
                    return (
                      <button
                        key={tag.id}
                        type="button"
                        aria-pressed={active}
                        className={`${styles.tagChipToggle} ${active ? styles.tagChipToggleActive : ""}`}
                        disabled={isSubmitting}
                        onClick={() => {
                          const next = active
                            ? values.tagIds.filter((id) => id !== tag.id)
                            : [...values.tagIds, tag.id];
                          updateField("tagIds", next);
                        }}
                      >
                        {tag.name}
                      </button>
                    );
                  })}
                </div>
                <p className={styles.hint}>
                  Online/Offline/Hybrid format is derived automatically from
                  venue &amp; meeting link above.
                </p>
                {liveFieldErrors.tagIds && (
                  <p className={styles.fieldError}>{liveFieldErrors.tagIds}</p>
                )}
              </div>

              <div className={styles.drlBox}>
                <label className={styles.drlToggleRow}>
                  <input
                    type="checkbox"
                    className="sr-only"
                    checked={values.hasDrl}
                    disabled={isSubmitting}
                    onChange={(e) => {
                      const nextOn = e.target.checked;
                      setValues((prev) => ({
                        ...prev,
                        hasDrl: nextOn,
                        drlCategory: nextOn ? prev.drlCategory : "",
                        drlPoints: nextOn ? prev.drlPoints : "",
                      }));
                      clearFieldError("drlCategory");
                      clearFieldError("drlPoints");
                      clearFieldError("tagIds");
                    }}
                  />
                  <span
                    className={`${styles.switchTrack} ${values.hasDrl ? styles.switchTrackOn : ""}`}
                    aria-hidden="true"
                  >
                    <span
                      className={`${styles.switchThumb} ${values.hasDrl ? styles.switchThumbOn : ""}`}
                    />
                  </span>
                  <span>This event gives ĐRL (Điểm Rèn Luyện)</span>
                </label>

                {values.hasDrl && (
                  <div className="grid gap-3">
                    <div className={styles.field}>
                      <span className={styles.fieldLabel}>
                        <span>
                          ĐRL Category &amp; Subcategory (QĐ 1028/QĐ-KHTN){" "}
                          <span className={styles.requiredMark}>*</span>
                        </span>
                      </span>
                      <DrlCategoryPicker
                        value={values.drlCategory}
                        disabled={isSubmitting}
                        hasError={Boolean(liveFieldErrors.drlCategory)}
                        onSelect={(sub) => {
                          setValues((prev) => ({
                            ...prev,
                            drlCategory: sub.code,
                            drlPoints: String(sub.defaultPoints),
                          }));
                          clearFieldError("drlCategory");
                          clearFieldError("drlPoints");
                        }}
                      />
                      {selectedDrlSub && selectedDrlSection && (
                        <p className={styles.hint}>
                          <strong>
                            Mục {selectedDrlSection.section} ·{" "}
                            {selectedDrlSub.code}
                          </strong>{" "}
                          ({selectedDrlSub.criterionLabel}):{" "}
                          {selectedDrlSub.titleEn} · Max section cap:{" "}
                          {selectedDrlSection.maxSectionPoints} pts.
                        </p>
                      )}
                      {liveFieldErrors.drlCategory && (
                        <p className={styles.fieldError}>
                          {liveFieldErrors.drlCategory}
                        </p>
                      )}
                    </div>

                    <div className={styles.field}>
                      <label
                        htmlFor="event-drl-points"
                        className={styles.fieldLabel}
                      >
                        <span>
                          Points value{" "}
                          <span className={styles.requiredMark}>*</span>
                        </span>
                        {selectedDrlSection && (
                          <span className={styles.hint}>
                            Max {selectedDrlSection.maxSectionPoints} pts for Mục{" "}
                            {selectedDrlSection.section}
                          </span>
                        )}
                      </label>
                      <input
                        id="event-drl-points"
                        type="number"
                        min={1}
                        max={selectedDrlSection?.maxSectionPoints ?? 30}
                        className={`${styles.input} ${liveFieldErrors.drlPoints ? styles.inputError : ""}`}
                        placeholder="e.g. 5"
                        value={values.drlPoints}
                        disabled={isSubmitting}
                        onChange={(e) =>
                          updateField("drlPoints", e.target.value)
                        }
                      />
                      {selectedDrlSub && selectedDrlSub.pointOptions.length > 1 && (
                        <div className={styles.presetRow}>
                          {selectedDrlSub.pointOptions.map((opt) => {
                            const active =
                              Number(values.drlPoints) === opt.points;
                            return (
                              <button
                                key={opt.label}
                                type="button"
                                className={`${styles.presetChip} ${active ? styles.presetChipActive : ""}`}
                                onClick={() =>
                                  updateField("drlPoints", String(opt.points))
                                }
                              >
                                {opt.label}
                              </button>
                            );
                          })}
                        </div>
                      )}
                      {liveFieldErrors.drlPoints && (
                        <p className={styles.fieldError}>
                          {liveFieldErrors.drlPoints}
                        </p>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* Optional initial Media & Resources on Create */}
          {mode === "create" && (
            <section className={styles.card} aria-labelledby="sec-resources">
              <h2 id="sec-resources" className={styles.sectionTitle}>
                Media &amp; resources (optional)
              </h2>
              <p className={styles.sectionDesc}>
                Attach slides (PDF), photos (JPEG/PNG/WebP), or external HTTPS
                resource links. You can also manage these after saving.
              </p>

              <div className="mt-4 grid gap-3">
                <div className={styles.formGrid2}>
                  <div className={styles.field}>
                    <label
                      htmlFor="staged-res-type"
                      className={styles.fieldLabel}
                    >
                      Resource type
                    </label>
                    <select
                      id="staged-res-type"
                      className={styles.select}
                      value={resType}
                      onChange={(e) =>
                        setResType(e.target.value as EventResourceType)
                      }
                    >
                      <option value="slides">Slides (PDF or link)</option>
                      <option value="photos">Photo (Image or album link)</option>
                      <option value="video">Video link</option>
                      <option value="recap">Recap notes / link</option>
                      <option value="link">External link</option>
                      <option value="other">Other resource</option>
                    </select>
                  </div>

                  <div className={styles.field}>
                    <label
                      htmlFor="staged-res-title"
                      className={styles.fieldLabel}
                    >
                      Title
                    </label>
                    <input
                      id="staged-res-title"
                      type="text"
                      className={styles.input}
                      placeholder="e.g. Workshop Slide Deck"
                      value={resTitle}
                      onChange={(e) => setResTitle(e.target.value)}
                    />
                  </div>
                </div>

                <div className="flex flex-wrap gap-2 items-end">
                  <div className={`${styles.field} flex-1 min-w-[220px]`}>
                    <label
                      htmlFor="staged-res-url"
                      className={styles.fieldLabel}
                    >
                      URL or uploaded file
                    </label>
                    <input
                      id="staged-res-url"
                      type="text"
                      className={styles.input}
                      placeholder="https://... or upload a file"
                      value={resUrl}
                      onChange={(e) => setResUrl(e.target.value)}
                    />
                  </div>

                  {(resType === "photos" || resType === "slides") && (
                    <>
                      <input
                        ref={resourceFileInputRef}
                        type="file"
                        accept={
                          resType === "photos"
                            ? "image/jpeg,image/png,image/webp"
                            : "application/pdf"
                        }
                        className="sr-only"
                        onChange={(e) => {
                          const f = e.currentTarget.files?.[0];
                          if (f) void handleStageResourceFile(f);
                          e.currentTarget.value = "";
                        }}
                      />
                      <button
                        type="button"
                        className={styles.button}
                        disabled={isUploadingResource}
                        onClick={() => resourceFileInputRef.current?.click()}
                      >
                        {isUploadingResource
                          ? "Uploading..."
                          : resType === "photos"
                            ? "Upload photo"
                            : "Upload PDF"}
                      </button>
                    </>
                  )}

                  <button
                    type="button"
                    className={styles.button}
                    onClick={handleAddStagedResource}
                  >
                    Add resource
                  </button>
                </div>

                {resError && <p className={styles.fieldError}>{resError}</p>}

                {stagedResources.length > 0 && (
                  <div className="grid gap-2 pt-1">
                    {stagedResources.map((item) => (
                      <div key={item.tempId} className={styles.resourceItemRow}>
                        <div className="min-w-0">
                          <span className="text-xs font-bold uppercase text-[#505965]">
                            {item.resourceType}
                          </span>
                          <div className="text-sm font-bold text-[#1f2328] truncate">
                            {item.title}
                          </div>
                          <div className="text-xs text-[#505965] truncate">
                            {item.url}
                          </div>
                        </div>
                        <button
                          type="button"
                          className={`${styles.button} ${styles.smallButton} ${styles.dangerOutlineButton}`}
                          onClick={() =>
                            setStagedResources((prev) =>
                              prev.filter((r) => r.tempId !== item.tempId),
                            )
                          }
                        >
                          Remove
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>
          )}

          {/* Action Buttons */}
          <div className={styles.formActions}>
            <button
              type="button"
              className={styles.button}
              disabled={isSubmitting}
              onClick={handleCancelAction}
            >
              Cancel
            </button>

            {!isEditingPublished && (
              <button
                type="submit"
                className={styles.button}
                disabled={isSubmitting || isUploadingBanner}
              >
                {isSubmitting ? "Saving..." : "Save as draft"}
              </button>
            )}

            {isEditingPublished ? (
              <button
                type="submit"
                className={`${styles.button} ${styles.primaryButton}`}
                disabled={isSubmitting || isUploadingBanner}
              >
                {isSubmitting ? "Saving changes..." : "Save changes"}
              </button>
            ) : (
              <button
                type="button"
                className={`${styles.button} ${styles.primaryButton}`}
                disabled={isSubmitting || isUploadingBanner}
                onClick={() => {
                  if (runClientValidation("publish")) {
                    setIsPublishConfirmOpen(true);
                  }
                }}
              >
                Publish
              </button>
            )}
          </div>
        </form>

        {/* Right sticky live feed preview */}
        <aside className={styles.previewColumn} aria-label="Live card preview">
          <div className={styles.previewHeader}>
            <h2 className={styles.sectionTitle}>Live preview</h2>
            <span className="text-xs text-[#505965]">As it appears in the feed</span>
          </div>

          <article className={styles.previewCard}>
            <div className={styles.previewBanner}>
              {values.bannerUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={values.bannerUrl} alt="Event banner preview" />
              ) : (
                <span>Event banner</span>
              )}
            </div>
            <div className={styles.previewBody}>
              <div className={styles.previewTopBadges}>
                <StatusBadge tone="upcoming" shape="label">
                  {initialEvent?.publicationStatus === "draft" || mode === "create"
                    ? "Upcoming"
                    : "Published"}
                </StatusBadge>
                <StatusBadge>{values.format}</StatusBadge>
              </div>

              <h3 className={styles.previewTitle}>
                {values.title.trim() || "Event title"}
              </h3>

              <p className={styles.previewMeta}>
                {formatEventDateLabel(previewStartIso)} ·{" "}
                {formatEventTimeRange(previewStartIso, previewEndIso)}
                <br />
                {previewLocation}
              </p>

              <div className={styles.previewTags}>
                {previewTags.map((t) => (
                  <span
                    key={t.id}
                    className="rounded-full border border-[#d3d7dd] bg-[#eceef1] px-2.5 py-0.5 text-xs font-semibold text-[#343a41]"
                  >
                    {t.name}
                  </span>
                ))}
                {values.hasDrl && (
                  <span className="rounded-full border border-[#b45309] bg-[#b45309] px-2.5 py-0.5 text-xs font-semibold text-white">
                    {formatDrlBadgeText(
                      values.drlCategory || null,
                      values.drlPoints ? Number(values.drlPoints) : null,
                    )}
                  </span>
                )}
              </div>

              <div className={styles.previewFooter}>
                <div className={styles.previewClub}>
                  <span className={styles.clubInitials} aria-hidden="true">
                    {getClubInitials(previewClubName)}
                  </span>
                  <span className="truncate">{previewClubName}</span>
                </div>
                <span className="rounded-lg bg-[#003f88] px-3 py-1.5 text-xs font-bold text-white">
                  Register
                </span>
              </div>
            </div>
          </article>
        </aside>
      </div>

      <DiscardChangesDialog
        isOpen={isDiscardOpen}
        onKeepEditing={() => {
          setIsDiscardOpen(false);
          setPendingHref(null);
        }}
        onDiscard={() => {
          setIsDiscardOpen(false);
          const targetHref = pendingHref;
          setPendingHref(null);
          if (targetHref) {
            router.push(targetHref);
          } else if (onCancelEdit) {
            onCancelEdit();
          } else {
            router.push(backHref);
          }
        }}
      />

      <PublishConfirmDialog
        isOpen={isPublishConfirmOpen}
        isSubmitting={isSubmitting}
        title={values.title.trim() || "Untitled event"}
        clubName={previewClubName}
        startIso={previewStartIso}
        endIso={previewEndIso}
        locationSummary={previewLocation}
        tags={previewTags.map((t) => t.name)}
        hasDrl={values.hasDrl}
        drlCategory={values.drlCategory || null}
        drlPoints={values.drlPoints ? Number(values.drlPoints) : null}
        onClose={() => setIsPublishConfirmOpen(false)}
        onConfirm={() => void submitForm("publish")}
      />
    </div>
  );
}
