"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { getDrlSubcategory } from "@/lib/events/drl";
import { formatEventDateFull } from "@/lib/events/format";
import {
  buildPreviewEventDetail,
  buildPreviewEventSummary,
  derivePreviewFormat,
  evaluateFeedReadiness,
  localInputToIso,
  toDatetimeLocalValue,
} from "@/lib/feed/validation";
import type {
  FeedReviewDetailDto,
  FeedReviewEditableDraft,
} from "@/lib/feed/types";
import EventCard from "../events/EventCard";
import EventDetailPreview from "../events/EventDetailPreview";
import DrlCategoryPicker from "../organizer/DrlCategoryPicker";
import orgStyles from "../organizer/Organizer.module.css";
import adminStyles from "./AdminDashboard.module.css";
import styles from "./FeedReview.module.css";

export type RightPaneMode = "detail" | "compact" | "edit";

interface FeedPreviewEditorPaneProps {
  detail: FeedReviewDetailDto;
  draft: FeedReviewEditableDraft;
  mode: RightPaneMode;
  isDirty: boolean;
  isBusy: boolean;
  errorBanner: string | null;
  onModeChange: (mode: RightPaneMode) => void;
  onDraftChange: (updater: (prev: FeedReviewEditableDraft) => FeedReviewEditableDraft) => void;
  onSaveEdits: () => void;
  onApprove: (publishMode: "publish" | "draft") => void;
  onReject: (reason: string) => void;
  onRestore: () => void;
}

const REJECT_PRESETS = [
  "Not an event announcement",
  "Event has already passed",
  "Duplicate of an existing event",
  "Insufficient event details",
] as const;

export default function FeedPreviewEditorPane({
  detail,
  draft,
  mode,
  isDirty,
  isBusy,
  errorBanner,
  onModeChange,
  onDraftChange,
  onSaveEdits,
  onApprove,
  onReject,
  onRestore,
}: FeedPreviewEditorPaneProps) {
  const [rejectOpen, setRejectOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState("");
  const rejectDialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = rejectDialogRef.current;
    if (!dialog) return;
    if (rejectOpen) {
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [rejectOpen]);

  const isLocked = detail.reviewStatus === "approved";
  const readiness = useMemo(
    () =>
      evaluateFeedReadiness({
        isEvent: draft.isEvent,
        title: draft.title,
        bannerUrl: draft.bannerUrl,
        startAt: draft.startAt,
        endAt: draft.endAt,
        registrationDeadline: draft.registrationDeadline,
        meetingUrl: draft.meetingUrl,
        registrationUrl: draft.registrationUrl,
        capacity: draft.capacity,
        drlCategory: draft.drlCategory,
        drlPoints: draft.drlPoints,
      }),
    [draft],
  );

  const hasMissingSchedule =
    !draft.startAt.trim() ||
    !draft.endAt.trim() ||
    Number.isNaN(new Date(draft.startAt).getTime()) ||
    Number.isNaN(new Date(draft.endAt).getTime());

  const previewSummary = useMemo(
    () =>
      buildPreviewEventSummary(draft, {
        id: detail.id,
        clubs: detail.clubs,
        tags: detail.tags,
        eventType: draft.eventType,
      }),
    [detail.clubs, detail.id, detail.tags, draft],
  );

  const previewDetail = useMemo(
    () =>
      buildPreviewEventDetail(draft, {
        id: detail.id,
        clubs: detail.clubs,
        tags: detail.tags,
        eventType: draft.eventType,
        createdAt: detail.createdAt,
        updatedAt: detail.updatedAt,
      }),
    [detail.clubs, detail.createdAt, detail.id, detail.tags, detail.updatedAt, draft],
  );

  function applyQuickEndOffset(hours: number) {
    const start = draft.startAt ? new Date(draft.startAt) : null;
    if (!start || Number.isNaN(start.getTime())) return;
    const end = new Date(start.getTime() + hours * 3_600_000);
    onDraftChange((prev) => ({ ...prev, endAt: end.toISOString() }));
  }

  function applyEndOfStartDay() {
    const startLocal = toDatetimeLocalValue(draft.startAt);
    if (!startLocal) return;
    const datePart = startLocal.slice(0, 10);
    const iso = localInputToIso(`${datePart}T23:59`);
    if (iso) {
      onDraftChange((prev) => ({ ...prev, endAt: iso }));
    }
  }

  const hasDrl = Boolean(draft.drlCategory || draft.drlPoints.trim());
  const selectedClubName =
    detail.clubs.find((c) => c.id === draft.clubId)?.name ??
    "HCMUS Campus (No club)";

  return (
    <>
      <div className={styles.rightPaneHeader}>
        <div
          className={styles.segmented}
          role="tablist"
          aria-label="Event preview and edit modes"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === "detail"}
            className={`${styles.segmentBtn} ${
              mode === "detail" ? styles.segmentBtnActive : ""
            }`}
            onClick={() => onModeChange("detail")}
          >
            Detail Preview
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "compact"}
            className={`${styles.segmentBtn} ${
              mode === "compact" ? styles.segmentBtnActive : ""
            }`}
            onClick={() => onModeChange("compact")}
          >
            Compact Preview
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "edit"}
            className={`${styles.segmentBtn} ${
              mode === "edit" ? styles.segmentBtnActive : ""
            }`}
            onClick={() => onModeChange("edit")}
          >
            <span>Edit Fields</span>
            {readiness.issues.length > 0 && (
              <span className={styles.segmentBadge}>
                {readiness.issues.length}
              </span>
            )}
          </button>
        </div>

        <span className="text-xs font-semibold text-[#505965]">
          Format: <strong>{derivePreviewFormat(draft)}</strong>
        </span>
      </div>

      <div className={styles.rightPaneScroll}>
        {errorBanner && (
          <div role="alert" className={adminStyles.errorBanner}>
            <span>{errorBanner}</span>
          </div>
        )}

        {detail.reviewStatus === "approved" && (
          <div className={styles.successBox}>
            <div>
              <strong>Approved into Fomous</strong>
              {detail.publishedEventStatus === "draft"
                ? " as a Draft event."
                : " and Published to the live student feed."}
            </div>
            <div className="flex flex-wrap gap-2">
              {detail.publishedEventSlug &&
                detail.publishedEventStatus === "published" && (
                  <Link
                    href={`/events/${detail.publishedEventSlug}`}
                    className={styles.miniBtn}
                  >
                    View Live Event ↗
                  </Link>
                )}
              {detail.publishedEventId && (
                <Link
                  href={`/organizer/events/${detail.publishedEventId}`}
                  className={styles.miniBtn}
                >
                  Manage Event
                </Link>
              )}
            </div>
          </div>
        )}

        {detail.reviewStatus === "rejected" && (
          <div className={styles.dangerBox}>
            <div>
              <strong>Disapproved</strong>
              {detail.reviewNote ? ` — ${detail.reviewNote}` : ""}
            </div>
            <button
              type="button"
              className={adminStyles.button}
              disabled={isBusy}
              onClick={onRestore}
            >
              Restore to Pending
            </button>
          </div>
        )}

        {detail.duplicates.length > 0 && (
          <div className={styles.warningBox} role="status">
            <strong>Possible duplicate(s) already in Fomous:</strong>
            <ul className="m-0 pl-4 text-xs grid gap-1">
              {detail.duplicates.map((dup) => (
                <li key={dup.id}>
                  <Link
                    href={`/organizer/events/${dup.id}`}
                    className="font-semibold text-[#003f88] underline"
                  >
                    {dup.title}
                  </Link>{" "}
                  ({dup.publicationStatus} · {formatEventDateFull(dup.startAt)})
                </li>
              ))}
            </ul>
          </div>
        )}

        {!readiness.isReady && !isLocked && (
          <div className={styles.warningBox} role="status">
            <div className="flex flex-wrap justify-between items-center gap-2">
              <strong>
                {readiness.issues.length} item(s) needed before approval:
              </strong>
              {mode !== "edit" && (
                <button
                  type="button"
                  className={styles.miniBtn}
                  onClick={() => onModeChange("edit")}
                >
                  Fix in Edit Fields
                </button>
              )}
            </div>
            <ul className="m-0 pl-4 text-xs grid gap-0.5">
              {readiness.issues.map((issue) => (
                <li key={`${issue.code}-${issue.field}`}>{issue.message}</li>
              ))}
            </ul>
          </div>
        )}

        {mode === "detail" && (
          <EventDetailPreview
            event={previewDetail}
            hasMissingSchedule={hasMissingSchedule}
            onRequestEdit={isLocked ? undefined : () => onModeChange("edit")}
          />
        )}

        {mode === "compact" && (
          <div className={styles.compactPreviewWrap}>
            <div className={styles.compactCardFrame}>
              <EventCard event={previewSummary} previewMode />
            </div>
            <div className={styles.compactMetaBox}>
              <div>
                <strong>Generated slug:</strong>{" "}
                <code>{previewSummary.slug}</code>
              </div>
              <div>
                <strong>Host attribution:</strong> {selectedClubName}
              </div>
              <div>
                <strong>Registration URL:</strong>{" "}
                {draft.registrationUrl.trim() || "Internal Fomous registration"}
              </div>
              <div>
                <strong>Meeting URL:</strong>{" "}
                {draft.meetingUrl.trim() || "None"}
              </div>
            </div>
          </div>
        )}

        {mode === "edit" && (
          <div className={styles.editorGrid}>
            <div className={orgStyles.field}>
              <label htmlFor="feed-edit-title" className={orgStyles.fieldLabel}>
                <span>
                  Event Title <span className={orgStyles.requiredMark}>*</span>
                </span>
              </label>
              <input
                id="feed-edit-title"
                type="text"
                disabled={isLocked}
                className={`${orgStyles.input} ${
                  readiness.fieldErrors.title ? orgStyles.inputError : ""
                }`}
                value={draft.title}
                onChange={(e) => {
                  const val = e.currentTarget.value;
                  onDraftChange((prev) => ({ ...prev, title: val }));
                }}
              />
              {readiness.fieldErrors.title && (
                <span className={orgStyles.fieldError}>
                  {readiness.fieldErrors.title}
                </span>
              )}
            </div>

            <div className={styles.editorTwoCol}>
              <div className={orgStyles.field}>
                <label
                  htmlFor="feed-edit-club"
                  className={orgStyles.fieldLabel}
                >
                  Host Club Attribution
                </label>
                <select
                  id="feed-edit-club"
                  disabled={isLocked}
                  className={orgStyles.select}
                  value={draft.clubId}
                  onChange={(e) => {
                    const val = e.currentTarget.value;
                    onDraftChange((prev) => ({ ...prev, clubId: val }));
                  }}
                >
                  <option value="">HCMUS Campus (No specific club)</option>
                  {detail.clubs.map((club) => (
                    <option key={club.id} value={club.id}>
                      {club.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className={orgStyles.field}>
                <label
                  htmlFor="feed-edit-type"
                  className={orgStyles.fieldLabel}
                >
                  Extracted Category
                </label>
                <select
                  id="feed-edit-type"
                  disabled={isLocked}
                  className={orgStyles.select}
                  value={draft.eventType ?? ""}
                  onChange={(e) => {
                    const val = e.currentTarget.value || null;
                    onDraftChange((prev) => ({ ...prev, eventType: val }));
                  }}
                >
                  <option value="">Unspecified</option>
                  <option value="seminar">Seminar</option>
                  <option value="workshop">Workshop</option>
                  <option value="webinar">Webinar</option>
                  <option value="competition">Competition</option>
                  <option value="application">Application</option>
                </select>
              </div>
            </div>

            <div className={orgStyles.field}>
              <label
                htmlFor="feed-edit-description"
                className={orgStyles.fieldLabel}
              >
                Description
              </label>
              <textarea
                id="feed-edit-description"
                disabled={isLocked}
                rows={5}
                className={orgStyles.textarea}
                value={draft.description}
                onChange={(e) => {
                  const val = e.currentTarget.value;
                  onDraftChange((prev) => ({ ...prev, description: val }));
                }}
              />
            </div>

            <div className={styles.editorTwoCol}>
              <div className={orgStyles.field}>
                <label
                  htmlFor="feed-edit-start"
                  className={orgStyles.fieldLabel}
                >
                  <span>
                    Start Date &amp; Time (GMT+7){" "}
                    <span className={orgStyles.requiredMark}>*</span>
                  </span>
                </label>
                <input
                  id="feed-edit-start"
                  type="datetime-local"
                  disabled={isLocked}
                  className={`${orgStyles.input} ${
                    readiness.fieldErrors.startAt ? orgStyles.inputError : ""
                  }`}
                  value={toDatetimeLocalValue(draft.startAt)}
                  onChange={(e) => {
                    const iso = localInputToIso(e.currentTarget.value);
                    onDraftChange((prev) => ({
                      ...prev,
                      startAt: iso ?? "",
                    }));
                  }}
                />
                {readiness.fieldErrors.startAt && (
                  <span className={orgStyles.fieldError}>
                    {readiness.fieldErrors.startAt}
                  </span>
                )}
              </div>

              <div className={orgStyles.field}>
                <label
                  htmlFor="feed-edit-end"
                  className={orgStyles.fieldLabel}
                >
                  <span>
                    End Date &amp; Time (GMT+7){" "}
                    <span className={orgStyles.requiredMark}>*</span>
                  </span>
                </label>
                <input
                  id="feed-edit-end"
                  type="datetime-local"
                  disabled={isLocked}
                  className={`${orgStyles.input} ${
                    readiness.fieldErrors.endAt ? orgStyles.inputError : ""
                  }`}
                  value={toDatetimeLocalValue(draft.endAt)}
                  onChange={(e) => {
                    const iso = localInputToIso(e.currentTarget.value);
                    onDraftChange((prev) => ({
                      ...prev,
                      endAt: iso ?? "",
                    }));
                  }}
                />
                {!isLocked && draft.startAt && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    <button
                      type="button"
                      className={styles.miniBtn}
                      onClick={() => applyQuickEndOffset(2)}
                    >
                      +2h
                    </button>
                    <button
                      type="button"
                      className={styles.miniBtn}
                      onClick={() => applyQuickEndOffset(3)}
                    >
                      +3h
                    </button>
                    <button
                      type="button"
                      className={styles.miniBtn}
                      onClick={applyEndOfStartDay}
                    >
                      End of day
                    </button>
                  </div>
                )}
                {readiness.fieldErrors.endAt && (
                  <span className={orgStyles.fieldError}>
                    {readiness.fieldErrors.endAt}
                  </span>
                )}
              </div>
            </div>

            <div className={styles.editorTwoCol}>
              <div className={orgStyles.field}>
                <label
                  htmlFor="feed-edit-deadline"
                  className={orgStyles.fieldLabel}
                >
                  Registration Deadline (GMT+7)
                </label>
                <input
                  id="feed-edit-deadline"
                  type="datetime-local"
                  disabled={isLocked}
                  className={`${orgStyles.input} ${
                    readiness.fieldErrors.registrationDeadline
                      ? orgStyles.inputError
                      : ""
                  }`}
                  value={toDatetimeLocalValue(draft.registrationDeadline)}
                  onChange={(e) => {
                    const iso = localInputToIso(e.currentTarget.value);
                    onDraftChange((prev) => ({
                      ...prev,
                      registrationDeadline: iso ?? "",
                    }));
                  }}
                />
                {readiness.fieldErrors.registrationDeadline && (
                  <span className={orgStyles.fieldError}>
                    {readiness.fieldErrors.registrationDeadline}
                  </span>
                )}
              </div>

              <div className={orgStyles.field}>
                <label
                  htmlFor="feed-edit-capacity"
                  className={orgStyles.fieldLabel}
                >
                  Capacity (optional)
                </label>
                <input
                  id="feed-edit-capacity"
                  type="number"
                  min={1}
                  disabled={isLocked}
                  className={orgStyles.input}
                  placeholder="Unlimited"
                  value={draft.capacity}
                  onChange={(e) => {
                    const val = e.currentTarget.value;
                    onDraftChange((prev) => ({ ...prev, capacity: val }));
                  }}
                />
              </div>
            </div>

            <div className={styles.editorTwoCol}>
              <div className={orgStyles.field}>
                <label
                  htmlFor="feed-edit-loc-name"
                  className={orgStyles.fieldLabel}
                >
                  Venue / Room Name
                </label>
                <input
                  id="feed-edit-loc-name"
                  type="text"
                  disabled={isLocked}
                  className={orgStyles.input}
                  placeholder="e.g., Hall I, 227 Nguyễn Văn Cừ"
                  value={draft.locationName}
                  onChange={(e) => {
                    const val = e.currentTarget.value;
                    onDraftChange((prev) => ({ ...prev, locationName: val }));
                  }}
                />
              </div>

              <div className={orgStyles.field}>
                <label
                  htmlFor="feed-edit-loc-addr"
                  className={orgStyles.fieldLabel}
                >
                  Location Address
                </label>
                <input
                  id="feed-edit-loc-addr"
                  type="text"
                  disabled={isLocked}
                  className={orgStyles.input}
                  placeholder="Optional street / campus address"
                  value={draft.locationAddress}
                  onChange={(e) => {
                    const val = e.currentTarget.value;
                    onDraftChange((prev) => ({
                      ...prev,
                      locationAddress: val,
                    }));
                  }}
                />
              </div>
            </div>

            <div className={styles.editorTwoCol}>
              <div className={orgStyles.field}>
                <label
                  htmlFor="feed-edit-reg-url"
                  className={orgStyles.fieldLabel}
                >
                  External Registration URL
                </label>
                <input
                  id="feed-edit-reg-url"
                  type="url"
                  disabled={isLocked}
                  className={`${orgStyles.input} ${
                    readiness.fieldErrors.registrationUrl
                      ? orgStyles.inputError
                      : ""
                  }`}
                  placeholder="https://forms.gle/..."
                  value={draft.registrationUrl}
                  onChange={(e) => {
                    const val = e.currentTarget.value;
                    onDraftChange((prev) => ({
                      ...prev,
                      registrationUrl: val,
                    }));
                  }}
                />
                {readiness.fieldErrors.registrationUrl && (
                  <span className={orgStyles.fieldError}>
                    {readiness.fieldErrors.registrationUrl}
                  </span>
                )}
              </div>

              <div className={orgStyles.field}>
                <label
                  htmlFor="feed-edit-meet-url"
                  className={orgStyles.fieldLabel}
                >
                  Online Meeting URL
                </label>
                <input
                  id="feed-edit-meet-url"
                  type="url"
                  disabled={isLocked}
                  className={`${orgStyles.input} ${
                    readiness.fieldErrors.meetingUrl ? orgStyles.inputError : ""
                  }`}
                  placeholder="https://meet.google.com/..."
                  value={draft.meetingUrl}
                  onChange={(e) => {
                    const val = e.currentTarget.value;
                    onDraftChange((prev) => ({ ...prev, meetingUrl: val }));
                  }}
                />
                {readiness.fieldErrors.meetingUrl && (
                  <span className={orgStyles.fieldError}>
                    {readiness.fieldErrors.meetingUrl}
                  </span>
                )}
              </div>
            </div>

            <div className={orgStyles.field}>
              <label
                htmlFor="feed-edit-banner"
                className={orgStyles.fieldLabel}
              >
                Banner Image URL (click &ldquo;Set as Banner&rdquo; on any left
                image or paste an https:// URL)
              </label>
              <input
                id="feed-edit-banner"
                type="url"
                disabled={isLocked}
                className={`${orgStyles.input} ${
                  readiness.fieldErrors.bannerUrl ? orgStyles.inputError : ""
                }`}
                placeholder="https://..."
                value={draft.bannerUrl}
                onChange={(e) => {
                  const val = e.currentTarget.value;
                  onDraftChange((prev) => ({ ...prev, bannerUrl: val }));
                }}
              />
              {readiness.fieldErrors.bannerUrl && (
                <span className={orgStyles.fieldError}>
                  {readiness.fieldErrors.bannerUrl}
                </span>
              )}
            </div>

            <div className={orgStyles.field}>
              <span className={orgStyles.fieldLabel}>Event Tags</span>
              <div className={styles.tagChipsWrap}>
                {detail.tags
                  .filter((t) => t.slug !== "drl")
                  .map((tag) => {
                    const selected = draft.tagIds.includes(tag.id);
                    return (
                      <button
                        key={tag.id}
                        type="button"
                        disabled={isLocked}
                        aria-pressed={selected}
                        className={`${styles.tagChipToggle} ${
                          selected ? styles.tagChipToggleActive : ""
                        }`}
                        onClick={() =>
                          onDraftChange((prev) => ({
                            ...prev,
                            tagIds: selected
                              ? prev.tagIds.filter((id) => id !== tag.id)
                              : [...prev.tagIds, tag.id],
                          }))
                        }
                      >
                        {tag.name}
                      </button>
                    );
                  })}
              </div>
            </div>

            {/* Điểm Rèn Luyện */}
            <div className={styles.metaCard}>
              <div className={styles.sectionHeadingRow}>
                <span className="text-sm font-bold text-[#1f2328]">
                  Điểm Rèn Luyện (Decision 1028/QĐ-KHTN)
                </span>
                {hasDrl && !isLocked && (
                  <button
                    type="button"
                    className={styles.miniBtn}
                    onClick={() =>
                      onDraftChange((prev) => ({
                        ...prev,
                        drlCategory: "",
                        drlPoints: "",
                      }))
                    }
                  >
                    Clear ĐRL
                  </button>
                )}
              </div>
              <div className={orgStyles.field}>
                <span className={orgStyles.fieldLabel}>ĐRL Subcategory</span>
                <DrlCategoryPicker
                  value={draft.drlCategory}
                  disabled={isLocked}
                  hasError={Boolean(readiness.fieldErrors.drlCategory)}
                  onSelect={(sub) =>
                    onDraftChange((prev) => ({
                      ...prev,
                      drlCategory: sub.code,
                      drlPoints:
                        prev.drlPoints || String(sub.defaultPoints),
                    }))
                  }
                />
              </div>
              {draft.drlCategory && (
                <div className={orgStyles.field}>
                  <label
                    htmlFor="feed-edit-drl-points"
                    className={orgStyles.fieldLabel}
                  >
                    ĐRL Points (
                    {getDrlSubcategory(draft.drlCategory)?.minPoints ?? 1}–
                    {getDrlSubcategory(draft.drlCategory)?.maxPoints ?? 30})
                  </label>
                  <input
                    id="feed-edit-drl-points"
                    type="number"
                    min={1}
                    max={30}
                    disabled={isLocked}
                    className={orgStyles.input}
                    value={draft.drlPoints}
                    onChange={(e) => {
                      const val = e.currentTarget.value;
                      onDraftChange((prev) => ({ ...prev, drlPoints: val }));
                    }}
                  />
                </div>
              )}
              {(readiness.fieldErrors.drlCategory ||
                readiness.fieldErrors.drlPoints) && (
                <span className={orgStyles.fieldError}>
                  {readiness.fieldErrors.drlCategory ||
                    readiness.fieldErrors.drlPoints}
                </span>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Sticky Bottom Decision Bar */}
      <div className={styles.decisionBar}>
        <div>
          {isLocked ? (
            <span className={styles.readinessReady}>Approved</span>
          ) : readiness.isReady ? (
            <span className={styles.readinessReady}>Ready to approve</span>
          ) : (
            <span className={styles.readinessWarn}>
              {readiness.issues.length} issue(s) to resolve
            </span>
          )}
        </div>

        {!isLocked && (
          <div className={styles.decisionActions}>
            <button
              type="button"
              className={adminStyles.button}
              disabled={!isDirty || isBusy}
              onClick={onSaveEdits}
            >
              {isBusy ? "Saving…" : "Save Edits"}
            </button>

            {detail.reviewStatus !== "rejected" && (
              <button
                type="button"
                className={`${adminStyles.button} ${adminStyles.dangerButton}`}
                disabled={isBusy}
                onClick={() => {
                  setRejectReason("");
                  setRejectOpen(true);
                }}
              >
                Disapprove
              </button>
            )}

            <button
              type="button"
              className={adminStyles.button}
              disabled={!readiness.isReady || isBusy}
              onClick={() => onApprove("draft")}
            >
              Approve as Draft
            </button>

            <button
              type="button"
              className={`${adminStyles.button} ${adminStyles.primaryButton}`}
              disabled={!readiness.isReady || isBusy}
              onClick={() => onApprove("publish")}
            >
              Approve &amp; Publish
            </button>
          </div>
        )}
      </div>

      {/* Native Disapprove Confirmation Dialog */}
      <dialog
        ref={rejectDialogRef}
        className={styles.nativeDialog}
        aria-label="Disapprove extracted item"
        onClose={() => setRejectOpen(false)}
        onClick={(e) => {
          if (e.target === rejectDialogRef.current) setRejectOpen(false);
        }}
      >
        <div className={styles.dialogBody} style={{ minWidth: "min(460px, 85vw)" }}>
          <div className={styles.sectionHeadingRow}>
            <strong className="text-base">Disapprove Extracted Candidate</strong>
            <button
              type="button"
              className={styles.miniBtn}
              onClick={() => setRejectOpen(false)}
            >
              Cancel
            </button>
          </div>
          <p className="m-0 text-sm text-[#505965]">
            This removes the item from the pending queue. You can restore it
            later from the Disapproved filter.
          </p>

          <div className="flex flex-wrap gap-1.5">
            {REJECT_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                className={`${styles.miniBtn} ${
                  rejectReason === preset ? styles.miniBtnActive : ""
                }`}
                onClick={() => setRejectReason(preset)}
              >
                {preset}
              </button>
            ))}
          </div>

          <div className={adminStyles.field}>
            <label htmlFor="feed-reject-reason">Reason (optional)</label>
            <textarea
              id="feed-reject-reason"
              rows={3}
              className={adminStyles.textarea}
              placeholder="Add an optional note for the audit trail..."
              value={rejectReason}
              onChange={(e) => setRejectReason(e.currentTarget.value)}
            />
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              className={adminStyles.button}
              onClick={() => setRejectOpen(false)}
            >
              Cancel
            </button>
            <button
              type="button"
              className={`${adminStyles.button} ${adminStyles.dangerButton}`}
              disabled={isBusy}
              onClick={() => {
                setRejectOpen(false);
                onReject(rejectReason);
              }}
            >
              Confirm Disapprove
            </button>
          </div>
        </div>
      </dialog>
    </>
  );
}
