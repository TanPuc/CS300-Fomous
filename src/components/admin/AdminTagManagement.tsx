"use client";

import { useCallback, useEffect, useState } from "react";
import Modal from "../shared/Modal";
import styles from "./AdminDashboard.module.css";

export type AdminTagDto = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  color: string | null;
  isActive: boolean;
  isSystem: boolean;
  eventCount: number;
  subscriberCount: number;
  createdAt: string;
  updatedAt: string;
};

const PRESET_COLORS = [
  "#2563EB",
  "#7C3AED",
  "#0D9488",
  "#D97706",
  "#DC2626",
  "#DB2777",
  "#059669",
  "#475569",
];

type AdminTagManagementProps = {
  onStatusNotice: (message: string) => void;
};

function tagColor(tag: Pick<AdminTagDto, "isSystem" | "color">): string {
  return tag.isSystem ? "#B45309" : tag.color || "#5b626b";
}

function formatUsage(tag: Pick<AdminTagDto, "eventCount" | "subscriberCount">): string {
  const eventsLabel = `${tag.eventCount} ${tag.eventCount === 1 ? "event" : "events"}`;
  const subsLabel = `${tag.subscriberCount} ${tag.subscriberCount === 1 ? "subscriber" : "subscribers"}`;
  return `${eventsLabel} · ${subsLabel}`;
}

export default function AdminTagManagement({
  onStatusNotice,
}: AdminTagManagementProps) {
  const [tags, setTags] = useState<AdminTagDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [createName, setCreateName] = useState("");
  const [createColor, setCreateColor] = useState("#2563EB");
  const [createDescription, setCreateDescription] = useState("");
  const [createError, setCreateError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const [editingTag, setEditingTag] = useState<AdminTagDto | null>(null);
  const [editName, setEditName] = useState("");
  const [editColor, setEditColor] = useState("#2563EB");
  const [editDescription, setEditDescription] = useState("");
  const [editError, setEditError] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  const [deletingTag, setDeletingTag] = useState<AdminTagDto | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadTags = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/tags", { cache: "no-store" });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(body?.error?.message || "Failed to load tags.");
      }
      setTags((body?.data ?? []) as AdminTagDto[]);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load tags.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetch("/api/admin/tags", { cache: "no-store" })
      .then(async (res) => {
        const body = await res.json().catch(() => null);
        if (!res.ok) {
          throw new Error(body?.error?.message || "Failed to load tags.");
        }
        if (active) {
          setTags((body?.data ?? []) as AdminTagDto[]);
          setError(null);
        }
      })
      .catch((err: unknown) => {
        if (active) {
          setError(err instanceof Error ? err.message : "Failed to load tags.");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);
    if (!createName.trim()) {
      setCreateError("Tag name is required.");
      return;
    }

    setCreating(true);
    try {
      const res = await fetch("/api/admin/tags", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: createName.trim(),
          color: createColor,
          description: createDescription.trim() || null,
        }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        setCreateError(body?.error?.message || "Could not create tag.");
        return;
      }
      setCreateName("");
      setCreateDescription("");
      setCreateColor("#2563EB");
      onStatusNotice("Tag taxonomy saved successfully.");
      await loadTags();
    } finally {
      setCreating(false);
    }
  };

  const openEditDialog = (tag: AdminTagDto) => {
    setEditingTag(tag);
    setEditName(tag.name);
    setEditColor(tag.color || "#2563EB");
    setEditDescription(tag.description || "");
    setEditError(null);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTag) return;
    setEditError(null);
    setSavingEdit(true);
    try {
      const res = await fetch(`/api/admin/tags/${editingTag.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: editName.trim(),
          color: editColor,
          description: editDescription.trim() || null,
        }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        setEditError(body?.error?.message || "Could not save tag.");
        return;
      }
      setEditingTag(null);
      onStatusNotice("Tag taxonomy saved successfully.");
      await loadTags();
    } finally {
      setSavingEdit(false);
    }
  };

  const handleReactivate = async (tag: AdminTagDto) => {
    setError(null);
    const res = await fetch(`/api/admin/tags/${tag.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isActive: true }),
    });
    const body = await res.json().catch(() => null);
    if (!res.ok) {
      setError(body?.error?.message || "Could not reactivate tag.");
      return;
    }
    onStatusNotice(`Tag "${tag.name}" reactivated.`);
    await loadTags();
  };

  const handleConfirmDelete = async () => {
    if (!deletingTag) return;
    setDeleting(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/tags/${deletingTag.id}`, {
        method: "DELETE",
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        setError(body?.error?.message || "Could not delete tag.");
        setDeletingTag(null);
        return;
      }
      setDeletingTag(null);
      onStatusNotice(
        body?.message ||
          `Tag "${deletingTag.name}" removed from active discovery.`,
      );
      await loadTags();
    } finally {
      setDeleting(false);
    }
  };

  const previewColor = /^#[0-9A-Fa-f]{6}$/.test(createColor)
    ? createColor
    : "#2563EB";

  return (
    <section
      id="panel-tags"
      role="tabpanel"
      aria-labelledby="tab-tags"
      className={styles.tagStack}
    >
      <div className={styles.card}>
        <h2 className={styles.sectionHeading}>Add tag</h2>
        <p className={styles.sectionSubtitle}>
          Create custom event taxonomy tags used in student discovery and subscriptions.
        </p>

        <form onSubmit={handleCreate} className={styles.tagForm}>
          <div className={styles.tagFormGrid}>
            <div className={styles.field}>
              <label htmlFor="tag-create-name">Tag name</label>
              <input
                id="tag-create-name"
                type="text"
                maxLength={50}
                className={styles.input}
                placeholder="e.g. Competition"
                value={createName}
                onChange={(e) => setCreateName(e.currentTarget.value)}
              />
            </div>

            <div className={styles.field}>
              <label htmlFor="tag-create-color">Badge colour</label>
              <div className={styles.colorControl}>
                <input
                  id="tag-create-color"
                  type="text"
                  className={`${styles.input} ${styles.colorInput}`}
                  value={createColor}
                  onChange={(e) => setCreateColor(e.currentTarget.value)}
                />
                <div
                  className={styles.swatchGroup}
                  role="group"
                  aria-label="Color presets"
                >
                  {PRESET_COLORS.map((hex) => {
                    const selected = createColor.toUpperCase() === hex;
                    return (
                      <button
                        key={hex}
                        type="button"
                        aria-label={`Select color ${hex}`}
                        aria-pressed={selected}
                        onClick={() => setCreateColor(hex)}
                        className={`${styles.swatchButton} ${selected ? styles.swatchButtonSelected : ""}`}
                        style={{ backgroundColor: hex }}
                      />
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          <div className={styles.field}>
            <label htmlFor="tag-create-description">Description (optional)</label>
            <input
              id="tag-create-description"
              type="text"
              maxLength={300}
              className={styles.input}
              placeholder="Short description shown on Subscriptions"
              value={createDescription}
              onChange={(e) => setCreateDescription(e.currentTarget.value)}
            />
          </div>

          <div className={styles.tagFormFooter}>
            <div className={styles.tagPreviewRow}>
              <span>Live preview:</span>
              <span data-testid="tag-live-preview" className={styles.tagPill}>
                <span
                  className={styles.tagDot}
                  style={{ backgroundColor: previewColor }}
                  aria-hidden="true"
                />
                {createName.trim() || "Tag preview"}
              </span>
            </div>

            <button
              type="submit"
              className={`${styles.button} ${styles.primaryButton}`}
              disabled={creating}
            >
              {creating ? "Saving..." : "Save tag"}
            </button>
          </div>

          {createError && (
            <div role="alert" className={styles.errorBanner}>
              <span>{createError}</span>
            </div>
          )}
        </form>
      </div>

      <div className={styles.card}>
        <h2 className={styles.sectionHeading}>Tag catalog</h2>
        {error && (
          <div role="alert" className={`${styles.errorBanner} mt-3`}>
            <span>{error}</span>
            <button
              type="button"
              className={styles.button}
              onClick={() => void loadTags()}
            >
              Retry
            </button>
          </div>
        )}

        {loading ? (
          <p role="status" className={styles.sectionSubtitle}>
            Loading tags…
          </p>
        ) : (
          <>
            <div className={`${styles.tableWrap} mt-4`}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>Tag</th>
                    <th>Status</th>
                    <th>Usage</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {tags.map((tag) => (
                    <tr key={tag.id} data-tag-slug={tag.slug}>
                      <td>
                        <div className={styles.tagTitleGroup}>
                          <span className={styles.tagPill}>
                            <span
                              className={styles.tagDot}
                              style={{ backgroundColor: tagColor(tag) }}
                              aria-hidden="true"
                            />
                            {tag.name}
                          </span>
                          {tag.isSystem && (
                            <span className={`${styles.badge} ${styles.badgeSystem}`}>
                              System tag · Fixed amber
                            </span>
                          )}
                        </div>
                        <div className={styles.secondaryText}>
                          {tag.isSystem
                            ? "Cannot be renamed or deleted."
                            : tag.description || tag.slug}
                        </div>
                      </td>
                      <td>
                        <span
                          className={`${styles.badge} ${
                            tag.isActive ? styles.badgeActive : styles.badgeSuspended
                          }`}
                        >
                          {tag.isActive ? "Active" : "Inactive"}
                        </span>
                      </td>
                      <td className={styles.usageCell}>{formatUsage(tag)}</td>
                      <td>
                        {tag.isSystem ? (
                          <span className={styles.secondaryText}>Protected</span>
                        ) : (
                          <div className={styles.tagActions}>
                            <button
                              type="button"
                              className={styles.button}
                              aria-label={`Rename ${tag.name}`}
                              onClick={() => openEditDialog(tag)}
                            >
                              Rename
                            </button>
                            {!tag.isActive && (
                              <button
                                type="button"
                                className={styles.button}
                                aria-label={`Activate ${tag.name}`}
                                onClick={() => void handleReactivate(tag)}
                              >
                                Activate
                              </button>
                            )}
                            <button
                              type="button"
                              className={`${styles.button} ${styles.dangerButton}`}
                              aria-label={`Delete ${tag.name}`}
                              onClick={() => setDeletingTag(tag)}
                            >
                              Delete
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className={`${styles.mobileList} mt-4`}>
              {tags.map((tag) => (
                <article
                  key={tag.id}
                  data-tag-slug={tag.slug}
                  className={styles.mobileCard}
                >
                  <div className={styles.mobileCardTop}>
                    <div className={styles.tagTitleGroup}>
                      <span className={styles.tagPill}>
                        <span
                          className={styles.tagDot}
                          style={{ backgroundColor: tagColor(tag) }}
                          aria-hidden="true"
                        />
                        {tag.name}
                      </span>
                      <span
                        className={`${styles.badge} ${
                          tag.isActive ? styles.badgeActive : styles.badgeSuspended
                        }`}
                      >
                        {tag.isActive ? "Active" : "Inactive"}
                      </span>
                    </div>
                  </div>
                  {tag.isSystem && (
                    <span className={`${styles.badge} ${styles.badgeSystem}`}>
                      System tag · Fixed amber
                    </span>
                  )}
                  <div className={styles.secondaryText}>
                    {tag.isSystem
                      ? "Cannot be renamed or deleted."
                      : tag.description || tag.slug}
                  </div>
                  <div className={styles.usageCell}>{formatUsage(tag)}</div>
                  {!tag.isSystem && (
                    <div className={styles.tagActions}>
                      <button
                        type="button"
                        className={styles.button}
                        aria-label={`Rename ${tag.name}`}
                        onClick={() => openEditDialog(tag)}
                      >
                        Rename
                      </button>
                      {!tag.isActive && (
                        <button
                          type="button"
                          className={styles.button}
                          aria-label={`Activate ${tag.name}`}
                          onClick={() => void handleReactivate(tag)}
                        >
                          Activate
                        </button>
                      )}
                      <button
                        type="button"
                        className={`${styles.button} ${styles.dangerButton}`}
                        aria-label={`Delete ${tag.name}`}
                        onClick={() => setDeletingTag(tag)}
                      >
                        Delete
                      </button>
                    </div>
                  )}
                </article>
              ))}
            </div>
          </>
        )}
      </div>

      {editingTag && (
        <Modal
          aria-label="Rename tag"
          onDismiss={() => setEditingTag(null)}
          style={{ maxWidth: 480 }}
        >
          <form onSubmit={handleSaveEdit} className={styles.tagDialogBody}>
            <h2 className={styles.tagDialogTitle}>Rename tag</h2>

            <div className={styles.field}>
              <label htmlFor="rename-tag-name">Tag name</label>
              <input
                id="rename-tag-name"
                type="text"
                maxLength={50}
                className={styles.input}
                value={editName}
                onChange={(e) => setEditName(e.currentTarget.value)}
              />
            </div>

            <div className={styles.field}>
              <label htmlFor="rename-tag-color">Badge colour</label>
              <div className={styles.colorControl}>
                <input
                  id="rename-tag-color"
                  type="text"
                  className={`${styles.input} ${styles.colorInput}`}
                  value={editColor}
                  onChange={(e) => setEditColor(e.currentTarget.value)}
                />
                <div
                  className={styles.swatchGroup}
                  role="group"
                  aria-label="Edit color presets"
                >
                  {PRESET_COLORS.map((hex) => {
                    const selected = editColor.toUpperCase() === hex;
                    return (
                      <button
                        key={hex}
                        type="button"
                        aria-label={`Select color ${hex}`}
                        aria-pressed={selected}
                        onClick={() => setEditColor(hex)}
                        className={`${styles.swatchButton} ${selected ? styles.swatchButtonSelected : ""}`}
                        style={{ backgroundColor: hex }}
                      />
                    );
                  })}
                </div>
              </div>
            </div>

            <div className={styles.field}>
              <label htmlFor="rename-tag-description">Description</label>
              <input
                id="rename-tag-description"
                type="text"
                maxLength={300}
                className={styles.input}
                value={editDescription}
                onChange={(e) => setEditDescription(e.currentTarget.value)}
              />
            </div>

            {editError && (
              <div role="alert" className={styles.errorBanner}>
                <span>{editError}</span>
              </div>
            )}

            <div className={styles.dialogFooter}>
              <button
                type="button"
                className={styles.button}
                onClick={() => setEditingTag(null)}
              >
                Cancel
              </button>
              <button
                type="submit"
                className={`${styles.button} ${styles.primaryButton}`}
                disabled={savingEdit}
              >
                {savingEdit ? "Saving..." : "Rename"}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {deletingTag && (
        <Modal
          aria-label="Delete tag"
          onDismiss={() => setDeletingTag(null)}
          style={{ maxWidth: 460 }}
        >
          <div className={styles.tagDialogBody}>
            <h2 className={styles.tagDialogTitle}>
              Delete &ldquo;{deletingTag.name}&rdquo;?
            </h2>
            <p className={styles.tagDialogText}>
              {deletingTag.eventCount}{" "}
              {deletingTag.eventCount === 1 ? "event" : "events"} and{" "}
              {deletingTag.subscriberCount} student{" "}
              {deletingTag.subscriberCount === 1
                ? "subscription"
                : "subscriptions"}{" "}
              use this tag.{" "}
              {deletingTag.eventCount > 0 || deletingTag.subscriberCount > 0
                ? "Confirming will deactivate this tag from active discovery while keeping existing event history intact."
                : "This unused tag will be permanently deleted."}
            </p>
            <div className={styles.dialogFooter}>
              <button
                type="button"
                className={styles.button}
                onClick={() => setDeletingTag(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className={`${styles.button} ${styles.dangerButton}`}
                disabled={deleting}
                onClick={() => void handleConfirmDelete()}
              >
                {deleting
                  ? "Removing..."
                  : deletingTag.eventCount > 0 || deletingTag.subscriberCount > 0
                    ? "Deactivate tag"
                    : "Confirm delete"}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </section>
  );
}
