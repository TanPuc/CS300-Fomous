import Link from "next/link";
import {
  formatEventDateLabel,
  formatEventTimeRange,
  formatLocationSummary,
  getClubInitials,
  getLifecycleLabel,
  getLifecycleTone,
  isRegistrationOpen,
} from "@/lib/events/format";
import type { EventSummaryDto } from "@/lib/events/types";
import { StatusBadge } from "../shared/StatusBadge";
import { TagChip } from "../shared/TagChip";
import styles from "./EventCard.module.css";

type EventCardProps = {
  event: EventSummaryDto;
};

export default function EventCard({ event }: EventCardProps) {
  const statusText = getLifecycleLabel(event.lifecycle);
  const statusTone = getLifecycleTone(event.lifecycle);
  const dateLabel = formatEventDateLabel(event.startAt);
  const timeLabel = formatEventTimeRange(event.startAt, event.endAt);
  const locationLabel = formatLocationSummary(event);
  const clubName = event.club?.name ?? "HCMUS Campus";
  const clubInitials = getClubInitials(clubName);
  const canRegister = isRegistrationOpen(event);
  const registerTitle =
    event.lifecycle === "archived"
      ? "This event has already ended."
      : event.registrationUrl
        ? "Registration deadline has passed."
        : "No external registration link provided.";

  return (
    <article className={styles.card}>
      <Link
        className={styles.stretchedLink}
        href={`/events/${event.slug}`}
        aria-label={`Open event details: ${event.title}`}
      />
      <div className={styles.banner}>
        {event.bannerUrl ? (
          <img
            className={styles.bannerImage}
            src={event.bannerUrl}
            alt={event.title}
          />
        ) : (
          <span>{event.category}</span>
        )}
      </div>
      <div className={styles.content}>
        <div className={styles.badges}>
          <StatusBadge tone={statusTone} shape="label">
            {statusText}
          </StatusBadge>
          <StatusBadge>{event.format}</StatusBadge>
        </div>
        <h2 className={styles.title}>{event.title}</h2>
        <p className={styles.date}>
          {dateLabel} · {timeLabel}
        </p>
        <p className={styles.location}>{locationLabel}</p>
        <div className={styles.tags} aria-label="Event tags">
          {event.tags.map((tag) => (
            <TagChip
              key={tag.id}
              tone={tag.slug === "drl" ? "drl" : "neutral"}
            >
              {tag.name}
            </TagChip>
          ))}
        </div>
        <div className={styles.hostRow}>
          <span className={styles.clubMark} aria-hidden="true">
            {clubInitials}
          </span>
          <span className={styles.clubName}>{clubName}</span>
          {canRegister && event.registrationUrl ? (
            <a
              className={styles.register}
              href={event.registrationUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              Register
            </a>
          ) : (
            <button
              className={styles.register}
              type="button"
              disabled
              title={registerTitle}
            >
              {event.lifecycle === "archived" ? "Past" : "Register"}
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
