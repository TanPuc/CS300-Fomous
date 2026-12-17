"use client";

import { useEffect, useRef, useState } from "react";
import type { UserRole } from "@/database/schema";
import type { AdminClubDto } from "@/lib/clubs/types";
import { CLUB_CATEGORIES, slugifyClubName } from "@/lib/clubs/validation";
import { ROLE_LABELS } from "@/lib/rbac";
import styles from "./AdminDashboard.module.css";

interface CandidateUser {
  id: string;
  fullName: string;
  email: string;
  role: UserRole;
  isActive: boolean;
}

function useModalEscapeAndFocus(
  isOpen: boolean,
  isBusy: boolean,
  onClose: () => void,
) {
  const focusRef = useRef<HTMLInputElement | HTMLTextAreaElement | HTMLButtonElement | null>(
    null,
  );

  useEffect(() => {
    if (!isOpen) return;
    window.requestAnimationFrame(() => focusRef.current?.focus());
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !isBusy) {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, isBusy, onClose]);

  return focusRef;
}

export function ClubFormDialog({
  club,
  onClose,
  onSaved,
}: {
  club: AdminClubDto | null;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const isEdit = Boolean(club);
  const [name, setName] = useState(club?.name ?? "");
  const [slug, setSlug] = useState(club?.slug ?? "");
  const [slugTouched, setSlugTouched] = useState(isEdit);
  const [category, setCategory] = useState(club?.category ?? "");
  const [description, setDescription] = useState(club?.description ?? "");
  const [logoUrl, setLogoUrl] = useState(club?.logoUrl ?? "");
  const [websiteUrl, setWebsiteUrl] = useState(club?.websiteUrl ?? "");
  const [contactEmail, setContactEmail] = useState(club?.contactEmail ?? "");
  const [feedSource, setFeedSource] = useState(club?.feedSource ?? "");
  const [initialStatus, setInitialStatus] = useState<"verified" | "pending">(
    "verified",
  );

  // Organizer assignment state
  const [organizers, setOrganizers] = useState(club?.organizers ?? []);
  const [selectedOrganizerIds, setSelectedOrganizerIds] = useState<string[]>(
    [],
  );
  const [elevateStudents, setElevateStudents] = useState(true);
  const [userSearch, setUserSearch] = useState("");
  const [userResults, setUserResults] = useState<CandidateUser[]>([]);
  const [searchingUsers, setSearchingUsers] = useState(false);

  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const fileInputRef = useRef<HTMLInputElement>(null);
  const nameInputRef = useModalEscapeAndFocus(true, submitting, onClose);

  useEffect(() => {
    const trimmed = userSearch.trim();
    if (!trimmed) {
      return;
    }
    const controller = new AbortController();
    const handle = window.setTimeout(() => {
      setSearchingUsers(true);
      fetch(
        `/api/admin/users?search=${encodeURIComponent(trimmed)}&status=active&limit=8`,
        { signal: controller.signal, cache: "no-store" },
      )
        .then((res) => (res.ok ? res.json() : null))
        .then((body) => {
          if (controller.signal.aborted) return;
          setUserResults((body?.items ?? []) as CandidateUser[]);
        })
        .catch(() => undefined)
        .finally(() => {
          if (!controller.signal.aborted) setSearchingUsers(false);
        });
    }, 200);

    return () => {
      window.clearTimeout(handle);
      controller.abort();
    };
  }, [userSearch]);

  const handleNameChange = (value: string) => {
    setName(value);
    if (!slugTouched) {
      setSlug(slugifyClubName(value));
    }
  };

  const handleLogoUpload = async (file: File) => {
    setUploadingLogo(true);
    setErrorMessage(null);
    try {
      const fd = new FormData();
      fd.set("purpose", "club_logo");
      fd.set("file", file);
      const res = await fetch("/api/media/upload", {
        method: "POST",
        body: fd,
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        setErrorMessage(body?.error?.message || "Logo upload failed.");
        return;
      }
      setLogoUrl(body.data.url);
    } finally {
      setUploadingLogo(false);
    }
  };

  const handleAssignOrganizer = async (candidate: CandidateUser) => {
    if (!club) {
      if (!selectedOrganizerIds.includes(candidate.id)) {
        setSelectedOrganizerIds((prev) => [...prev, candidate.id]);
        setOrganizers((prev) => [
          ...prev,
          {
            membershipId: candidate.id,
            userId: candidate.id,
            fullName: candidate.fullName,
            email: candidate.email,
            platformRole: candidate.role,
            isActive: candidate.isActive,
          },
        ]);
      }
      setUserSearch("");
      setUserResults([]);
      return;
    }

    setSubmitting(true);
    setErrorMessage(null);
    try {
      const res = await fetch(`/api/admin/clubs/${club.id}/organizers`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: candidate.id,
          elevateIfStudent: elevateStudents,
        }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        setErrorMessage(body?.error?.message || "Unable to assign organizer.");
        return;
      }
      setOrganizers(body.data.organizers ?? []);
      setUserSearch("");
      setUserResults([]);
    } finally {
      setSubmitting(false);
    }
  };

  const handleRemoveOrganizer = async (userId: string) => {
    if (!club) {
      setSelectedOrganizerIds((prev) => prev.filter((id) => id !== userId));
      setOrganizers((prev) => prev.filter((o) => o.userId !== userId));
      return;
    }
    setSubmitting(true);
    setErrorMessage(null);
    try {
      const res = await fetch(
        `/api/admin/clubs/${club.id}/organizers?userId=${encodeURIComponent(userId)}`,
        { method: "DELETE" },
      );
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        setErrorMessage(body?.error?.message || "Unable to remove organizer.");
        return;
      }
      setOrganizers(body.data.organizers ?? []);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSubmitting(true);
    setErrorMessage(null);
    setFieldErrors({});
    try {
      const payload = {
        name,
        slug: slug || null,
        category: category || null,
        description: description || null,
        logoUrl: logoUrl || null,
        websiteUrl: websiteUrl || null,
        contactEmail: contactEmail || null,
        feedSource: feedSource || null,
        ...(isEdit
          ? {}
          : {
              initialStatus,
              organizerIds: selectedOrganizerIds,
              elevateStudentsToOrganizer: elevateStudents,
            }),
      };

      const res = await fetch(
        isEdit ? `/api/admin/clubs/${club!.id}` : "/api/admin/clubs",
        {
          method: isEdit ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        },
      );
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        setErrorMessage(body?.error?.message || "Failed to save club.");
        setFieldErrors(body?.error?.fieldErrors ?? {});
        return;
      }
      onSaved(
        isEdit
          ? `Updated club "${body.data.name}".`
          : `Created club "${body.data.name}" (${body.data.status}).`,
      );
    } finally {
      setSubmitting(false);
    }
  };

  const assignedUserIds = new Set(organizers.map((o) => o.userId));

  return (
    <div
      className={styles.backdrop}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !submitting) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="club-form-dialog-title"
        className={styles.dialog}
        style={{ maxWidth: 640 }}
      >
        <div className={styles.dialogHeader}>
          <h2 id="club-form-dialog-title" className={styles.dialogTitle}>
            {isEdit ? `Edit ${club!.name}` : "Create Club"}
          </h2>
          <button
            type="button"
            className={styles.button}
            disabled={submitting}
            onClick={onClose}
          >
            Close
          </button>
        </div>

        {errorMessage && (
          <div role="alert" className={styles.errorBanner}>
            <span>{errorMessage}</span>
          </div>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} className="grid gap-3.5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className={styles.field}>
              <label htmlFor="club-name">
                Club name <span className="text-[#b42318]">*</span>
              </label>
              <input
                ref={nameInputRef as React.RefObject<HTMLInputElement>}
                id="club-name"
                type="text"
                className={styles.input}
                required
                maxLength={120}
                value={name}
                disabled={submitting}
                onChange={(e) => handleNameChange(e.currentTarget.value)}
              />
              {fieldErrors.name && (
                <p className="m-0 text-xs font-semibold text-[#b42318]">
                  {fieldErrors.name}
                </p>
              )}
            </div>

            <div className={styles.field}>
              <label htmlFor="club-slug">URL slug</label>
              <input
                id="club-slug"
                type="text"
                className={styles.input}
                maxLength={80}
                value={slug}
                disabled={submitting}
                placeholder="coding-club"
                onChange={(e) => {
                  setSlugTouched(true);
                  setSlug(e.currentTarget.value);
                }}
              />
              {fieldErrors.slug && (
                <p className="m-0 text-xs font-semibold text-[#b42318]">
                  {fieldErrors.slug}
                </p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className={styles.field}>
              <label htmlFor="club-category">Category</label>
              <select
                id="club-category"
                className={styles.select}
                value={category}
                disabled={submitting}
                onChange={(e) => setCategory(e.currentTarget.value)}
              >
                <option value="">Select category</option>
                {CLUB_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            {!isEdit && (
              <div className={styles.field}>
                <label htmlFor="club-initial-status">Initial status</label>
                <select
                  id="club-initial-status"
                  className={styles.select}
                  value={initialStatus}
                  disabled={submitting}
                  onChange={(e) =>
                    setInitialStatus(
                      e.currentTarget.value as "verified" | "pending",
                    )
                  }
                >
                  <option value="verified">Verified (immediately active)</option>
                  <option value="pending">Pending approval</option>
                </select>
              </div>
            )}
          </div>

          <div className={styles.field}>
            <label htmlFor="club-description">Description</label>
            <textarea
              id="club-description"
              className={styles.textarea}
              maxLength={2000}
              value={description}
              disabled={submitting}
              placeholder="Overview of the club's mission and campus activities..."
              onChange={(e) => setDescription(e.currentTarget.value)}
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className={styles.field}>
              <label htmlFor="club-contact-email">Contact email</label>
              <input
                id="club-contact-email"
                type="email"
                className={styles.input}
                value={contactEmail}
                disabled={submitting}
                placeholder="club@hcmus.edu.vn"
                onChange={(e) => setContactEmail(e.currentTarget.value)}
              />
              {fieldErrors.contactEmail && (
                <p className="m-0 text-xs font-semibold text-[#b42318]">
                  {fieldErrors.contactEmail}
                </p>
              )}
            </div>

            <div className={styles.field}>
              <label htmlFor="club-website">Website URL</label>
              <input
                id="club-website"
                type="url"
                className={styles.input}
                value={websiteUrl}
                disabled={submitting}
                placeholder="https://..."
                onChange={(e) => setWebsiteUrl(e.currentTarget.value)}
              />
              {fieldErrors.websiteUrl && (
                <p className="m-0 text-xs font-semibold text-[#b42318]">
                  {fieldErrors.websiteUrl}
                </p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className={styles.field}>
              <label htmlFor="club-feed-source">Facebook / Social URL</label>
              <input
                id="club-feed-source"
                type="url"
                className={styles.input}
                value={feedSource}
                disabled={submitting}
                placeholder="https://www.facebook.com/..."
                onChange={(e) => setFeedSource(e.currentTarget.value)}
              />
              {fieldErrors.feedSource && (
                <p className="m-0 text-xs font-semibold text-[#b42318]">
                  {fieldErrors.feedSource}
                </p>
              )}
            </div>

            <div className={styles.field}>
              <label htmlFor="club-logo-url">Club logo URL or upload</label>
              <div className="flex gap-2">
                <input
                  id="club-logo-url"
                  type="text"
                  className={styles.input}
                  value={logoUrl}
                  disabled={submitting}
                  placeholder="https://... or upload"
                  onChange={(e) => setLogoUrl(e.currentTarget.value)}
                />
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.currentTarget.files?.[0];
                    if (file) void handleLogoUpload(file);
                    e.currentTarget.value = "";
                  }}
                />
                <button
                  type="button"
                  className={styles.button}
                  disabled={submitting || uploadingLogo}
                  onClick={() => fileInputRef.current?.click()}
                >
                  {uploadingLogo ? "Uploading..." : "Upload"}
                </button>
              </div>
            </div>
          </div>

          <div className="grid gap-2 rounded-lg border border-[#d8dce2] bg-[#f8fafc] p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <strong className="text-xs uppercase tracking-wide text-[#404852]">
                Club Organizers ({organizers.length})
              </strong>
              <label className="flex items-center gap-2 text-xs font-semibold text-[#404852] cursor-pointer">
                <input
                  type="checkbox"
                  checked={elevateStudents}
                  onChange={(e) => setElevateStudents(e.currentTarget.checked)}
                />
                Promote selected students to Organizer role
              </label>
            </div>

            {organizers.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {organizers.map((org) => (
                  <span
                    key={org.userId}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[#d8dce2] bg-white px-2.5 py-1 text-xs font-semibold text-[#1f2328]"
                  >
                    <span>
                      {org.fullName} ({org.email})
                    </span>
                    <button
                      type="button"
                      className="border-0 bg-transparent p-0 text-[#b42318] font-bold cursor-pointer"
                      aria-label={`Remove ${org.fullName} as organizer`}
                      disabled={submitting}
                      onClick={() => void handleRemoveOrganizer(org.userId)}
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            ) : (
              <p className="m-0 text-xs text-[#505965]">
                No organizers assigned yet. Search below to assign organizers.
              </p>
            )}

            <div className={styles.field}>
              <label htmlFor="club-org-search">
                Assign organizer by name, email, or student ID
              </label>
              <input
                id="club-org-search"
                type="search"
                className={styles.input}
                placeholder="Search user to assign..."
                value={userSearch}
                onChange={(e) => {
                  const val = e.currentTarget.value;
                  setUserSearch(val);
                  if (!val.trim()) setUserResults([]);
                }}
              />
            </div>

            {searchingUsers && (
              <p className="m-0 text-xs text-[#505965]">Searching users…</p>
            )}
            {userResults.length > 0 && (
              <div className="grid gap-1 rounded-lg border border-[#d8dce2] bg-white p-1.5">
                {userResults.map((candidate) => {
                  const alreadyAdded = assignedUserIds.has(candidate.id);
                  return (
                    <div
                      key={candidate.id}
                      className="flex items-center justify-between gap-2 rounded-md px-2 py-1.5 text-xs hover:bg-[#f6f8fa]"
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-[#1f2328]">
                          {candidate.fullName}{" "}
                          <span className="font-normal text-[#505965]">
                            ({ROLE_LABELS[candidate.role]})
                          </span>
                        </div>
                        <div className="text-[#505965] truncate">
                          {candidate.email}
                        </div>
                      </div>
                      <button
                        type="button"
                        className={styles.button}
                        disabled={alreadyAdded || submitting}
                        onClick={() => void handleAssignOrganizer(candidate)}
                      >
                        {alreadyAdded ? "Assigned" : "Assign"}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className={styles.dialogFooter}>
            <button
              type="button"
              className={styles.button}
              disabled={submitting}
              onClick={onClose}
            >
              Cancel
            </button>
            <button
              type="submit"
              className={`${styles.button} ${styles.primaryButton}`}
              disabled={submitting || uploadingLogo}
            >
              {submitting
                ? "Saving..."
                : isEdit
                  ? "Save Changes"
                  : "Create Club"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function ClubModerationDialog({
  club,
  action,
  onClose,
  onCompleted,
}: {
  club: AdminClubDto;
  action: "approve" | "reject" | "suspend" | "reactivate";
  onClose: () => void;
  onCompleted: (message: string) => void;
}) {
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const requireReason = action === "reject" || action === "suspend";
  const trimmedReason = reason.trim();
  const canConfirm = !submitting && (!requireReason || trimmedReason.length > 0);
  const textareaRef = useModalEscapeAndFocus(true, submitting, onClose);

  const meta = {
    approve: {
      title: `Approve ${club.name}?`,
      body: `Approving "${club.name}" verifies the organization, publishes it in the HCMUS Club Directory, allows its organizers to publish events, and sends an approval email to its organizers.`,
      confirmLabel: "Approve & Verify",
      danger: false,
      reasonLabel: "Approval note (optional, emailed to organizers)",
    },
    reject: {
      title: `Reject ${club.name}?`,
      body: `Rejecting "${club.name}" removes the pending proposal and notifies the proposing organizer by email with your reason.`,
      confirmLabel: "Reject Proposal",
      danger: true,
      reasonLabel: "Rejection reason (required, emailed to organizers)",
    },
    suspend: {
      title: `Suspend ${club.name}?`,
      body: `Suspending "${club.name}" hides the club and all of its published events from student feeds and calendars until reactivated, blocks new event creation/publishing and club notifications, and emails all club organizers.`,
      confirmLabel: "Suspend Club",
      danger: true,
      reasonLabel: "Suspension reason (required, emailed to organizers)",
    },
    reactivate: {
      title: `Reactivate ${club.name}?`,
      body: `Reactivating "${club.name}" restores the club's Verified status, makes its published events visible in student feeds again, and emails its organizers.`,
      confirmLabel: "Reactivate Club",
      danger: false,
      reasonLabel: "Reactivation note (optional, emailed to organizers)",
    },
  }[action];

  const handleConfirm = async () => {
    setSubmitting(true);
    setErrorMessage(null);
    try {
      const res = await fetch(`/api/admin/clubs/${club.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          reason: trimmedReason || null,
        }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        setErrorMessage(
          body?.error?.message || "Unable to update club status.",
        );
        return;
      }
      const delivery = body?.emailDelivery;
      const emailedCount = delivery?.recipientCount ?? 0;
      const verbMap = {
        approve: "Approved",
        reject: "Rejected",
        suspend: "Suspended",
        reactivate: "Reactivated",
      } as const;
      onCompleted(
        `${verbMap[action]} "${club.name}"${emailedCount > 0 ? ` and notified ${emailedCount} organizer contact(s) by email.` : "."}`,
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className={styles.backdrop}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !submitting) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="club-moderation-title"
        className={styles.dialog}
      >
        <h2 id="club-moderation-title" className={styles.dialogTitle}>
          {meta.title}
        </h2>
        <p className="m-0 text-sm leading-relaxed text-[#404852]">
          {meta.body}
        </p>

        {errorMessage && (
          <div role="alert" className={styles.errorBanner}>
            <span>{errorMessage}</span>
          </div>
        )}

        <div className={styles.field}>
          <label htmlFor="club-moderation-reason">
            {meta.reasonLabel}{" "}
            {requireReason && <span className="text-[#b42318]">*</span>}
          </label>
          <textarea
            ref={textareaRef as React.RefObject<HTMLTextAreaElement>}
            id="club-moderation-reason"
            className={styles.textarea}
            maxLength={500}
            value={reason}
            disabled={submitting}
            placeholder={
              requireReason
                ? "Explain the policy or verification issue..."
                : "Optional note for club organizers..."
            }
            onChange={(e) => setReason(e.currentTarget.value)}
          />
          <p className={styles.hint}>{trimmedReason.length} / 500</p>
        </div>

        <div className={styles.dialogFooter}>
          <button
            type="button"
            className={styles.button}
            disabled={submitting}
            onClick={onClose}
          >
            Cancel
          </button>
          <button
            type="button"
            className={`${styles.button} ${
              meta.danger ? styles.dangerButton : styles.primaryButton
            }`}
            disabled={!canConfirm}
            onClick={() => void handleConfirm()}
          >
            {submitting ? "Updating..." : meta.confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
