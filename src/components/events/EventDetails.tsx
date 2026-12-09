import Link from "next/link";
import type { DemoEvent } from "@/lib/demo-events";
import { getDemoEventEndIso, getDemoEventStartIso } from "@/lib/demo-events";
import type { EventDetails as RegistrationEventDetails } from "@/types/registration";
import { StatusBadge } from "../shared/StatusBadge";
import { TagChip } from "../shared/TagChip";
import SiteFooter from "../shared/SiteFooter";
import TopNavbar from "../shared/TopNavbar";
import EventCard from "./EventCard";
import EventRegistrationSection from "../registration/EventRegistrationSection";
import styles from "./EventDetails.module.css";

type EventDetailsProps = {
  event: DemoEvent;
  relatedEvents: DemoEvent[];
  isAuthenticated?: boolean;
  hasGoogleCalendarLinked?: boolean;
  initialIsRegistered?: boolean;
};

const statusLabels = {
  upcoming: "Upcoming",
  happening: "Happening Now",
  past: "Past",
};

function toRegistrationEvent(event: DemoEvent): RegistrationEventDetails {
  return {
    id: event.slug, // demo fallback; real DB wiring should pass the UUID id
    slug: event.slug,
    title: event.title,
    dateDisplay: event.dateLabel,
    timeDisplay: event.timeLabel,
    startIso: getDemoEventStartIso(event),
    endIso: getDemoEventEndIso(event),
    location: event.location,
    tags: event.tags.map((tag) => ({
      label: tag,
      variant: tag === "DRL" ? "highlight" : "default",
    })),
    conflict: null,
  };
}

export default function EventDetails({
  event,
  relatedEvents,
  isAuthenticated = false,
  hasGoogleCalendarLinked = false,
  initialIsRegistered = false,
}: EventDetailsProps) {
  const statusTone = event.status === "happening" ? "happening" : event.status;
  const registrationEvent = toRegistrationEvent(event);

  return (
    <div className={styles.page}>
      <TopNavbar />

      <main className={styles.main}>
        <Link className={styles.backLink} href="/events">
          ← Back to feed
        </Link>

        <div className={styles.banner} aria-label="Event banner placeholder">
          <span>Event banner (16:5)</span>
        </div>

        <section className={styles.eventHeading} aria-labelledby="event-title">
          <div className={styles.badges}>
            <StatusBadge tone={statusTone} shape="label">
              {statusLabels[event.status]}
            </StatusBadge>
            <StatusBadge>{event.format}</StatusBadge>
            <StatusBadge>{event.category}</StatusBadge>
            {event.drl && <TagChip tone="drl">DRL · points pending</TagChip>}
          </div>
          <h1 id="event-title">{event.title}</h1>
          <p className={styles.previewNote}>
            Preview event — Details will be replaced with live event information when it is available.
          </p>
        </section>

        <div className={styles.detailsLayout}>
          <div className={styles.mainColumn}>
            <section className={styles.contentPanel} aria-labelledby="about-title">
              <h2 id="about-title">About this event</h2>
              <p className={styles.placeholderCopy}>
                The organizer&apos;s event description will appear here when event information is connected.
              </p>
            </section>

            <section className={styles.contentPanel} aria-labelledby="agenda-title">
              <h2 id="agenda-title">Agenda</h2>
              <p className={styles.placeholderCopy}>
                The organizer&apos;s schedule has not been added yet.
              </p>
            </section>

            {event.drl && (
              <section className={styles.pointsPanel} aria-labelledby="points-title">
                <div className={styles.pointsHeader}>
                  <TagChip tone="drl">DRL</TagChip>
                  <h2 id="points-title">Điểm Rèn Luyện</h2>
                </div>
                <p>Points and category will be shown once the event information is connected.</p>
              </section>
            )}
          </div>

          <aside className={styles.sidebar} aria-label="Event information">
            <section className={styles.infoPanel}>
              <dl className={styles.infoList}>
                <div>
                  <dt>Date &amp; time</dt>
                  <dd>{event.dateLabel} {event.dateISO.slice(0, 4)} · {event.timeLabel}</dd>
                </div>
                <div>
                  <dt>Location</dt>
                  <dd>{event.location}</dd>
                </div>
                <div>
                  <dt>Format</dt>
                  <dd>{event.format}</dd>
                </div>
                <div>
                  <dt>Registration</dt>
                  <dd>Register to save your spot and optionally sync to Google Calendar.</dd>
                </div>
              </dl>
              <EventRegistrationSection
                event={registrationEvent}
                isAuthenticated={isAuthenticated}
                hasGoogleCalendarLinked={hasGoogleCalendarLinked}
                initialIsRegistered={initialIsRegistered}
              />
              <p className={styles.actionHint}>
                Registration is saved in Fomous. Google Calendar sync is optional.
              </p>
            </section>

            <section className={styles.hostPanel}>
              <h2>Hosted by</h2>
              <div className={styles.host}>
                <span className={styles.clubMark} aria-hidden="true">Logo</span>
                <div>
                  <p>{event.club}</p>
                  <span>Organizer profile preview</span>
                </div>
              </div>
              <button className={styles.followButton} type="button" disabled>
                + Follow
              </button>
            </section>
          </aside>
        </div>

        {relatedEvents.length > 0 && (
          <section className={styles.related} aria-labelledby="related-title">
            <h2 id="related-title">Related events</h2>
            <div className={styles.relatedGrid}>
              {relatedEvents.map((relatedEvent) => (
                <EventCard event={relatedEvent} key={relatedEvent.slug} />
              ))}
            </div>
          </section>
        )}
      </main>

      <SiteFooter />
    </div>
  );
}
