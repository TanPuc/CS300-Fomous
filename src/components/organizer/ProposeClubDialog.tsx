"use client";

import { useEffect, useRef, useState } from "react";
import type { OrganizerClubDto } from "@/lib/clubs/types";
import { CLUB_CATEGORIES, slugifyClubName } from "@/lib/clubs/validation";
import styles from "./Organizer.module.css";

export default function ProposeClubDialog({
  isOpen,
  onClose,
  onProposed,
}: {
  isOpen: boolean;
  onClose: () => void;
  onProposed: (club: OrganizerClubDto) => void;
}) {
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);
  const [category, setCategory] = useState("");
  const [description, setDescription] = useState("");
  const [logoUrl, setLogoUrl] = useState("");
  const [websiteUrl, setWebsiteUrl] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [feedSource, setFeedSource] = useState("");

  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const nameRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    window.requestAnimationFrame(() => nameRef.current?.focus());
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !submitting) {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, submitting, onClose]);

  if (!isOpen) return null;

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
      const res = await fetch("/api/media/upload", { method: "POST", body: fd });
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

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSubmitting(true);
    setErrorMessage(null);
    setFieldErrors({});
    try {
      const res = await fetch("/api/organizer/clubs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          slug: slug || null,
          category: category || null,
          description: description || null,
          logoUrl: logoUrl || null,
          websiteUrl: websiteUrl || null,
          contactEmail: contactEmail || null,
          feedSource: feedSource || null,
        }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        setErrorMessage(body?.error?.message || "Unable to submit club proposal.");
        setFieldErrors(body?.error?.fieldErrors ?? {});
        return;
      }
      setName("");
      setSlug("");
      setSlugTouched(false);
      setCategory("");
      setDescription("");
      setLogoUrl("");
      setWebsiteUrl("");
      setContactEmail("");
      setFeedSource("");
      onProposed(body.data as OrganizerClubDto);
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
        aria-labelledby="propose-club-title"
        className={styles.dialog}
        style={{ maxWidth: 600 }}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="propose-club-title" className={styles.dialogTitle}>
              Propose a New Club
            </h2>
            <p className={styles.hint}>
              New club proposals enter Pending Approval until reviewed by a
              platform administrator.
            </p>
          </div>
          <button
            type="button"
            className={`${styles.button} ${styles.smallButton}`}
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
              <label htmlFor="prop-club-name" className={styles.fieldLabel}>
                <span>
                  Club name <span className={styles.requiredMark}>*</span>
                </span>
              </label>
              <input
                ref={nameRef}
                id="prop-club-name"
                type="text"
                className={styles.input}
                required
                maxLength={120}
                value={name}
                disabled={submitting}
                onChange={(e) => handleNameChange(e.currentTarget.value)}
              />
              {fieldErrors.name && (
                <p className={styles.fieldError}>{fieldErrors.name}</p>
              )}
            </div>

            <div className={styles.field}>
              <label htmlFor="prop-club-slug" className={styles.fieldLabel}>
                Preferred URL slug
              </label>
              <input
                id="prop-club-slug"
                type="text"
                className={styles.input}
                maxLength={80}
                value={slug}
                disabled={submitting}
                placeholder="ai-club-hcmus"
                onChange={(e) => {
                  setSlugTouched(true);
                  setSlug(e.currentTarget.value);
                }}
              />
              {fieldErrors.slug && (
                <p className={styles.fieldError}>{fieldErrors.slug}</p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className={styles.field}>
              <label htmlFor="prop-club-category" className={styles.fieldLabel}>
                Category
              </label>
              <select
                id="prop-club-category"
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

            <div className={styles.field}>
              <label htmlFor="prop-club-email" className={styles.fieldLabel}>
                Contact email
              </label>
              <input
                id="prop-club-email"
                type="email"
                className={styles.input}
                value={contactEmail}
                disabled={submitting}
                placeholder="club@hcmus.edu.vn"
                onChange={(e) => setContactEmail(e.currentTarget.value)}
              />
              {fieldErrors.contactEmail && (
                <p className={styles.fieldError}>{fieldErrors.contactEmail}</p>
              )}
            </div>
          </div>

          <div className={styles.field}>
            <label htmlFor="prop-club-desc" className={styles.fieldLabel}>
              Description
            </label>
            <textarea
              id="prop-club-desc"
              className={styles.textarea}
              maxLength={2000}
              value={description}
              disabled={submitting}
              placeholder="Describe your club's focus, workshops, and student activities..."
              onChange={(e) => setDescription(e.currentTarget.value)}
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className={styles.field}>
              <label htmlFor="prop-club-website" className={styles.fieldLabel}>
                Website URL
              </label>
              <input
                id="prop-club-website"
                type="url"
                className={styles.input}
                value={websiteUrl}
                disabled={submitting}
                placeholder="https://..."
                onChange={(e) => setWebsiteUrl(e.currentTarget.value)}
              />
              {fieldErrors.websiteUrl && (
                <p className={styles.fieldError}>{fieldErrors.websiteUrl}</p>
              )}
            </div>

            <div className={styles.field}>
              <label htmlFor="prop-club-social" className={styles.fieldLabel}>
                Facebook / Social URL
              </label>
              <input
                id="prop-club-social"
                type="url"
                className={styles.input}
                value={feedSource}
                disabled={submitting}
                placeholder="https://www.facebook.com/..."
                onChange={(e) => setFeedSource(e.currentTarget.value)}
              />
              {fieldErrors.feedSource && (
                <p className={styles.fieldError}>{fieldErrors.feedSource}</p>
              )}
            </div>
          </div>

          <div className={styles.field}>
            <label htmlFor="prop-club-logo" className={styles.fieldLabel}>
              Logo URL or upload
            </label>
            <div className="flex gap-2">
              <input
                id="prop-club-logo"
                type="text"
                className={styles.input}
                value={logoUrl}
                disabled={submitting}
                placeholder="https://... or upload an image"
                onChange={(e) => setLogoUrl(e.currentTarget.value)}
              />
              <input
                ref={fileRef}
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
                onClick={() => fileRef.current?.click()}
              >
                {uploadingLogo ? "Uploading..." : "Upload"}
              </button>
            </div>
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
              {submitting ? "Submitting..." : "Submit for Approval"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
