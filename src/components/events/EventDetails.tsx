import Link from "next/link";
import {
  buildGoogleCalendarUrl,
  formatEventDateFull,
  formatEventDateLabel,
  formatEventDateTimeFull,
  formatEventTimeRange,
  formatLocationSummary,
  getClubInitials,
  getLifecycleLabel,
  getLifecycleTone,
  isRegistrationOpen,
} from "@/lib/events/format";
import type { EventDetailDto, EventResourceType } from "@/lib/events/types";
import type { EventDetails as RegistrationEventDetails } from "@/types/registration";
import { StatusBadge } from "../shared/StatusBadge";
import { TagChip } from "../shared/TagChip";
import SiteFooter from "../shared/SiteFooter";
import TopNavbar from "../shared/TopNavbar";
import EventCard from "./EventCard";
import EventRegistrationSection from "../registration/EventRegistrationSection";
import styles from "./EventDetails.module.css";

type EventDetailsProps = {
  event: EventDetailDto;
  isAuthenticated?: boolean;
  hasGoogleCalendarLinked?: boolean;
  initialIsRegistered?: boolean;
};

const RESOURCE_LABELS: Record<EventResourceType, string> = {
  recap: "Recap",
  slides: "Slides",
  photos: "Photos",
  video: "Video",
  link: "Link",
  other: "Resource",
};

function toRegistrationEvent(event: EventDetailDto): RegistrationEventDetails {
  return {
    id: event.id,
    slug: event.slug,
    title: event.title,
    dateDisplay: formatEventDateLabel(event.startAt),
    timeDisplay: formatEventTimeRange(event.startAt, event.endAt),
    startIso: event.startAt,
    endIso: event.endAt,
    location: formatLocationSummary(event),
    tags: [
      ...event.tags
        .filter((tag) => tag.slug !== "drl")
        .map((tag) => ({
          label: tag.name,
          variant: "default" as const,
        })),
      ...(event.hasDrl ? [{ label: "DRL", variant: "highlight" as const }] : []),
    ],
    conflict: null,
  };
}

export default function EventDetails({
  event,
  isAuthenticated = false,
  hasGoogleCalendarLinked = false,
  initialIsRegistered = false,
}: EventDetailsProps) {
  const statusTone = getLifecycleTone(event.lifecycle);
  const statusLabel = getLifecycleLabel(event.lifecycle);
  const dateLabel = formatEventDateFull(event.startAt);
  const timeLabel = formatEventTimeRange(event.startAt, event.endAt);
  const clubName = event.club?.name ?? "HCMUS Campus";
  const clubInitials = getClubInitials(clubName);
  const registrationOpen = isRegistrationOpen(event);
  const calendarUrl = buildGoogleCalendarUrl(event);
  const registrationEvent = toRegistrationEvent(event);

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
    <div className={styles.page}>
      <TopNavbar />

      <main className={styles.main}>
        <Link className={styles.backLink} href="/events">
          ← Back to feed
        </Link>

        <div className={styles.banner}>
          {event.bannerUrl ? (
            <img
              className={styles.bannerImage}
              src={event.bannerUrl}
              alt={event.title}
            />
          ) : (
            <span>{clubName} · {event.category}</span>
          )}
        </div>

        <section className={styles.eventHeading} aria-labelledby="event-title">
          <div className={styles.badges}>
            <StatusBadge tone={statusTone} shape="label">
              {statusLabel}
            </StatusBadge>
            <StatusBadge>{event.format}</StatusBadge>
            <StatusBadge>{event.category}</StatusBadge>
            {event.tags
              .filter((tag) => tag.slug !== "drl" && tag.name !== event.category)
              .map((tag) => (
                <TagChip key={tag.id}>{tag.name}</TagChip>
              ))}
            {event.hasDrl && <TagChip tone="drl">DRL eligible</TagChip>}
          </div>
          <h1 id="event-title">{event.title}</h1>
        </section>

        <div className={styles.detailsLayout}>
          <div className={styles.mainColumn}>
            <section
              className={styles.contentPanel}
              aria-labelledby="about-title"
            >
              <h2 id="about-title">About this event</h2>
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
                  No description has been provided by the organizer yet.
                </p>
              )}
            </section>

            {event.resources.length > 0 && (
              <section
                className={styles.contentPanel}
                aria-labelledby="resources-title"
              >
                <h2 id="resources-title">Resources &amp; materials</h2>
                <ul className={styles.resourceList}>
                  {event.resources.map((resource) => (
                    <li className={styles.resourceItem} key={resource.id}>
                      <div className={styles.resourceMeta}>
                        <StatusBadge>
                          {RESOURCE_LABELS[resource.resourceType]}
                        </StatusBadge>
                        <a
                          className={styles.resourceLink}
                          href={resource.url}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          {resource.title} ↗
                        </a>
                      </div>
                      {resource.description && (
                        <p className={styles.resourceDesc}>
                          {resource.description}
                        </p>
                      )}
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {event.hasDrl && (
              <section
                className={styles.pointsPanel}
                aria-labelledby="points-title"
              >
                <div className={styles.pointsHeader}>
                  <TagChip tone="drl">DRL</TagChip>
                  <h2 id="points-title">Điểm Rèn Luyện</h2>
                </div>
                <p>
                  This event is tagged as eligible for HCMUS Điểm Rèn Luyện
                  (student training points). Follow check-in instructions from{" "}
                  {clubName} during the session to record attendance.
                </p>
              </section>
            )}
          </div>

          <aside className={styles.sidebar} aria-label="Event information">
            <section className={styles.infoPanel}>
              <dl className={styles.infoList}>
                <div>
                  <dt>Date &amp; time</dt>
                  <dd>
                    {dateLabel} · {timeLabel} (GMT+7)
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

              {event.lifecycle === "archived" ? (
                <button
                  className={styles.registerButton}
                  type="button"
                  disabled
                >
                  Event ended
                </button>
              ) : deadlinePassed ? (
                <button
                  className={styles.registerButton}
                  type="button"
                  disabled
                >
                  Registration closed
                </button>
              ) : (
                <>
                  <EventRegistrationSection
                    event={registrationEvent}
                    isAuthenticated={isAuthenticated}
                    hasGoogleCalendarLinked={hasGoogleCalendarLinked}
                    initialIsRegistered={initialIsRegistered}
                  />
                  <p className={styles.actionHint}>
                    Registration is saved in Fomous. Google Calendar sync is optional.
                  </p>
                </>
              )}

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

              <a
                className={styles.calendarButton}
                href={calendarUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                Add to Google Calendar
              </a>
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
              {event.club?.description && (
                <p className={styles.clubDescription}>
                  {event.club.description}
                </p>
              )}
              {event.club && (
                <Link
                  className={styles.followButton}
                  href={`/events?club=${encodeURIComponent(event.club.slug)}`}
                >
                  View club events
                </Link>
              )}
            </section>
          </aside>
        </div>

        {event.relatedEvents.length > 0 && (
          <section className={styles.related} aria-labelledby="related-title">
            <h2 id="related-title">Related events</h2>
            <div className={styles.relatedGrid}>
              {event.relatedEvents.map((relatedEvent) => (
                <EventCard event={relatedEvent} key={relatedEvent.id} />
              ))}
            </div>
          </section>
        )}
      </main>

      <SiteFooter />
    </div>
  );
}
