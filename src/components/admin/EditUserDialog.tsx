"use client";

import { useEffect, useRef, useState } from "react";
import type { UserRole } from "@/database/schema";
import { ROLE_LABELS } from "@/lib/rbac";
import styles from "./AdminDashboard.module.css";

export type AdminDirectoryUserDto = {
  id: string;
  email: string;
  fullName: string;
  studentId: string | null;
  faculty: string | null;
  role: UserRole;
  isActive: boolean;
  emailVerifiedAt: string | null;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
};

type EditUserDialogProps = {
  user: AdminDirectoryUserDto;
  currentUserId: string;
  onClose: () => void;
  onSaved: (result: {
    user: AdminDirectoryUserDto;
    message: string;
  }) => void;
};

const ROLE_OPTIONS: Array<{ value: UserRole; label: string }> = [
  { value: "student", label: ROLE_LABELS.student },
  { value: "club_organizer", label: ROLE_LABELS.club_organizer },
  { value: "platform_admin", label: ROLE_LABELS.platform_admin },
];

export function formatAdminTimestamp(value: string | null | undefined) {
  if (!value) return "Never";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Never";
  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Ho_Chi_Minh",
  }).format(date);
}

function getSuccessMessage(
  previousRole: UserRole,
  nextRole: UserRole,
  previousIsActive: boolean,
  nextIsActive: boolean,
) {
  const roleChanged = previousRole !== nextRole;
  const statusChanged = previousIsActive !== nextIsActive;
  if (roleChanged && statusChanged) {
    return "User role and status updated successfully.";
  }
  if (roleChanged) {
    return "User role updated successfully.";
  }
  return nextIsActive
    ? "Account reactivated successfully."
    : "Account suspended successfully.";
}

export default function EditUserDialog({
  user,
  currentUserId,
  onClose,
  onSaved,
}: EditUserDialogProps) {
  const [role, setRole] = useState<UserRole>(user.role);
  const [isActive, setIsActive] = useState<boolean>(user.isActive);
  const [reason, setReason] = useState("");
  const [confirmSuspend, setConfirmSuspend] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const dialogRef = useRef<HTMLDivElement>(null);
  const roleSelectRef = useRef<HTMLSelectElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  const isSelf = user.id === currentUserId;
  const roleChanged = role !== user.role;
  const statusChanged = isActive !== user.isActive;
  const hasChanges = roleChanged || statusChanged;
  const requiresSuspensionConfirmation = user.isActive && !isActive;

  useEffect(() => {
    const focusTarget = isSelf ? closeButtonRef.current : roleSelectRef.current;
    focusTarget?.focus();
  }, [isSelf]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !isSubmitting) {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key !== "Tab" || !dialogRef.current) return;

      const focusable = Array.from(
        dialogRef.current.querySelectorAll<HTMLElement>(
          'button:not(:disabled), select:not(:disabled), input:not(:disabled), textarea:not(:disabled), a[href], [tabindex]:not([tabindex="-1"])',
        ),
      );
      if (focusable.length === 0) return;

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isSubmitting, onClose]);

  const canSubmit =
    hasChanges &&
    !isSubmitting &&
    (!requiresSuspensionConfirmation || confirmSuspend);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!canSubmit) return;

    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      const body: {
        role?: UserRole;
        isActive?: boolean;
        reason?: string;
      } = {};
      if (roleChanged) body.role = role;
      if (statusChanged) body.isActive = isActive;
      const trimmedReason = reason.trim();
      if (trimmedReason) body.reason = trimmedReason;

      const response = await fetch(`/api/admin/users/${user.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      const data = await response.json().catch(() => null);
      if (!response.ok) {
        setErrorMessage(
          data?.error?.message || "Unable to update user authorization.",
        );
        return;
      }

      onSaved({
        user: data.user,
        message: getSuccessMessage(
          user.role,
          data.user.role,
          user.isActive,
          data.user.isActive,
        ),
      });
    } catch {
      setErrorMessage("Network error while saving authorization changes.");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div
      className={styles.backdrop}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !isSubmitting) {
          onClose();
        }
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="edit-user-title"
        className={styles.dialog}
      >
        <div className={styles.dialogHeader}>
          <div>
            <h2 id="edit-user-title" className={styles.dialogTitle}>
              Edit User
            </h2>
            <p className={styles.secondaryText}>{user.fullName}</p>
          </div>
          <button
            ref={closeButtonRef}
            type="button"
            className={styles.button}
            onClick={onClose}
            disabled={isSubmitting}
          >
            Close
          </button>
        </div>

        <dl className={styles.detailsGrid}>
          <div>
            <dt className={styles.detailLabel}>Email</dt>
            <dd className={styles.detailValue}>{user.email}</dd>
          </div>
          <div>
            <dt className={styles.detailLabel}>Student ID</dt>
            <dd className={styles.detailValue}>{user.studentId || "—"}</dd>
          </div>
          <div>
            <dt className={styles.detailLabel}>Faculty</dt>
            <dd className={styles.detailValue}>{user.faculty || "—"}</dd>
          </div>
          <div>
            <dt className={styles.detailLabel}>Last Login</dt>
            <dd className={styles.detailValue}>
              {formatAdminTimestamp(user.lastLoginAt)}
            </dd>
          </div>
        </dl>

        {errorMessage && (
          <div role="alert" className={styles.errorBanner}>
            <span>{errorMessage}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="grid gap-4">
          <div className={styles.field}>
            <label htmlFor="edit-user-role">Role</label>
            <select
              ref={roleSelectRef}
              id="edit-user-role"
              className={styles.select}
              value={role}
              disabled={isSelf || isSubmitting}
              onChange={(event) => setRole(event.target.value as UserRole)}
            >
              {ROLE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            {isSelf && (
              <p className={styles.hint}>
                You cannot demote your own account.
              </p>
            )}
          </div>

          <fieldset className={styles.field}>
            <legend className="text-xs font-bold text-[#404852]">
              Account Status
            </legend>
            <div className={styles.radioRow}>
              <label
                className={`${styles.radioOption} ${isSelf ? styles.radioOptionDisabled : ""}`}
              >
                <input
                  className={styles.radio}
                  type="radio"
                  name="accountStatus"
                  value="active"
                  checked={isActive}
                  disabled={isSelf || isSubmitting}
                  onChange={() => {
                    setIsActive(true);
                    setConfirmSuspend(false);
                  }}
                />
                <span>Active</span>
              </label>
              <label
                className={`${styles.radioOption} ${isSelf ? styles.radioOptionDisabled : ""}`}
              >
                <input
                  className={styles.radio}
                  type="radio"
                  name="accountStatus"
                  value="suspended"
                  checked={!isActive}
                  disabled={isSelf || isSubmitting}
                  onChange={() => setIsActive(false)}
                />
                <span>Suspended</span>
              </label>
            </div>
            {isSelf && (
              <p className={styles.hint}>
                You cannot suspend your own account.
              </p>
            )}
          </fieldset>

          {requiresSuspensionConfirmation && (
            <div className={styles.suspendConfirmBox}>
              <p className="m-0 font-bold">
                Suspending this account will block access immediately and sign
                out any active sessions.
              </p>
              <label className={styles.confirmLabel}>
                <input
                  className={styles.checkbox}
                  type="checkbox"
                  checked={confirmSuspend}
                  disabled={isSubmitting}
                  onChange={(event) => setConfirmSuspend(event.target.checked)}
                />
                <span>
                  I confirm suspending {user.fullName} and invalidating their
                  active sessions.
                </span>
              </label>
            </div>
          )}

          <div className={styles.field}>
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="edit-user-reason">Reason (optional)</label>
              <span className={styles.hint}>{reason.trim().length} / 500</span>
            </div>
            <textarea
              id="edit-user-reason"
              className={styles.textarea}
              maxLength={500}
              placeholder="Optional note recorded in the admin audit log..."
              value={reason}
              disabled={isSubmitting}
              onChange={(event) => setReason(event.target.value)}
            />
          </div>

          <div className={styles.dialogFooter}>
            <button
              type="button"
              className={styles.button}
              onClick={onClose}
              disabled={isSubmitting}
            >
              Cancel
            </button>
            <button
              type="submit"
              className={`${styles.button} ${
                requiresSuspensionConfirmation
                  ? styles.dangerButton
                  : styles.primaryButton
              }`}
              disabled={!canSubmit}
            >
              {isSubmitting ? "Saving..." : "Save changes"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
