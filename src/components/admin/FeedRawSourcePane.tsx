"use client";

import { useEffect, useRef, useState } from "react";
import type { FeedReviewDetailDto } from "@/lib/feed/types";
import adminStyles from "./AdminDashboard.module.css";
import styles from "./FeedReview.module.css";

interface FeedRawSourcePaneProps {
  detail: FeedReviewDetailDto;
  isEventDraft: boolean;
  selectedBannerUrl: string;
  selectedRegUrl: string;
  selectedMeetUrl: string;
  isLocked: boolean;
  onPromoteToEvent: () => void;
  onSetBanner: (url: string) => void;
  onSetRegistrationUrl: (url: string) => void;
  onSetMeetingUrl: (url: string) => void;
}

function formatRawDate(iso: string | null, fallback: string | null): string {
  if (iso) {
    const d = new Date(iso);
    if (!Number.isNaN(d.getTime())) {
      return new Intl.DateTimeFormat("en-GB", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
        timeZone: "Asia/Ho_Chi_Minh",
      }).format(d);
    }
  }
  return fallback || "Unknown";
}

export default function FeedRawSourcePane({
  detail,
  isEventDraft,
  selectedBannerUrl,
  selectedRegUrl,
  selectedMeetUrl,
  isLocked,
  onPromoteToEvent,
  onSetBanner,
  onSetRegistrationUrl,
  onSetMeetingUrl,
}: FeedRawSourcePaneProps) {
  const [bodyMode, setBodyMode] = useState<"text" | "html">("text");
  const [copiedBody, setCopiedBody] = useState(false);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (lightboxUrl) {
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [lightboxUrl]);

  const { rawPost } = detail;

  async function handleCopyBody() {
    const content =
      bodyMode === "text" ? rawPost.bodyText || "" : rawPost.bodyHtml || "";
    if (!content) return;
    try {
      await navigator.clipboard.writeText(content);
      setCopiedBody(true);
      window.setTimeout(() => setCopiedBody(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  }

  return (
    <div className={styles.leftPaneScroll}>
      {/* Source Metadata Card */}
      <section className={styles.metaCard} aria-label="Raw post metadata">
        <div className={styles.metaHeader}>
          <div className="flex flex-wrap items-center gap-2">
            <span className={`${adminStyles.badge} ${adminStyles.badgeRole}`}>
              {rawPost.sourceSite}
            </span>
            {rawPost.sourceNote && (
              <span className="text-xs font-semibold text-[#505965]">
                {rawPost.sourceNote}
              </span>
            )}
          </div>
          <a
            href={rawPost.url}
            target="_blank"
            rel="noopener noreferrer"
            className={styles.miniBtn}
          >
            Open original post ↗
          </a>
        </div>

        <h2 className="m-0 text-base font-bold leading-snug text-[#1f2328]">
          {rawPost.title || "Untitled source post"}
        </h2>

        <div className={styles.metaGrid}>
          <div>
            <div className={styles.metaLabel}>Published</div>
            <div className={styles.metaValue}>
              {formatRawDate(rawPost.publishedAt, rawPost.publishedRaw)}
            </div>
          </div>
          <div>
            <div className={styles.metaLabel}>Fetched</div>
            <div className={styles.metaValue}>
              {formatRawDate(rawPost.fetchedAt, null)}
            </div>
          </div>
        </div>

        {rawPost.tags.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {rawPost.tags.map((tag) => (
              <span
                key={tag}
                className="rounded-md border border-[#d8dce2] bg-white px-2 py-0.5 text-xs font-semibold text-[#404852]"
              >
                {tag}
              </span>
            ))}
          </div>
        )}
      </section>

      {/* LLM Diagnostic Strip */}
      <section
        className={styles.diagnosticStrip}
        aria-label="Extraction diagnostic"
      >
        <div className={styles.sectionHeadingRow}>
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`${adminStyles.badge} ${
                isEventDraft ? adminStyles.badgeActive : adminStyles.badgeWarning
              }`}
            >
              {isEventDraft
                ? `Event${detail.eventType ? ` · ${detail.eventType}` : ""}`
                : "Non-Event"}
            </span>
            <span className="text-xs font-semibold text-[#505965]">
              Prompt {detail.promptVersion}
            </span>
          </div>
          {!isEventDraft && !isLocked && (
            <button
              type="button"
              className={`${adminStyles.button} ${adminStyles.primaryButton}`}
              onClick={onPromoteToEvent}
            >
              Promote to Event
            </button>
          )}
        </div>
        {detail.llmReason && (
          <p className="m-0 text-[13px] leading-relaxed text-[#404852]">
            {detail.llmReason}
          </p>
        )}
      </section>

      {/* Scraped Images / Poster Gallery */}
      <section className="grid gap-2.5" aria-label="Scraped images and posters">
        <div className={styles.sectionHeadingRow}>
          <h3 className={styles.sectionHeading}>
            Scraped Images &amp; Posters ({rawPost.imageUrls.length})
          </h3>
        </div>

        {rawPost.imageUrls.length === 0 ? (
          <p className="m-0 rounded-lg border border-dashed border-[#d8dce2] bg-[#fafafa] p-4 text-center text-xs text-[#505965]">
            No images were found in this post.
          </p>
        ) : (
          <div className={styles.posterGrid}>
            {rawPost.imageUrls.map((url, idx) => {
              const isSelected = selectedBannerUrl.trim() === url;
              return (
                <article
                  key={url}
                  className={`${styles.posterCard} ${
                    isSelected ? styles.posterCardSelected : ""
                  }`}
                >
                  <button
                    type="button"
                    className={styles.posterThumbBtn}
                    onClick={() => setLightboxUrl(url)}
                    aria-label={`Inspect image ${idx + 1} full size`}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={url}
                      alt={`Scraped poster ${idx + 1}`}
                      className={styles.posterThumbImg}
                    />
                  </button>
                  <div className={styles.posterFooter}>
                    <button
                      type="button"
                      disabled={isLocked}
                      className={`${styles.miniBtn} ${
                        isSelected ? styles.miniBtnActive : ""
                      }`}
                      onClick={() => onSetBanner(url)}
                    >
                      {isSelected ? "Active Banner" : "Set as Banner"}
                    </button>
                    <button
                      type="button"
                      className={styles.miniBtn}
                      onClick={() => setLightboxUrl(url)}
                    >
                      Zoom
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Raw Post Body */}
      <section className="grid gap-2.5" aria-label="Raw post content">
        <div className={styles.sectionHeadingRow}>
          <h3 className={styles.sectionHeading}>Raw Post Body</h3>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              className={`${styles.miniBtn} ${
                bodyMode === "text" ? styles.miniBtnActive : ""
              }`}
              onClick={() => setBodyMode("text")}
            >
              Text
            </button>
            <button
              type="button"
              className={`${styles.miniBtn} ${
                bodyMode === "html" ? styles.miniBtnActive : ""
              }`}
              onClick={() => setBodyMode("html")}
            >
              Raw HTML
            </button>
            <button
              type="button"
              className={styles.miniBtn}
              onClick={() => void handleCopyBody()}
            >
              {copiedBody ? "Copied" : "Copy"}
            </button>
          </div>
        </div>

        <div className={styles.bodyBox}>
          {bodyMode === "text" ? (
            rawPost.bodyText ? (
              rawPost.bodyText
                .split(/\n{2,}/)
                .map((p) => p.trim())
                .filter(Boolean)
                .map((paragraph, idx) => <p key={idx}>{paragraph}</p>)
            ) : (
              <p className="text-[#505965]">
                No body text was extracted from this post (announcement details
                may live inside the poster image above).
              </p>
            )
          ) : (
            <pre className={styles.htmlCode}>
              <code>{rawPost.bodyHtml || "No raw HTML stored."}</code>
            </pre>
          )}
        </div>
      </section>

      {/* Outbound Links */}
      <section className="grid gap-2.5" aria-label="Scraped outbound links">
        <div className={styles.sectionHeadingRow}>
          <h3 className={styles.sectionHeading}>
            Outbound Links ({rawPost.outboundLinks.length})
          </h3>
        </div>

        {rawPost.outboundLinks.length === 0 ? (
          <p className="m-0 rounded-lg border border-dashed border-[#d8dce2] bg-[#fafafa] p-4 text-center text-xs text-[#505965]">
            No outbound links were stored.
          </p>
        ) : (
          <div className={styles.linkList}>
            {rawPost.outboundLinks.map((url) => {
              const isReg = selectedRegUrl.trim() === url;
              const isMeet = selectedMeetUrl.trim() === url;
              return (
                <div key={url} className={styles.linkRow}>
                  <span className={styles.linkUrl}>{url}</span>
                  <div className={styles.linkActions}>
                    <button
                      type="button"
                      disabled={isLocked}
                      className={`${styles.miniBtn} ${
                        isReg ? styles.miniBtnActive : ""
                      }`}
                      onClick={() => onSetRegistrationUrl(url)}
                    >
                      {isReg ? "Active Reg URL" : "→ Use as Reg URL"}
                    </button>
                    <button
                      type="button"
                      disabled={isLocked}
                      className={`${styles.miniBtn} ${
                        isMeet ? styles.miniBtnActive : ""
                      }`}
                      onClick={() => onSetMeetingUrl(url)}
                    >
                      {isMeet ? "Active Meet URL" : "→ Use as Meet URL"}
                    </button>
                    <a
                      href={url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={styles.miniBtn}
                    >
                      Open ↗
                    </a>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Native Full-Resolution Poster Lightbox */}
      <dialog
        ref={dialogRef}
        className={styles.nativeDialog}
        aria-label="Poster full-resolution preview"
        onClose={() => setLightboxUrl(null)}
        onClick={(e) => {
          if (e.target === dialogRef.current) setLightboxUrl(null);
        }}
      >
        {lightboxUrl && (
          <div className={styles.dialogBody}>
            <div className={styles.sectionHeadingRow}>
              <strong className="text-sm">Scraped Poster Inspection</strong>
              <button
                type="button"
                className={styles.miniBtn}
                onClick={() => setLightboxUrl(null)}
              >
                Close
              </button>
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={lightboxUrl}
              alt="Full-resolution scraped poster"
              className={styles.lightboxImg}
            />
            <div className="flex flex-wrap justify-between items-center gap-2">
              <a
                href={lightboxUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={styles.miniBtn}
              >
                Open image in new tab ↗
              </a>
              {!isLocked && (
                <button
                  type="button"
                  className={`${adminStyles.button} ${adminStyles.primaryButton}`}
                  onClick={() => {
                    onSetBanner(lightboxUrl);
                    setLightboxUrl(null);
                  }}
                >
                  Set as Event Banner
                </button>
              )}
            </div>
          </div>
        )}
      </dialog>
    </div>
  );
}
