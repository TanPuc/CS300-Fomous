"use client";

import {
  formatDrlBadgeText,
  getDrlSectionForCode,
  getDrlSubcategory,
} from "@/lib/events/drl";
import {
  formatEventDateFull,
  formatEventDateTimeFull,
  formatEventTimeRange,
  formatLocationSummary,
  getClubInitials,
  getLifecycleLabel,
  getLifecycleTone,
  isRegistrationOpen,
} from "@/lib/events/format";
import type { EventDetailDto } from "@/lib/events/types";
import { StatusBadge } from "../shared/StatusBadge";
import { TagChip } from "../shared/TagChip";
import styles from "./EventDetails.module.css";

interface EventDetailPreviewProps {
  event: EventDetailDto;
  hasMissingSchedule?: boolean;
  onRequestEdit?: () => void;
}

export default function EventDetailPreview({
  event,
  hasMissingSchedule = false,
  onRequestEdit,
}: EventDetailPreviewProps) {
  const statusTone = getLifecycleTone(event.lifecycle);
  const statusLabel = getLifecycleLabel(event.lifecycle);
  const drlSubcategory = getDrlSubcategory(event.drlCategory);
  const drlSection = getDrlSectionForCode(event.drlCategory);
  const dateLabel = hasMissingSchedule
    ? "Date not set yet"
    : formatEventDateFull(event.startAt);
  const timeLabel = hasMissingSchedule
    ? "Set start & end time"
    : formatEventTimeRange(event.startAt, event.endAt);
  const clubName = event.club?.name ?? "HCMUS Campus";
  const clubInitials = getClubInitials(clubName);
  const registrationOpen = isRegistrationOpen(event);
  const deadlinePassed = Boolean(
    event.registrationDeadline &&
      new Date() > new Date(event.registrationDeadline),
  );

  let registrationStatusText =
    "Register to save your spot and optionally sync to Google Calendar.";
  if (event.lifecycle === "archived") {
    registrationStatusText = event.registrationDeadline
      ? `Closed · Deadline was ${formatEventDateTimeFull(event.registrationDeadline)}`
      : "Event has ended.";
  } else if (event.registrationDeadline) {
    registrationStatusText = deadlinePassed
      ? `Closed · Deadline was ${formatEventDateTimeFull(event.registrationDeadline)}`
      : `Open until ${formatEventDateTimeFull(event.registrationDeadline)}`;
  }

  return (
    <div className="bg-white text-[#1f2328]">
      <div className={styles.banner}>
        {event.bannerUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            className={styles.bannerImage}
            src={event.bannerUrl}
            alt={event.title}
          />
        ) : (
          <span>
            {clubName} · {event.category} (No banner selected)
          </span>
        )}
      </div>

      <section className={styles.eventHeading} aria-label="Event preview heading">
        <div className={styles.badges}>
          <StatusBadge tone={statusTone} shape="label">
            {statusLabel}
          </StatusBadge>
          <StatusBadge>{event.format}</StatusBadge>
          <StatusBadge>{event.category}</StatusBadge>
          {event.tags
            .filter((tag) => tag.slug !== "drl")
            .map((tag) => (
              <TagChip key={tag.id}>{tag.name}</TagChip>
            ))}
          {event.hasDrl && (
            <TagChip tone="drl">
              {formatDrlBadgeText(event.drlCategory, event.drlPoints)}
            </TagChip>
          )}
        </div>
        <h2 className="m-0 text-[26px] font-bold leading-[1.25] tracking-[-0.02em] text-[#1f2328]">
          {event.title}
        </h2>
        {onRequestEdit && (
          <p className={styles.previewNote}>
            Preview mirrors the student event page.{" "}
            <button
              type="button"
              onClick={onRequestEdit}
              className="border-0 bg-transparent p-0 font-semibold text-[#003f88] underline underline-offset-2 cursor-pointer"
            >
              Switch to Edit Fields
            </button>{" "}
            to refine details.
          </p>
        )}
      </section>

      <div className={styles.detailsLayout}>
        <div className={styles.mainColumn}>
          <section className={styles.contentPanel}>
            <h2>About this event</h2>
            {event.description ? (
              <div className={styles.description}>
                {event.description
                  .split(/\n{2,}/)
                  .map((paragraph) => paragraph.trim())
                  .filter(Boolean)
                  .map((paragraph, index) => (
                    <p key={index}>{paragraph}</p>
                  ))}
              </div>
            ) : (
              <p className={styles.placeholderCopy}>
                No description extracted yet. Add a summary in Edit Fields.
              </p>
            )}
          </section>

          {event.hasDrl && (
            <section className={styles.pointsPanel}>
              <div className={styles.pointsHeader}>
                <TagChip tone="drl">
                  {formatDrlBadgeText(event.drlCategory, event.drlPoints)}
                </TagChip>
                <h2>Điểm Rèn Luyện</h2>
              </div>
              {drlSubcategory && drlSection ? (
                <p>
                  <strong>
                    Mục {drlSection.section} · Tiêu chí {drlSubcategory.code}
                  </strong>{" "}
                  — {drlSubcategory.titleVi}
                  {event.drlPoints ? ` (+${event.drlPoints} điểm). ` : ". "}
                  Follow check-in instructions from {clubName} during the
                  session to record attendance.
                </p>
              ) : (
                <p>
                  This event is tagged as eligible for HCMUS Điểm Rèn Luyện
                  (student training points).
                </p>
              )}
            </section>
          )}
        </div>

        <aside className={styles.sidebar} aria-label="Event summary preview">
          <section className={styles.infoPanel}>
            <dl className={styles.infoList}>
              <div>
                <dt>Date &amp; time</dt>
                <dd>
                  {dateLabel} · {timeLabel}{" "}
                  {!hasMissingSchedule ? "(GMT+7)" : ""}
                </dd>
              </div>
              <div>
                <dt>Location</dt>
                <dd>
                  <span>{formatLocationSummary(event)}</span>
                  {event.locationAddress && (
                    <span className={styles.subDetail}>
                      {event.locationAddress}
                    </span>
                  )}
                  {event.meetingUrl && (
                    <a
                      className={styles.inlineLink}
                      href={event.meetingUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Join meeting link ↗
                    </a>
                  )}
                </dd>
              </div>
              <div>
                <dt>Format</dt>
                <dd>{event.format}</dd>
              </div>
              <div>
                <dt>Registration</dt>
                <dd>{registrationStatusText}</dd>
              </div>
            </dl>

            <button
              className={styles.registerButton}
              type="button"
              disabled
              title="Student registration action preview"
            >
              {event.lifecycle === "archived"
                ? "Event ended"
                : deadlinePassed
                  ? "Registration closed"
                  : "Register for event"}
            </button>

            {registrationOpen && event.registrationUrl && (
              <a
                className={styles.calendarButton}
                href={event.registrationUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                External registration form ↗
              </a>
            )}
          </section>

          <section className={styles.hostPanel}>
            <h2>Hosted by</h2>
            <div className={styles.host}>
              <span className={styles.clubMark} aria-hidden="true">
                {clubInitials}
              </span>
              <div>
                <p>{clubName}</p>
                <span>
                  {event.club ? "Verified HCMUS club" : "HCMUS campus event"}
                </span>
              </div>
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}
