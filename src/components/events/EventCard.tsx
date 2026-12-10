import Link from "next/link";
import {
  formatEventDateLabel,
  formatEventTimeRange,
  formatLocationSummary,
  getClubInitials,
  getLifecycleLabel,
  getLifecycleTone,
} from "@/lib/events/format";
import { toRegistrationEvent } from "@/lib/events/registration";
import type { EventSummaryDto } from "@/lib/events/types";
import EventRegistrationSection from "../registration/EventRegistrationSection";
import { StatusBadge } from "../shared/StatusBadge";
import { TagChip } from "../shared/TagChip";
import styles from "./EventCard.module.css";

type EventCardProps = {
  event: EventSummaryDto;
  isAuthenticated?: boolean;
  hasGoogleCalendarLinked?: boolean;
  initialIsRegistered?: boolean;
  onRegistered?: (eventId: string) => void;
  onUnregistered?: (eventId: string) => void;
};

export default function EventCard({
  event,
  isAuthenticated = false,
  hasGoogleCalendarLinked = false,
  initialIsRegistered = false,
  onRegistered,
  onUnregistered,
}: EventCardProps) {
  const statusText = getLifecycleLabel(event.lifecycle);
  const statusTone = getLifecycleTone(event.lifecycle);
  const dateLabel = formatEventDateLabel(event.startAt);
  const timeLabel = formatEventTimeRange(event.startAt, event.endAt);
  const locationLabel = formatLocationSummary(event);
  const clubName = event.club?.name ?? "HCMUS Campus";
  const clubInitials = getClubInitials(clubName);
  const deadlinePassed = Boolean(
    event.registrationDeadline &&
      new Date() > new Date(event.registrationDeadline),
  );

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
          {event.lifecycle === "archived" ? (
            <button
              className={styles.register}
              type="button"
              disabled
              title="This event has already ended."
            >
              Event ended
            </button>
          ) : deadlinePassed ? (
            <button
              className={styles.register}
              type="button"
              disabled
              title="Registration deadline has passed."
            >
              Registration closed
            </button>
          ) : (
            <EventRegistrationSection
              event={toRegistrationEvent(event)}
              isAuthenticated={isAuthenticated}
              hasGoogleCalendarLinked={hasGoogleCalendarLinked}
              initialIsRegistered={initialIsRegistered}
              variant="card"
              onRegistered={onRegistered ? () => onRegistered(event.id) : undefined}
              onUnregistered={
                onUnregistered ? () => onUnregistered(event.id) : undefined
              }
            />
          )}
        </div>
      </div>
    </article>
  );
}
