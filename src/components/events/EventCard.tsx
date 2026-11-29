import Link from "next/link";
import type { DemoEvent } from "@/lib/demo-events";
import { StatusBadge } from "../shared/StatusBadge";
import { TagChip } from "../shared/TagChip";
import styles from "./EventCard.module.css";

type EventCardProps = {
  event: DemoEvent;
};

export default function EventCard({ event }: EventCardProps) {
  const statusText = {
    upcoming: "Upcoming",
    happening: "Happening Now",
    past: "Past",
  }[event.status];

  const statusTone = event.status === "happening" ? "happening" : event.status;

  return (
    <article className={styles.card}>
      <Link
        className={styles.stretchedLink}
        href={"/events/" + event.slug}
        aria-label={"Open event details: " + event.title}
      />
      <div className={styles.banner} aria-label="Event banner placeholder">
        <span>Event banner</span>
      </div>
      <div className={styles.content}>
        <div className={styles.badges}>
          <StatusBadge tone={statusTone} shape="label">
            {statusText}
          </StatusBadge>
          <StatusBadge>{event.format}</StatusBadge>
        </div>
        <h2 className={styles.title}>{event.title}</h2>
        <p className={styles.date}>{event.dateLabel} · {event.timeLabel}</p>
        <p className={styles.location}>{event.location}</p>
        <div className={styles.tags} aria-label="Event tags">
          {event.tags.map((tag) => (
            <TagChip key={tag} tone={tag === "DRL" ? "drl" : "neutral"}>
              {tag}
            </TagChip>
          ))}
        </div>
        <div className={styles.hostRow}>
          <span className={styles.clubMark} aria-hidden="true">Logo</span>
          <span className={styles.clubName}>{event.club}</span>
          <button
            className={styles.register}
            type="button"
            disabled
            title="Registration will be enabled after the event service is connected."
          >
            Register
          </button>
        </div>
      </div>
    </article>
  );
}
