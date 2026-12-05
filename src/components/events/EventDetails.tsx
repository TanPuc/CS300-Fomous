import Link from "next/link";
import type { DemoEvent } from "@/lib/demo-events";
import { StatusBadge } from "../shared/StatusBadge";
import { TagChip } from "../shared/TagChip";
import SiteFooter from "../shared/SiteFooter";
import TopNavbar from "../shared/TopNavbar";
import EventCard from "./EventCard";
import styles from "./EventDetails.module.css";

type EventDetailsProps = {
  event: DemoEvent;
  relatedEvents: DemoEvent[];
};

const statusLabels = {
  upcoming: "Upcoming",
  happening: "Happening Now",
  past: "Past",
};

export default function EventDetails({ event, relatedEvents }: EventDetailsProps) {
  const statusTone = event.status === "happening" ? "happening" : event.status;

  return (
    <div className={styles.page}>
      <TopNavbar />

      <main className={styles.main}>
        <Link className={styles.backLink} href="/events">
          ‹ Back to feed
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
            Preview event · Details will be replaced with live event information when it is available.
          </p>
        </section>

        <div className={styles.detailsLayout}>
          <div className={styles.mainColumn}>
            <section className={styles.contentPanel} aria-labelledby="about-title">
              <h2 id="about-title">About this event</h2>
              <p className={styles.placeholderCopy}>
                The organizer’s event description will appear here when event information is connected.
              </p>
            </section>

            <section className={styles.contentPanel} aria-labelledby="agenda-title">
              <h2 id="agenda-title">Agenda</h2>
              <p className={styles.placeholderCopy}>
                The organizer’s schedule has not been added yet.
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
                  <dd>Registration details are not connected yet.</dd>
                </div>
              </dl>
              <button className={styles.registerButton} type="button" disabled>
                Register
              </button>
              <button className={styles.calendarButton} type="button" disabled>
                Add to Google Calendar
              </button>
              <p className={styles.actionHint}>
                Registration and calendar actions will be enabled when their services are available.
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
