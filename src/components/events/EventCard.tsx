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
import type { EventSummaryDto, EventTagDto } from "@/lib/events/types";
import EventRegistrationSection from "../registration/EventRegistrationSection";
import { StatusBadge } from "../shared/StatusBadge";
import { TagChip } from "../shared/TagChip";
import { FollowableTagChip } from "../subscriptions/FollowableTagChip";
import styles from "./EventCard.module.css";

type EventCardProps = {
  event: EventSummaryDto;
  isAuthenticated?: boolean;
  hasGoogleCalendarLinked?: boolean;
  initialIsRegistered?: boolean;
  followedTagIds?: ReadonlySet<string>;
  pendingTagIds?: ReadonlySet<string>;
  onToggleTag?: (tag: Pick<EventTagDto, "id" | "name" | "slug">) => void;
  onRegistered?: (eventId: string) => void;
  onUnregistered?: (eventId: string) => void;
  previewMode?: boolean;
};

export default function EventCard({
  event,
  isAuthenticated = false,
  hasGoogleCalendarLinked = false,
  initialIsRegistered = false,
  followedTagIds,
  pendingTagIds,
  onToggleTag,
  onRegistered,
  onUnregistered,
  previewMode = false,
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
      {!previewMode && (
        <Link
          className={styles.stretchedLink}
          href={`/events/${event.slug}`}
          aria-label={`Open event details: ${event.title}`}
        />
      )}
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
          {event.tags.map((tag) =>
            onToggleTag ? (
              <FollowableTagChip
                key={tag.id}
                tag={tag}
                tone={tag.slug === "drl" ? "drl" : "neutral"}
                isFollowed={Boolean(followedTagIds?.has(tag.id))}
                isPending={Boolean(pendingTagIds?.has(tag.id))}
                onToggleFollow={onToggleTag}
              />
            ) : (
              <TagChip
                key={tag.id}
                tone={tag.slug === "drl" ? "drl" : "neutral"}
              >
                {tag.name}
              </TagChip>
            ),
          )}
        </div>
        <div className={styles.hostRow}>
          {event.club && !previewMode ? (
            <Link
              href={`/clubs/${event.club.slug}`}
              className={styles.clubLink}
              aria-label={`View ${clubName} profile`}
            >
              <span className={styles.clubMark} aria-hidden="true">
                {clubInitials}
              </span>
              <span className={styles.clubName}>{clubName}</span>
            </Link>
          ) : (
            <>
              <span className={styles.clubMark} aria-hidden="true">
                {clubInitials}
              </span>
              <span className={styles.clubName}>{clubName}</span>
            </>
          )}
          {previewMode ? (
            <button
              className={styles.register}
              type="button"
              disabled
              title="Student registration action preview"
            >
              {event.lifecycle === "archived"
                ? "Event ended"
                : deadlinePassed
                  ? "Registration closed"
                  : "Register"}
            </button>
          ) : event.lifecycle === "archived" ? (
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
