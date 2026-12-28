"use client";

import Modal from "../shared/Modal";

import { useState } from "react";
import { formatDrlBadgeText } from "@/lib/events/drl";
import { formatEventDateFull, formatEventTimeRange } from "@/lib/events/format";
import styles from "./Organizer.module.css";

export function DiscardChangesDialog({
  isOpen,
  onKeepEditing,
  onDiscard,
}: {
  isOpen: boolean;
  onKeepEditing: () => void;
  onDiscard: () => void;
}) {
  if (!isOpen) return null;

  return (
    <Modal
      onDismiss={onKeepEditing}
      aria-labelledby="discard-dialog-title"
      className={styles.dialog}
    >
      <h2 id="discard-dialog-title" className={styles.dialogTitle}>
        Discard unsaved changes?
      </h2>
      <p className={styles.dialogBody}>
        You have unsaved edits on this event form. Leaving now will discard
        your entered information and keep the previous saved state unchanged.
      </p>
      <div className={styles.dialogFooter}>
        <button
          data-initial-focus
          type="button"
          className={styles.button}
          onClick={onKeepEditing}
        >
          Keep editing
        </button>
        <button
          type="button"
          className={`${styles.button} ${styles.dangerButton}`}
          onClick={onDiscard}
        >
          Discard changes
        </button>
      </div>
    </Modal>
  );
}

export function PublishConfirmDialog({
  isOpen,
  isSubmitting,
  title,
  clubName,
  startIso,
  endIso,
  locationSummary,
  tags,
  hasDrl,
  drlCategory,
  drlPoints,
  onClose,
  onConfirm,
}: {
  isOpen: boolean;
  isSubmitting: boolean;
  title: string;
  clubName: string;
  startIso: string | null;
  endIso: string | null;
  locationSummary: string;
  tags: string[];
  hasDrl: boolean;
  drlCategory: string | null;
  drlPoints: number | null;
  onClose: () => void;
  onConfirm: () => void;
}) {
  if (!isOpen) return null;

  return (
    <Modal
      onDismiss={onClose}
      busy={isSubmitting}
      aria-labelledby="publish-dialog-title"
      className={styles.dialog}
    >
      <h2 id="publish-dialog-title" className={styles.dialogTitle}>
        Publish this event to students?
      </h2>
      <p className={styles.dialogBody}>
        Once published, this announcement appears in the student Event Feed
        and Calendar view, and subscribed students can register and sync it.
      </p>

      <div className="rounded-lg border border-[#d8dce2] bg-[#f8fafc] p-3.5 text-xs grid gap-1.5">
        <div className="font-bold text-sm text-[#1f2328]">{title}</div>
        <div className="text-[#505965]">
          {clubName} · {formatEventDateFull(startIso)} ·{" "}
          {formatEventTimeRange(startIso, endIso)} (GMT+7)
        </div>
        <div className="text-[#505965]">{locationSummary}</div>
        <div className="flex flex-wrap gap-1.5 pt-1">
          {tags.map((tag) => (
            <span
              key={tag}
              className="rounded-full bg-[#e6eaf0] px-2 py-0.5 font-semibold text-[#343a41]"
            >
              {tag}
            </span>
          ))}
          {hasDrl && (
            <span className="rounded-full bg-[#b45309] px-2 py-0.5 font-semibold text-white">
              {formatDrlBadgeText(drlCategory, drlPoints)}
            </span>
          )}
        </div>
      </div>

      <div className={styles.dialogFooter}>
        <button
          data-initial-focus
          type="button"
          className={styles.button}
          disabled={isSubmitting}
          onClick={onClose}
        >
          Cancel
        </button>
        <button
          type="button"
          className={`${styles.button} ${styles.primaryButton}`}
          disabled={isSubmitting}
          onClick={onConfirm}
        >
          {isSubmitting ? "Publishing..." : "Confirm & publish"}
        </button>
      </div>
    </Modal>
  );
}

export function CancelEventDialog({
  isOpen,
  isSubmitting,
  eventTitle,
  registeredCount,
  syncedCount,
  requireReason = false,
  errorMessage,
  onClose,
  onConfirm,
}: {
  isOpen: boolean;
  isSubmitting: boolean;
  eventTitle: string;
  registeredCount: number;
  syncedCount: number;
  requireReason?: boolean;
  errorMessage?: string | null;
  onClose: () => void;
  onConfirm: (reason: string) => void;
}) {
  const [reason, setReason] = useState("");

  if (!isOpen) return null;
  const trimmedReason = reason.trim();
  const canConfirm = !isSubmitting && (!requireReason || trimmedReason.length > 0);

  return (
    <Modal
      onDismiss={onClose}
      busy={isSubmitting}
      aria-labelledby="cancel-event-title"
      className={styles.dialog}
    >
      <h2 id="cancel-event-title" className={styles.dialogTitle}>
        Cancel this event?
      </h2>
      <p className={styles.dialogBody}>
        <strong>{eventTitle}</strong> will be marked as{" "}
        <strong>Cancelled</strong>, hidden from the active student feed and
        calendar, and{" "}
        {syncedCount > 0
          ? `${syncedCount} synced Google Calendar entries will be flagged for removal.`
          : "new registrations will be disabled."}
        {registeredCount > 0 &&
          ` (${registeredCount} registered student${registeredCount === 1 ? "" : "s"} affected.)`}
      </p>

      {errorMessage && (
        <div role="alert" className={styles.errorBanner}>
          <span>{errorMessage}</span>
        </div>
      )}

      <div className={styles.field}>
        <label htmlFor="cancel-event-reason" className={styles.fieldLabel}>
          <span>
            {requireReason
              ? "Reason (sent to club organizers)"
              : "Cancellation note (optional)"}
            {requireReason && <span className={styles.requiredMark}>*</span>}
          </span>
          <span className={styles.hint}>{trimmedReason.length} / 500</span>
        </label>
        <textarea
          id="cancel-event-reason"
          className={styles.textarea}
          maxLength={500}
          value={reason}
          disabled={isSubmitting}
          placeholder={
            requireReason
              ? "e.g. Violates campus event policy or duplicate announcement"
              : "Optional reason shown on the cancelled event banner..."
          }
          onChange={(e) => setReason(e.currentTarget.value)}
        />
      </div>

      <div className={styles.dialogFooter}>
        <button
          data-initial-focus
          type="button"
          className={styles.button}
          disabled={isSubmitting}
          onClick={onClose}
        >
          Keep event
        </button>
        <button
          type="button"
          className={`${styles.button} ${styles.dangerButton}`}
          disabled={!canConfirm}
          onClick={() => onConfirm(trimmedReason)}
        >
          {isSubmitting ? "Cancelling..." : "Cancel event"}
        </button>
      </div>
    </Modal>
  );
}

export function DeleteEventDialog({
  isOpen,
  isSubmitting,
  eventTitle,
  canHardDelete,
  registeredCount,
  requireReason = false,
  errorMessage,
  onClose,
  onConfirm,
}: {
  isOpen: boolean;
  isSubmitting: boolean;
  eventTitle: string;
  canHardDelete: boolean;
  registeredCount: number;
  requireReason?: boolean;
  errorMessage?: string | null;
  onClose: () => void;
  onConfirm: (reason: string) => void;
}) {
  const [reason, setReason] = useState("");

  if (!isOpen) return null;
  const trimmedReason = reason.trim();
  const canConfirm = !isSubmitting && (!requireReason || trimmedReason.length > 0);

  return (
    <Modal
      onDismiss={onClose}
      busy={isSubmitting}
      aria-labelledby="delete-event-title"
      className={styles.dialog}
    >
      <h2 id="delete-event-title" className={styles.dialogTitle}>
        Delete this event?
      </h2>
      <p className={styles.dialogBody}>
        <strong>{eventTitle}</strong> will be{" "}
        {canHardDelete
          ? "permanently deleted and cannot be recovered."
          : "removed from the student feed, calendar views, and organizer event list and cannot be recovered by the organizer."}
        {registeredCount > 0 &&
          ` ${registeredCount} registered student${registeredCount === 1 ? "" : "s"} will have the event removed from synced calendars.`}
      </p>

      {errorMessage && (
        <div role="alert" className={styles.errorBanner}>
          <span>{errorMessage}</span>
        </div>
      )}

      {(requireReason || !canHardDelete) && (
        <div className={styles.field}>
          <label htmlFor="delete-event-reason" className={styles.fieldLabel}>
            <span>
              {requireReason
                ? "Reason (sent to club organizers)"
                : "Reason (optional)"}
              {requireReason && <span className={styles.requiredMark}>*</span>}
            </span>
            <span className={styles.hint}>{trimmedReason.length} / 500</span>
          </label>
          <textarea
            id="delete-event-reason"
            className={styles.textarea}
            maxLength={500}
            value={reason}
            disabled={isSubmitting}
            placeholder={
              requireReason
                ? "e.g. Violates campus guidelines or unapproved external solicitation"
                : "Optional internal note for deletion audit history..."
            }
            onChange={(e) => setReason(e.currentTarget.value)}
          />
        </div>
      )}

      <div className={styles.dialogFooter}>
        <button
          data-initial-focus
          type="button"
          className={styles.button}
          disabled={isSubmitting}
          onClick={onClose}
        >
          Keep event
        </button>
        <button
          type="button"
          className={`${styles.button} ${styles.dangerButton}`}
          disabled={!canConfirm}
          onClick={() => onConfirm(trimmedReason)}
        >
          {isSubmitting ? "Deleting..." : "Delete event"}
        </button>
      </div>
    </Modal>
  );
}
